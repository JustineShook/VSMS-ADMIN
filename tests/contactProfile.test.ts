import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { validatePhoneNumber } from '../src/lib/phone.ts';
import { validateCredentials } from '../src/lib/validation.ts';

function load(file: string, imports: Record<string, unknown>) {
  const exports: Record<string, (...args: any[]) => any> = {};
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, require(name: string) { assert.ok(name in imports, `Unexpected import: ${name}`); return imports[name]; } });
  return exports;
}

function contactFixture() {
  const uid = 'new-account';
  const user = { uid, email: 'staff@example.com', phoneNumber: '+16505550123', displayName: 'Staff' };
  const auth: { currentUser: typeof user | null } = { currentUser: user };
  let data: any;
  let fail = false;
  let creates = 0;
  let writes = 0;
  let switchDuringRead = false;
  let listener: any;
  let unsubscribed = false;
  const contact = load('../src/services/contactProfile.ts', {
    '../lib/firebase': { auth, getDb: async () => ({}) },
    '../lib/phone': { validatePhoneNumber },
    'firebase/firestore': {
      doc(_db: unknown, collection: string, actualUid: string) { assert.equal(collection, 'users'); assert.equal(actualUid, uid); return { uid }; },
      async runTransaction(_db: unknown, callback: any) {
        if (fail) throw { code: 'unavailable' };
        const changes: any[] = [];
        await callback({
          async get() { if (switchDuringRead) auth.currentUser = null; return { exists: () => data !== undefined }; },
          update(_ref: unknown, value: unknown) { assert.ok(data); changes.push(value); },
          set(_ref: unknown, value: unknown) { assert.equal(data, undefined); changes.push(value); },
        });
        for (const change of changes) { data = { ...data, ...change }; writes++; }
      },
      onSnapshot(_ref: unknown, callback: any) { listener = callback; return () => { unsubscribed = true; }; },
    },
  });
  const registration = load('../src/services/auth.ts', {
    '../lib/firebase': { auth },
    './contactProfile': contact,
    '../lib/phone': { validatePhoneNumber },
    'firebase/auth': {
      browserSessionPersistence: {}, setPersistence: async () => {},
      async createUserWithEmailAndPassword(_auth: unknown, email: string, password: string) { creates++; assert.equal(email, user.email); assert.equal(password, ' password123 '); auth.currentUser = user; return { user }; },
      async updateProfile(_user: unknown, values: any) { user.displayName = values.displayName; },
    },
  });
  return { uid, user, auth, contact, registration, get data() { return data; }, seed(value: any) { data = value; }, fail(value: boolean) { fail = value; }, switchDuringRead() { switchDuringRead = true; }, get creates() { return creates; }, get writes() { return writes; }, emit(value: any) { listener({ data: () => value }); }, get unsubscribed() { return unsubscribed; } };
}

test('contact registration validates before creating an account and login does not require a phone', async () => {
  const fixture = contactFixture(); fixture.auth.currentUser = null;
  await assert.rejects(fixture.registration.register('Staff', 'staff@example.com', ' password123 ', 'invalid'));
  assert.equal(fixture.creates, 0);
  for (const number of ['', '09171234567', '+63 9171234567', '+123', '+1234567890123456']) {
    assert.ok(validateCredentials({ name: 'Staff', email: 'staff@example.com', password: 'password123', confirmPassword: 'password123', contactPhone: number }, true).contactPhone);
  }
  assert.deepEqual(validateCredentials({ name: '', email: 'staff@example.com', password: '123456', confirmPassword: '' }, false), {});
});

test('failed Firestore save is retried with the original Authentication account and no extra account creation', async () => {
  const fixture = contactFixture(); fixture.auth.currentUser = null; fixture.fail(true);
  const warning = await fixture.registration.register(' Staff ', ' staff@example.com ', ' password123 ', '+639171234567');
  assert.match(warning, /account was created.*contact number could not be saved/);
  assert.equal(fixture.creates, 1); assert.equal(fixture.writes, 0);
  assert.equal(fixture.auth.currentUser?.uid, fixture.uid);
  fixture.fail(false);
  await fixture.contact.saveContactPhone(fixture.uid, ' +639171234567 ');
  assert.equal(fixture.creates, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(fixture.data)), { uid: fixture.uid, contactPhone: '+639171234567', contactPhoneVerified: false });
  assert.equal(fixture.user.phoneNumber, '+16505550123');
  await assert.rejects(fixture.registration.register('Staff', 'staff@example.com', ' password123 ', '+639171234567'));
  assert.equal(fixture.creates, 1);
});

test('successful registration saves an unverified contact-only document without assigning roles', async () => {
  const fixture = contactFixture(); fixture.auth.currentUser = null;
  assert.equal(await fixture.registration.register('Staff', 'staff@example.com', ' password123 ', '+639171234567'), null);
  assert.equal(fixture.creates, 1); assert.equal(fixture.writes, 1);
  assert.deepEqual(Object.keys(fixture.data).sort(), ['contactPhone', 'contactPhoneVerified', 'uid']);
  assert.equal(fixture.data.contactPhoneVerified, false);
});

test('contact saves merge only contact fields and stop on changed sessions', async () => {
  const fixture = contactFixture();
  const existing = { uid: fixture.uid, role: 'owner', displayName: 'Original', accountStatus: 'suspended', subscription: { status: 'active' }, arbitrary: { preserved: true } };
  fixture.seed(existing);
  await fixture.contact.saveContactPhone(fixture.uid, '+639171234567');
  assert.deepEqual(JSON.parse(JSON.stringify(fixture.data)), { ...existing, contactPhone: '+639171234567', contactPhoneVerified: false });
  fixture.switchDuringRead();
  await assert.rejects(fixture.contact.saveContactPhone(fixture.uid, '+639181234567'));
  assert.equal(fixture.writes, 1);
  await assert.rejects(fixture.contact.saveContactPhone('another-account', '+639181234567'));
});

test('contact subscriptions ignore old accounts and unsubscribe without falling back to Authentication phone data', async () => {
  const fixture = contactFixture(); const numbers: string[] = [];
  const stop = fixture.contact.subscribeContactPhone(fixture.uid, (number: string) => { numbers.push(number); }, () => assert.fail('unexpected subscription error'));
  await new Promise(resolve => setTimeout(resolve, 0));
  fixture.emit(undefined); fixture.emit({ contactPhone: '+639171234567', contactPhoneVerified: true });
  assert.deepEqual(numbers, ['', '+639171234567']);
  fixture.auth.currentUser = null; fixture.emit({ contactPhone: '+639181234567' });
  assert.equal(numbers.length, 2); stop(); assert.equal(fixture.unsubscribed, true);
});

test('Profile displays Firestore contact data without a verification label or Authentication number', () => {
  let contact = { number: '+639171234567', loading: false, error: '' };
  const user = { uid: 'admin', displayName: 'Admin', email: 'admin@example.com', phoneNumber: '+16505550123', metadata: {}, providerData: [] };
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const { ProfilePage } = load('../src/pages/ProfilePage.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '../components/admin/Avatar': { Avatar: 'Avatar' },
    '../hooks/useAuth': { useAuth: () => ({ user, status: 'admin' }) },
    '../hooks/useContactPhone': { useContactPhone: () => contact },
    '../components/admin/ProfileActions': { ProfileActions: 'ProfileActions' },
  });
  let output = JSON.stringify(ProfilePage());
  assert.ok(output.includes('+639171234567')); assert.ok(!output.includes('Unverified')); assert.ok(!output.includes(user.phoneNumber));
  contact = { number: '', loading: false, error: '' }; output = JSON.stringify(ProfilePage());
  assert.ok(output.includes('Not provided')); assert.ok(!output.includes(user.phoneNumber));
});

test('contact retry form validates, retains failed input, blocks duplicate writes and cancels without saving', async () => {
  const slots: any[] = []; let index = 0; let attempts = 0; let fail = true; let busy = false;
  let release: () => void = () => {};
  const jsx = (type: unknown, props: any) => ({ type, props });
  const user = { uid: 'existing-account' };
  const { ContactPhoneForm } = load('../src/components/admin/ContactPhoneForm.tsx', {
    react: {
      useState(value: unknown) { const k = index++; if (!(k in slots)) slots[k] = value; return [slots[k], (next: unknown) => { slots[k] = next; }]; },
      useRef(value: unknown) { const k = index++; slots[k] ??= { current: value }; return slots[k]; },
      useEffect() {},
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '../../hooks/useAuth': { useAuth: () => ({ user }) },
    '../../hooks/useContactPhone': { useContactPhone: () => ({ number: '', loading: false, error: '' }) },
    '../../lib/phone': { validatePhoneNumber },
    '../FormField': { FormField: 'Field' },
    '../../services/contactProfile': {
      async saveContactPhone(uid: string, number: string) {
        assert.equal(uid, user.uid); assert.equal(number, '+639171234567'); attempts++;
        await new Promise<void>(resolve => { release = resolve; });
        if (fail) throw new Error('Save failed. Retry.');
      },
      contactPhoneError: (error: Error) => error.message,
    },
  });
  const onBusyChange = (value: boolean) => { busy = value; };
  function render() { index = 0; return ContactPhoneForm({ onBusyChange }); }
  function nodes(node: any): any[] { return !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)]; }
  function field() { return nodes(render()).find(node => node.type === 'Field'); }
  function enter(value: string) { field().props.onChange({ target: { value } }); }
  function button(label: string) { return nodes(render()).find(node => node.type === 'button' && node.props.children === label); }
  function submit() { render().props.onSubmit({ preventDefault() {} }); }
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  enter('invalid'); submit(); assert.equal(attempts, 0);
  enter('+639171234567'); button('Cancel').props.onClick(); assert.equal(attempts, 0); assert.equal(field().props.value, '');
  enter('+639171234567'); submit(); submit(); assert.equal(attempts, 1); assert.equal(busy, true);
  assert.equal(button('Cancel').props.disabled, true);
  release(); await settle();
  assert.equal(field().props.value, '+639171234567'); assert.equal(busy, false);
  assert.ok(JSON.stringify(render()).includes('Save failed. Retry.'));
  fail = false; submit(); assert.equal(attempts, 2); release(); await settle();
  assert.ok(JSON.stringify(render()).includes('Contact number saved. It remains unverified.'));
});

test('forgot password validates email, blocks duplicate sends, retries failures and closes without sending', async () => {
  const slots: any[] = []; let index = 0; let calls = 0; let fail = true;
  let release: () => void = () => {};
  const jsx = (type: unknown, props: any) => ({ type, props });
  const { ForgotPasswordForm } = load('../src/components/ForgotPasswordForm.tsx', {
    react: {
      useState(value: unknown) { const k = index++; if (!(k in slots)) slots[k] = value; return [slots[k], (next: unknown) => { slots[k] = next; }]; },
      useRef(value: unknown) { const k = index++; slots[k] ??= { current: value }; return slots[k]; },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    './FormField': { FormField: 'Field' },
    '../lib/firebase': { auth: {} },
    '../services/auth': { authErrorMessage: () => 'Connection failed. Try again.' },
    'firebase/auth': { async sendPasswordResetEmail(_auth: unknown, email: string) {
      assert.equal(email, 'staff@example.com'); calls++;
      await new Promise<void>(resolve => { release = resolve; });
      if (fail) throw { code: 'auth/network-request-failed' };
    } },
  });
  function render() { index = 0; return ForgotPasswordForm(); }
  function nodes(node: any): any[] { return !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)]; }
  function button(label: string) { return nodes(render()).find(node => node.type === 'button' && node.props.children === label); }
  function enter(value: string) { nodes(render()).find(node => node.type === 'Field').props.onChange({ target: { value } }); }
  function submit() { return nodes(render()).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); }
  button('Forgot password?').props.onClick(); button('Cancel').props.onClick(); assert.equal(calls, 0);
  button('Forgot password?').props.onClick(); enter('invalid'); await submit(); assert.equal(calls, 0);
  assert.ok(JSON.stringify(render()).includes('Enter a valid email address.'));
  enter(' staff@example.com '); const first = submit(); await submit(); assert.equal(calls, 1);
  assert.equal(button('Cancel').props.disabled, true); release(); await first;
  assert.ok(JSON.stringify(render()).includes('Connection failed. Try again.'));
  fail = false; const retry = submit(); release(); await retry; assert.equal(calls, 2);
  assert.ok(JSON.stringify(render()).includes('Check your inbox and spam folder.'));
  await submit(); assert.equal(calls, 2); button('Back to sign in').props.onClick();
  assert.ok(button('Forgot password?'));
});

test('registration page and signed-in Access retry expose contact collection without SMS controls', () => {
  const jsx = (type: unknown, props: any) => ({ type, props });
  const react = { useState: (value: unknown) => [value, () => {}], useEffect() {} };
  const authState = { status: 'signed-out', user: null as unknown, error: null, refreshAccess() {} };
  const { CredentialsPage } = load('../src/pages/CredentialsPage.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'lucide-react': { ArrowRight: 'ArrowRight', Info: 'Info', LoaderCircle: 'LoaderCircle' },
    'react-router-dom': { Link: 'Link', useNavigate: () => () => {} },
    '../components/FormField': { FormField: 'Field' }, '../components/Loading': { Loading: 'Loading' },
    '../components/ForgotPasswordForm': { ForgotPasswordForm: 'ForgotPasswordForm' },
    '../hooks/useAuth': { useAuth: () => authState },
    '../services/auth': { authErrorMessage() {}, login() {}, register() {} },
    '../lib/validation': { validateCredentials },
  });
  function nodes(node: any): any[] { return !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)]; }
  assert.ok(nodes(CredentialsPage({ mode: 'register' })).some(node => node.type === 'Field' && node.props.id === 'contactPhone'));
  assert.ok(!nodes(CredentialsPage({ mode: 'login' })).some(node => node.type === 'Field' && node.props.id === 'contactPhone'));
  assert.ok(nodes(CredentialsPage({ mode: 'login' })).some(node => node.type === 'ForgotPasswordForm'));
  assert.ok(!nodes(CredentialsPage({ mode: 'register' })).some(node => node.type === 'ForgotPasswordForm'));
  const { AccessPage } = load('../src/pages/AccessPage.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'lucide-react': { CheckCircle2: 'Check', LogOut: 'LogOut', ShieldAlert: 'ShieldAlert', RefreshCw: 'Refresh', UserPlus: 'Plus' },
    'react-router-dom': { Navigate: 'Navigate', useLocation: () => ({ state: { registered: true, warning: 'Contact save failed.' } }) },
    '../hooks/useAuth': { useAuth: () => authState },
    '../services/auth': { logout() {}, authErrorMessage() {} },
    '../components/Loading': { Loading: 'Loading' },
    '../components/admin/ContactPhoneForm': { ContactPhoneForm: 'ContactPhoneForm' },
    '../services/staff': { loadMyStaffRequest() {}, staffDateLabel() {}, submitStaffRequest() {} },
  });
  authState.status = 'restricted'; authState.user = { uid: 'already-created', email: 'staff@example.com' };
  const tree = AccessPage({});
  assert.ok(nodes(tree).some(node => node.type === 'ContactPhoneForm'));
  assert.ok(nodes(tree).some(node => node.props?.children === 'Contact save failed.'));
  assert.ok(!JSON.stringify(tree).includes('verification code'));
});
