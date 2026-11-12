import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { validatePasswordChange, validateProfile } from '../src/lib/profile.ts';
import { validatePhoneCode, validatePhoneNumber } from '../src/lib/phone.ts';

test('profile validation accepts names and HTTPS photos, rejects unsafe URLs and credentials', () => {
  assert.equal(validateProfile(' Admin Name ', ''), '');
  assert.equal(validateProfile('Admin', 'https://example.com/photo.png'), '');
  for (const name of ['', 'A', 'A'.repeat(121)]) assert.ok(validateProfile(name, ''));
  for (const url of ['javascript:alert(1)', 'http://example.com/a', 'https://user:secret@example.com/a', 'invalid']) assert.ok(validateProfile('Admin', url));
});

test('password validation requires current password, length, a changed password and matching confirmation', () => {
  assert.ok(validatePasswordChange('', 'new-password', 'new-password'));
  assert.ok(validatePasswordChange('old', 'short', 'short'));
  assert.ok(validatePasswordChange('unchanged', 'unchanged', 'unchanged'));
  assert.ok(validatePasswordChange('old', 'new-password', 'different'));
  assert.equal(validatePasswordChange('old', ' new-password ', ' new-password '), '');
});

function load(file: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports: Record<string, (...args: any[]) => any> = {};
  vm.runInNewContext(code, { ...globals, exports, require: (name: string) => {
    assert.ok(name in imports, `Unexpected dependency: ${name}`);
    return imports[name];
  } });
  return exports;
}

function accountService(options: { reauthFails?: boolean; policyValid?: boolean; switchUser?: boolean } = {}) {
  const user = { uid: 'admin', email: 'admin@example.com', providerData: [{ providerId: 'password' }] };
  const auth = { currentUser: user };
  const calls: string[] = [];
  let profile: { displayName: string; photoURL: string | null } | undefined;
  const service = load('../src/services/profile.ts', {
    '../lib/firebase': { auth },
    '../lib/profile': { validateProfile, validatePasswordChange },
    'firebase/auth': {
      EmailAuthProvider: { credential(email: string, password: string) { assert.equal(email, user.email); assert.equal(password, 'old-password'); return {}; } },
      async validatePassword() { calls.push('policy'); return { isValid: options.policyValid !== false }; },
      async reauthenticateWithCredential() {
        calls.push('reauth');
        if (options.reauthFails) throw { code: 'auth/invalid-credential' };
        if (options.switchUser) auth.currentUser = { ...user, uid: 'other' };
      },
      async updatePassword(actualUser: unknown, password: string) { assert.equal(actualUser, user); assert.equal(password, ' new-password '); calls.push('password'); },
      async updateProfile(actualUser: unknown, value: typeof profile) { assert.equal(actualUser, user); profile = value; calls.push('profile'); },
    },
  });
  return { service, user, calls, get profile() { return profile; } };
}

test('profile saving updates only Firebase name/photo and trims input, with blank photo clearing', async () => {
  const fixture = accountService();
  await fixture.service.saveAccountProfile(fixture.user, ' New Name ', ' https://example.com/p.png ');
  assert.equal(fixture.profile?.displayName, 'New Name');
  assert.equal(fixture.profile?.photoURL, 'https://example.com/p.png');
  await fixture.service.saveAccountProfile(fixture.user, 'New Name', '');
  assert.equal(fixture.profile?.photoURL, null);
  await fixture.service.saveAccountProfile(fixture.user, 'Name Only');
  assert.equal(fixture.profile?.displayName, 'Name Only');
  assert.equal(Object.hasOwn(fixture.profile!, 'photoURL'), false);
  assert.deepEqual(fixture.calls, ['profile', 'profile', 'profile']);
});

test('password change checks policy, reauthenticates, then updates without trimming passwords', async () => {
  const { service, user, calls } = accountService();
  await service.changeAccountPassword(user, 'old-password', ' new-password ', ' new-password ');
  assert.deepEqual(calls, ['policy', 'reauth', 'password']);
});

test('invalid credentials, policy rejection, changed sessions and non-password accounts block password writes', async () => {
  for (const options of [{ reauthFails: true }, { policyValid: false }, { switchUser: true }]) {
    const { service, user, calls } = accountService(options);
    await assert.rejects(service.changeAccountPassword(user, 'old-password', ' new-password ', ' new-password '));
    assert.ok(!calls.includes('password'));
  }
  const { service, user, calls } = accountService();
  user.providerData = [{ providerId: 'google.com' }];
  await assert.rejects(service.changeAccountPassword(user, 'old-password', ' new-password ', ' new-password '));
  assert.deepEqual(calls, []);
  assert.match(service.profileErrorMessage({ code: 'auth/invalid-credential', message: 'private details' }), /current password is incorrect/);
  assert.ok(!service.profileErrorMessage({ code: 'auth/internal-error', message: 'private details' }).includes('private details'));
});

test('account refresh rerenders profile details, retains forms during reauth, and still enforces revoked access', async () => {
  let state: any;
  let listener: any;
  let allowed = true;
  let uid = 'admin';
  const user = { get uid() { return uid; }, displayName: 'Old Name', async getIdTokenResult() { return { claims: {} }; } };
  const auth = { currentUser: user };
  const { AuthProvider } = load('../src/components/AuthProvider.tsx', {
    react: {
      useCallback: (fn: unknown) => fn,
      useRef: () => ({ current: 0 }),
      useState(initial: unknown) { state ??= initial; return [state, (value: any) => { state = typeof value === 'function' ? value(state) : value; }]; },
      useEffect(fn: () => void) { fn(); },
    },
    'react/jsx-runtime': { jsx: (_type: unknown, props: unknown) => ({ props }) },
    'firebase/auth': { onIdTokenChanged(_auth: unknown, fn: unknown) { listener = fn; return () => {}; } },
    '../lib/firebase': { auth },
    '../lib/authorization': { hasAdminAccess: async () => allowed },
    '../hooks/useAuth': { AuthContext: { Provider: 'Provider' } },
  });
  let tree = AuthProvider({ children: null });
  await listener(user);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(state.status, 'admin');
  tree = AuthProvider({ children: null });
  const previous = state;
  user.displayName = 'New Name';
  tree.props.value.refreshProfile();
  assert.notEqual(state, previous);
  assert.equal(state.user.displayName, 'New Name');
  const refresh = listener(user);
  assert.equal(state.status, 'admin');
  await refresh;
  await new Promise(resolve => setTimeout(resolve, 0));
  allowed = false;
  await listener(user);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(state.status, 'restricted');
  uid = 'different-user';
  listener(user);
  assert.equal(state.status, 'loading');
});

test('profile forms cancel without writes, save with loading feedback, and clear password inputs', async () => {
  const slots: any[] = [];
  let index = 0;
  const user = { uid: 'admin', email: 'admin@example.com', displayName: 'Old Name', photoURL: null, providerData: [{ providerId: 'password' }] };
  let refreshed = 0;
  let saves = 0;
  let failSave = false;
  let passwordChanges = 0;
  let finish: () => void = () => {};
  const jsx = (type: unknown, props: any) => ({ type, props });
  const { ProfileActions } = load('../src/components/admin/ProfileActions.tsx', {
    react: {
      useRef(value: unknown) { const k = index++; slots[k] ??= { current: value }; return slots[k]; },
      useState(value: unknown) { const k = index++; if (!(k in slots)) slots[k] = value; return [slots[k], (next: unknown) => { slots[k] = next; }]; },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '../../hooks/useAuth': { useAuth: () => ({ user, refreshProfile: () => { refreshed++; } }) },
    '../FormField': { FormField: 'Field' },
    '../../lib/profile': { validateProfile, validatePasswordChange },
    '../../services/profile': {
      async saveAccountProfile(_user: unknown, name: string) { saves++; if (failSave) throw new Error('mock failure'); await new Promise<void>(resolve => { finish = resolve; }); user.displayName = name; },
      async changeAccountPassword() { passwordChanges++; await new Promise<void>(resolve => { finish = resolve; }); },
      profileErrorMessage: () => 'Request failed.',
    },
    './ContactPhoneForm': { ContactPhoneForm: 'ContactPhoneForm' },
    './ProfileActionModal': { ProfileActionModal: 'Modal' },
  });
  function render() { index = 0; return ProfileActions(); }
  function nodes(node: any): any[] { return !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)]; }
  function button(label: string) { return nodes(render()).find(node => node.type === 'button' && node.props.children === label); }
  function field(id: string) { return nodes(render()).find(node => node.type === 'Field' && node.props.id === id); }
  function enter(id: string, value: string) { field(id).props.onChange({ target: { value } }); }
  function submit() { nodes(render()).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); }
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  button('Edit Profile').props.onClick();
  enter('profile-name', 'Discarded');
  button('Cancel').props.onClick();
  assert.equal(saves, 0);
  button('Edit Profile').props.onClick();
  assert.equal(field('profile-name').props.value, 'Old Name');
  assert.equal(field('profile-photo'), undefined);
  assert.equal(nodes(render()).find(node => node.type === 'Modal').props.title, 'Edit Profile');
  assert.ok(nodes(render()).some(node => node.type === 'ContactPhoneForm'));
  enter('profile-name', 'New Name');
  submit();
  assert.equal(button('Saving...').props.disabled, true);
  assert.equal(button('Cancel').props.disabled, true);
  const activeModal = nodes(render()).find(node => node.type === 'Modal');
  assert.equal(activeModal.props.busy, true);
  activeModal.props.onClose();
  assert.ok(field('profile-name'));
  submit();
  assert.equal(saves, 1);
  finish(); await settle();
  assert.equal(refreshed, 1);
  assert.ok(nodes(render()).some(node => node.props?.role === 'status' && node.props.children === 'Profile updated.'));
  button('Change Password').props.onClick();
  enter('current-password', 'old-password'); enter('new-password', 'new-password'); enter('confirm-new-password', 'mismatch');
  submit(); assert.equal(passwordChanges, 0);
  assert.ok(nodes(render()).some(node => node.props?.role === 'alert'));
  enter('confirm-new-password', 'new-password'); submit();
  assert.equal(passwordChanges, 1);
  for (const id of ['current-password', 'new-password', 'confirm-new-password']) assert.equal(field(id).props.value, '');
  finish(); await settle();
  assert.ok(nodes(render()).some(node => node.props?.role === 'status' && node.props.children === 'Password changed successfully.'));
  user.providerData = [{ providerId: 'google.com' }];
  assert.equal(button('Change Password'), undefined);
  assert.equal(button('Change Phone Number'), undefined);
  button('Edit Profile').props.onClick();
  enter('profile-name', 'Unsaved name');
  const phone = nodes(render()).find(node => node.type === 'ContactPhoneForm');
  assert.equal(phone.props.embedded, true);
  assert.equal(nodes(render()).find(node => node.type === 'Modal').props.title, 'Edit Profile');
  phone.props.onBusyChange(true);
  const phoneModal = nodes(render()).find(node => node.type === 'Modal');
  assert.equal(phoneModal.props.busy, true);
  assert.equal(button('Save').props.disabled, true);
  submit(); assert.equal(saves, 1);
  phoneModal.props.onClose();
  assert.ok(nodes(render()).some(node => node.type === 'ContactPhoneForm'));
  phone.props.onBusyChange(false);
  phone.props.onSuccess('Phone number updated.');
  assert.ok(nodes(render()).some(node => node.type === 'Modal'));
  assert.equal(field('profile-name').props.value, 'Unsaved name');
  assert.ok(nodes(render()).some(node => node.props?.role === 'status' && node.props.children === 'Phone number updated.'));
  nodes(render()).find(node => node.type === 'ContactPhoneForm').props.onClose();
  assert.equal(field('profile-name').props.value, 'Unsaved name');
  button('Cancel').props.onClick();
  failSave = true;
  button('Edit Profile').props.onClick(); submit(); await settle();
  const failedModal = nodes(render()).find(node => node.type === 'Modal');
  assert.ok(failedModal);
  assert.ok(nodes(failedModal).some(node => node.props?.role === 'alert' && node.props.children === 'Request failed.'));
  assert.equal(button('Save').props.disabled, false);
  button('Cancel').props.onClick();
  assert.ok(!nodes(render()).some(node => node.type === 'Modal'));
});

test('phone validation requires international format and a six-digit SMS code', () => {
  assert.equal(validatePhoneNumber(' +639171234567 '), '');
  for (const number of ['', '09171234567', '+0639171234567', '+63 9171234567', '+123', '+1234567890123456']) assert.ok(validatePhoneNumber(number));
  assert.equal(validatePhoneCode(' 123456 '), '');
  for (const code of ['', '12345', '1234567', 'ABCDEF']) assert.ok(validatePhoneCode(code));
});

function phoneService(options: { sendError?: string; updateError?: string } = {}) {
  const user = { uid: 'admin', phoneNumber: '+639171234567' };
  const auth = { currentUser: user };
  const calls: string[] = [];
  let release: () => void = () => {};
  let delayed = false;
  const service = load('../src/services/phone.ts', {
    '../lib/firebase': { auth },
    '../lib/phone': { validatePhoneNumber, validatePhoneCode },
    'firebase/auth': {
      PhoneAuthProvider: class {
        constructor(instance: unknown) { assert.equal(instance, auth); }
        async verifyPhoneNumber(number: string, verifier: unknown) {
          assert.equal(number, '+639181234567'); assert.ok(verifier);
          calls.push('send');
          if (delayed) await new Promise<void>(resolve => { release = resolve; });
          if (options.sendError) throw { code: options.sendError };
          return 'mock-verification-id';
        }
        static credential(id: string, code: string) { assert.equal(id, 'mock-verification-id'); assert.equal(code, '123456'); calls.push('credential'); return { id }; }
      },
      async updatePhoneNumber(actualUser: unknown) { assert.equal(actualUser, user); calls.push('update'); if (options.updateError) throw { code: options.updateError }; },
    },
  });
  return { service, user, auth, calls, delay() { delayed = true; }, release() { release(); } };
}

test('phone requests verify the new number and only update the existing account after confirmation', async () => {
  const { service, user, calls } = phoneService();
  const session = service.createPhoneChangeSession(user);
  await assert.rejects(session.confirm('123456'));
  await assert.rejects(session.send('invalid', {}));
  await assert.rejects(session.send(user.phoneNumber, {}));
  assert.deepEqual(calls, []);
  await session.send(' +639181234567 ', {});
  assert.deepEqual(calls, ['send']);
  await assert.rejects(session.send('+639181234567', {}));
  await assert.rejects(session.confirm('bad'));
  assert.deepEqual(calls, ['send']);
  await session.confirm(' 123456 ');
  assert.deepEqual(calls, ['send', 'credential', 'update']);
  await assert.rejects(session.confirm('123456'));
});

test('phone requests reject duplicate sends and discard late SMS responses after cancellation', async () => {
  const fixture = phoneService(); fixture.delay();
  const session = fixture.service.createPhoneChangeSession(fixture.user);
  const first = session.send('+639181234567', {});
  await assert.rejects(session.send('+639181234567', {}));
  session.cancel(); fixture.release();
  await assert.rejects(first);
  await assert.rejects(session.confirm('123456'));
  assert.deepEqual(fixture.calls, ['send']);
});

test('account switches before sending, during SMS delivery, or before confirmation prevent phone writes', async () => {
  for (const stage of ['before-send', 'during-send', 'before-confirm']) {
    const fixture = phoneService();
    const session = fixture.service.createPhoneChangeSession(fixture.user);
    if (stage === 'before-send') {
      fixture.auth.currentUser = { ...fixture.user, uid: 'other' };
      await assert.rejects(session.send('+639181234567', {}));
    } else if (stage === 'during-send') {
      fixture.delay(); const request = session.send('+639181234567', {});
      fixture.auth.currentUser = { ...fixture.user, uid: 'other' }; fixture.release();
      await assert.rejects(request);
    } else {
      await session.send('+639181234567', {});
      fixture.auth.currentUser = { ...fixture.user, uid: 'other' };
      await assert.rejects(session.confirm('123456'));
    }
    assert.ok(!fixture.calls.includes('update'));
  }
});

test('phone errors handle SMS failures, invalid/expired codes, account collisions and configuration safely', async () => {
  const sendFailure = phoneService({ sendError: 'auth/quota-exceeded' });
  await assert.rejects(sendFailure.service.createPhoneChangeSession(sendFailure.user).send('+639181234567', {}));
  assert.deepEqual(sendFailure.calls, ['send']);
  for (const code of ['auth/invalid-verification-code', 'auth/code-expired', 'auth/credential-already-in-use']) {
    const fixture = phoneService({ updateError: code });
    const session = fixture.service.createPhoneChangeSession(fixture.user);
    await session.send('+639181234567', {});
    await assert.rejects(session.confirm('123456'));
    if (code === 'auth/code-expired') {
      const count = fixture.calls.length;
      await assert.rejects(session.confirm('123456'));
      assert.equal(fixture.calls.length, count);
    }
    assert.ok(!fixture.service.phoneErrorMessage({ code, message: 'private data' }).includes('private data'));
  }
  const { service } = phoneService();
  assert.match(service.phoneErrorMessage({ code: 'auth/unauthorized-domain' }), /unavailable/);
  assert.match(service.phoneErrorMessage({ code: 'auth/requires-recent-login' }), /Sign in again/);
  assert.match(service.phoneErrorMessage({ code: 'auth/internal-error', message: 'private data' }), /try again later/);
});

function phoneForm(options: { delayed?: boolean; updateError?: string } = {}) {
  const fixture = phoneService({ updateError: options.updateError });
  if (options.delayed) fixture.delay();
  const slots: any[] = [];
  let index = 0;
  let cleanup: (() => void) | undefined;
  let cleared = 0;
  let refreshed = 0;
  let parentBusy = false;
  let closed = false;
  let success = '';
  const onBusyChange = (value: boolean) => { parentBusy = value; };
  const jsx = (type: unknown, props: any) => ({ type, props });
  const { PhoneNumberForm } = load('../src/components/admin/PhoneNumberForm.tsx', {
    react: {
      useRef(value: unknown) { const k = index++; slots[k] ??= { current: value }; return slots[k]; },
      useState(value: unknown) { const k = index++; if (!(k in slots)) slots[k] = value; return [slots[k], (next: unknown) => { slots[k] = next; }]; },
      useEffect(fn: () => () => void) { cleanup ??= fn(); },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'firebase/auth': { RecaptchaVerifier: class { constructor(actualAuth: unknown, container: unknown) { assert.equal(actualAuth, fixture.auth); assert.ok(container); } clear() { cleared++; } } },
    '../../lib/firebase': { auth: fixture.auth },
    '../../hooks/useAuth': { useAuth: () => ({ user: fixture.user, refreshProfile: () => { refreshed++; } }) },
    '../../lib/phone': { validatePhoneCode, validatePhoneNumber },
    '../../services/phone': fixture.service,
    '../FormField': { FormField: 'Field' },
  });
  function nodes(node: any): any[] { return !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)]; }
  function render(disabled = false) {
    if (closed) return success ? jsx('p', { role: 'status', children: success }) : null;
    index = 0;
    const tree = PhoneNumberForm({ disabled, onBusyChange, onClose() { closed = true; cleanup?.(); }, onSuccess(message: string) { success = message; closed = true; cleanup?.(); } });
    for (const node of nodes(tree)) if (node.type === 'div' && node.props.ref) node.props.ref.current = {};
    return tree;
  }
  function button(label: string) { return nodes(render()).find(node => node.type === 'button' && node.props.children === label); }
  function field(id: string) { return nodes(render()).find(node => node.type === 'Field' && node.props.id === id); }
  function enter(id: string, value: string) { field(id).props.onChange({ target: { value } }); }
  function submit() { nodes(render()).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); }
  const output = () => JSON.stringify(render());
  return { fixture, render, button, field, enter, submit, output, unmount() { closed = true; cleanup?.(); }, get cleared() { return cleared; }, get refreshed() { return refreshed; }, get parentBusy() { return parentBusy; }, get closed() { return closed; } };
}

test('phone form sends only on explicit submit, locks the requested number, confirms and refreshes account details', async () => {
  const form = phoneForm();
  form.render(); assert.deepEqual(form.fixture.calls, []);
  form.enter('profile-phone', '+639181234567');
  form.submit(); form.submit();
  assert.equal(form.parentBusy, true);
  assert.equal(form.button('Sending code...').props.disabled, true);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(form.fixture.calls, ['send']);
  assert.equal(form.cleared, 1);
  assert.equal(form.parentBusy, false);
  assert.equal(form.field('profile-phone').props.readOnly, true);
  assert.ok(form.output().includes('Your saved phone number has not changed yet.'));
  form.enter('profile-phone-code', 'bad'); form.submit();
  assert.deepEqual(form.fixture.calls, ['send']);
  form.enter('profile-phone-code', '123456'); form.submit(); form.submit();
  assert.equal(form.button('Cancel').props.disabled, true);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(form.fixture.calls, ['send', 'credential', 'update']);
  assert.equal(form.refreshed, 1);
  assert.ok(form.output().includes('Phone number updated.'));
  assert.equal(form.field('profile-phone-code'), undefined);
});

test('phone form blocks cancellation during SMS sending and cleans up on route unmount', async () => {
  const form = phoneForm({ delayed: true });
  form.render();
  form.enter('profile-phone', '+639181234567'); form.submit();
  assert.equal(form.button('Cancel').props.disabled, true);
  form.button('Cancel').props.onClick();
  assert.equal(form.closed, false);
  form.unmount();
  assert.equal(form.cleared, 1);
  assert.equal(form.parentBusy, false);
  form.fixture.release();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(form.fixture.calls, ['send']);
  assert.equal(form.refreshed, 0);
  assert.ok(!form.output().includes('Verification code sent.'));
});

test('phone form preserves the verification form after an invalid code and allows cancel/restart', async () => {
  const form = phoneForm({ updateError: 'auth/invalid-verification-code' });
  assert.ok(JSON.stringify(form.render(true)).includes('"disabled":true'));
  form.enter('profile-phone', '+639181234567'); form.submit();
  await new Promise(resolve => setTimeout(resolve, 0));
  form.enter('profile-phone-code', '123456'); form.submit();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.ok(form.output().includes('verification code is incorrect'));
  assert.equal(form.refreshed, 0);
  assert.equal(form.button('Confirm phone number').props.disabled, false);
  form.button('Cancel').props.onClick();
  assert.equal(form.closed, true);
  assert.equal(form.field('profile-phone-code'), undefined);
  const reopened = phoneForm();
  assert.equal(reopened.field('profile-phone').props.readOnly, false);
  assert.equal(reopened.field('profile-phone-code'), undefined);
  assert.equal(form.fixture.calls.filter(call => call === 'send').length, 1);
});

test('profile modal manages focus and scroll, blocks busy dismissal and preserves reCAPTCHA focus', () => {
  const listeners = new Map<string, (event: any) => void>();
  let doc: any;
  class ElementStub {
    isConnected = true;
    focus() { doc.activeElement = this; }
    getClientRects() { return [{}]; }
  }
  class FrameStub extends ElementStub { src: string; constructor(src: string) { super(); this.src = src; } }
  const trigger = new ElementStub();
  const close = new ElementStub();
  const input = new ElementStub();
  const cancel = new ElementStub();
  const panel = Object.assign(new ElementStub(), {
    querySelector: () => input,
    querySelectorAll: () => [close, input, cancel],
    contains: (element: unknown) => [panel, close, input, cancel].includes(element as any),
  });
  doc = {
    activeElement: trigger,
    body: { style: { overflow: 'auto' } },
    addEventListener: (name: string, fn: (event: any) => void) => { listeners.set(name, fn); },
    removeEventListener: (name: string, fn: (event: any) => void) => { assert.equal(listeners.get(name), fn); listeners.delete(name); },
  };
  const slots: any[] = [];
  let index = 0;
  let effect: (() => () => void) | undefined;
  let closes = 0;
  const jsx = (type: unknown, props: any) => ({ type, props });
  const { ProfileActionModal } = load('../src/components/admin/ProfileActionModal.tsx', {
    react: {
      useRef(value: unknown) { const k = index++; slots[k] ??= { current: value }; return slots[k]; },
      useId: () => 'profile-action-title',
      useEffect(fn: () => () => void) { effect ??= fn; },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-dom': { createPortal: (tree: unknown, target: unknown) => { assert.equal(target, doc.body); return tree; } },
    'lucide-react': { X: 'X' },
  }, { document: doc, Element: ElementStub, HTMLElement: ElementStub, HTMLIFrameElement: FrameStub, URL });
  function nodes(node: any): any[] { return !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)]; }
  function render(busy: boolean) {
    index = 0;
    const tree = ProfileActionModal({ title: 'Edit Profile', busy, onClose: () => { closes++; }, children: 'form content' });
    nodes(tree).find(node => node.props?.role === 'dialog').props.ref.current = panel;
    return tree;
  }
  function key(key: string, shiftKey = false) {
    let prevented = false;
    listeners.get('keydown')!({ key, shiftKey, preventDefault() { prevented = true; }, stopPropagation() {} });
    return prevented;
  }
  let tree = render(false);
  const cleanup = effect!();
  assert.equal(doc.body.style.overflow, 'hidden');
  assert.equal(doc.activeElement, input);
  const section = nodes(tree).find(node => node.props?.role === 'dialog');
  assert.equal(section.props['aria-modal'], 'true');
  assert.equal(section.props['aria-labelledby'], 'profile-action-title');
  assert.ok(section.props.className.includes('max-h-[90dvh]'));
  assert.equal(tree.props.onClick, undefined); // Backdrop clicks never dismiss a draft.
  cancel.focus(); assert.equal(key('Tab'), true); assert.equal(doc.activeElement, close);
  close.focus(); assert.equal(key('Tab', true), true); assert.equal(doc.activeElement, cancel);
  const outside = new ElementStub(); outside.focus();
  listeners.get('focusin')!({ target: outside }); assert.equal(doc.activeElement, close);
  const captcha = new FrameStub('https://www.google.com/recaptcha/api2/bframe'); captcha.focus();
  listeners.get('focusin')!({ target: captcha }); assert.equal(doc.activeElement, captcha);
  const spoof = new FrameStub('https://www.google.com.example.com/recaptcha/api2/bframe'); spoof.focus();
  listeners.get('focusin')!({ target: spoof }); assert.equal(doc.activeElement, close);
  tree = render(true);
  assert.equal(nodes(tree).find(node => node.type === 'button').props.disabled, true);
  assert.equal(key('Escape'), true); assert.equal(closes, 0);
  nodes(tree).find(node => node.type === 'button').props.onClick(); assert.equal(closes, 0);
  render(false); key('Escape'); assert.equal(closes, 1);
  cleanup();
  assert.equal(doc.body.style.overflow, 'auto');
  assert.equal(doc.activeElement, trigger);
  assert.equal(listeners.size, 0);
});
