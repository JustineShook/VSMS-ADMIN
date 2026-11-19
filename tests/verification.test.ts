import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { applicationFrom, approvalProblem, documentUrl, sameSubmission, roleLabels, formatRoleLabel, formatCategoryLabel } from '../src/lib/verification.ts';

test('Admin role labels are display-only and preserve internal identifiers and unrelated text', () => {
  assert.equal(roleLabels['onsite-mechanic'], 'Independent Mechanic');
  assert.equal(roleLabels['shop-owner'], 'Repair Shop');
  assert.equal(formatRoleLabel('onsite-mechanic'), 'Independent Mechanic');
  assert.equal(formatRoleLabel('shop-owner'), 'Repair Shop');
  assert.deepEqual(Object.keys(roleLabels).sort(), ['homegarage', 'onsite-mechanic', 'owner', 'shop-owner', 'towing-company']);
  for (const value of ['Onsite Mechanics', 'Auto Shops', 'Unnamed Auto Shop', 'Alex Mobile Mechanic', 'Engine repair', 'homegarage', 'towing-company', 'unknown-role']) {
    assert.equal(formatRoleLabel(value), value);
  }
  assert.equal(formatRoleLabel(undefined), '');
  assert.equal(formatCategoryLabel('Onsite Mechanics'), 'Independent Mechanics');
  assert.equal(formatCategoryLabel('Auto Shops'), 'Repair Shops');
  assert.equal(formatCategoryLabel('Engine repair'), 'Engine repair');
  const data = { uid: 'm', role: 'onsite-mechanic', verificationStatus: 'PENDING' };
  const application = applicationFrom('users/m/providerProfile/profile', data)!;
  assert.equal(application.role, 'onsite-mechanic');
  assert.equal(data.role, 'onsite-mechanic');
});

test('applications follow exact existing paths, roles and states', () => {
  assert.ok(applicationFrom('users/m/providerProfile/profile', { uid: 'm', role: 'onsite-mechanic', verificationStatus: 'PENDING' }));
  assert.ok(applicationFrom('users/t/towingCompanyProfile/profile', { uid: 't', role: 'towing-company', verificationStatus: 'PENDING' }));
  assert.equal(applicationFrom('users/m/providerProfile/profile', { uid: 'someone-else', role: 'onsite-mechanic', verificationStatus: 'PENDING' }), null);
  assert.equal(applicationFrom('unrelated/m/providerProfile/profile', { uid: 'm', role: 'onsite-mechanic', verificationStatus: 'PENDING' }), null);
  assert.equal(applicationFrom('users/m/providerProfile/profile', { uid: 'm', role: 'onsite-mechanic', verificationStatus: 'VERIFIED' }), null);
});
test('legacy shops are honest unverified candidates, and decided shops leave queue', () => {
  const data = { uid: 's', role: 'shop-owner', verified: false };
  const candidate = applicationFrom('providers/s', data)!;
  assert.equal(candidate.legacy, true);
  assert.equal(candidate.submitted, 'Not recorded');
  assert.ok(approvalProblem(candidate));
  assert.equal(applicationFrom('providers/s', { ...data, verificationStatus: 'REJECTED' }), null);
  assert.equal(applicationFrom('providers/s', { ...data, verified: true }), null);
  assert.equal(approvalProblem({ ...candidate, data: { ...data, businessName: 'Real Shop', phone: '123', address: 'Address', latitude: 14, longitude: 121 } }), null);
});
test('shop verification accepts valid submitted business details and rejects an invalid location', () => {
  const data = { uid: 's', role: 'shop-owner', verificationStatus: 'PENDING', business: { name: 'Real Shop', phone: '123', address: 'Address', latitude: 14, longitude: 121 } };
  const application = applicationFrom('users/s/shopVerification/profile', data)!;
  assert.equal(application.name, 'Real Shop');
  assert.equal(approvalProblem(application), null);
  assert.ok(approvalProblem({ ...application, data: { ...data, business: { ...data.business, latitude: 0, longitude: 0 } } }));
});
test('document links accept existing hosts and reject executable or deceptive URLs', () => {
  assert.ok(documentUrl('https://res.cloudinary.com/example/image/upload/cert.png'));
  assert.ok(documentUrl('https://firebasestorage.googleapis.com/v0/b/example/o/file?alt=media&token=test'));
  for (const value of ['javascript:alert(1)', 'https://res.cloudinary.com.evil.test/file', 'http://res.cloudinary.com/file', 'https://user:pass@res.cloudinary.com/file', 'file:///secret', null]) assert.equal(documentUrl(value), null);
});
test('stale submission check ignores property ordering, detects nested and timestamp changes', () => {
  assert.ok(sameSubmission({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 }));
  assert.equal(sameSubmission({ personal: { phone: '1' } }, { personal: { phone: '2' } }), false);
  assert.equal(sameSubmission({ submittedAt: { seconds: 1 } }, { submittedAt: { seconds: 2 } }), false);
});

function loadComponent(file: string, imports: Record<string, unknown>) {
  const exports: Record<string, (...args: any[]) => any> = {};
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, require(name: string) { assert.ok(name in imports, name); return imports[name]; } });
  return exports;
}

test('reject confirmation validates the reason, cancels without writes and prevents duplicate submissions', async () => {
  const slots: any[] = []; let index = 0;
  const jsx = (type: unknown, props: any) => ({ type, props });
  const application = applicationFrom('users/m/providerProfile/profile', { uid: 'm', role: 'onsite-mechanic', verificationStatus: 'PENDING', personal: { fullName: 'Applicant' } })!;
  let requests = 0; let closed = 0; const notices: string[] = [];
  let finish: () => void = () => {}; let fail = false;
  const { VerificationDetails } = loadComponent('../src/components/admin/VerificationDetails.tsx', {
    react: {
      useRef(value: unknown) { const k = index++; slots[k] ??= { current: value }; return slots[k]; },
      useState(value: unknown) { const k = index++; if (!(k in slots)) slots[k] = value; return [slots[k], (v: unknown) => { slots[k] = v; }]; },
      useEffect() {},
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'lucide-react': { X: 'X', ExternalLink: 'ExternalLink' },
    '../../lib/verification': { approvalProblem, display: String, documentUrl, field: () => null, roleLabels, formatRoleLabel, formatCategoryLabel },
    '../../services/verification': {
      loadApplicantName: async () => 'Applicant',
      async reviewApplication(actual: unknown, decision: string, reason: string) {
        assert.equal(actual, application); assert.ok(reason.trim().length >= 5 || decision === 'VERIFIED'); requests++;
        if (fail) throw new Error('Mock transaction denied');
        await new Promise<void>(resolve => { finish = resolve; });
      },
      verificationError: (err: Error) => err.message,
    },
  });
  function render() { index = 0; return VerificationDetails({ application, onClose: () => { closed++; }, onSaved: (text: string) => { notices.push(text); } }); }
  function nodes(node: any): any[] { return !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)]; }
  function button(text: string) { return nodes(render()).find(node => node.type === 'button' && node.props.children === text); }
  function reason(value: string) { nodes(render()).find(node => node.type === 'textarea').props.onChange({ target: { value } }); }
  function submit() { nodes(render()).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); }
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  button('Reject').props.onClick();
  assert.equal(render().props['aria-labelledby'], 'reject-verification-title');
  assert.equal(nodes(render()).find(node => node.type === 'textarea').props.required, true);
  reason('   '); submit(); assert.equal(requests, 0);
  assert.ok(nodes(render()).some(node => node.props?.role === 'alert'));
  reason('Valid reason'); button('Cancel').props.onClick();
  assert.equal(requests, 0); assert.equal(closed, 0); assert.ok(button('Approve'));
  button('Reject').props.onClick();
  assert.equal(nodes(render()).find(node => node.type === 'textarea').props.value, '');
  reason('Valid rejection reason'); submit(); submit();
  assert.equal(requests, 1); assert.equal(button('Cancel').props.disabled, true);
  render().props.onCancel({ preventDefault() {} });
  assert.equal(render().props['aria-labelledby'], 'reject-verification-title');
  assert.ok(nodes(render()).some(node => node.props?.role === 'status'));
  finish(); await settle(); assert.equal(notices.length, 1);
  assert.ok(notices[0].includes('rejection reason was saved'));
  // Failure retains the modal and reason for retry.
  fail = true; submit(); await settle();
  assert.equal(nodes(render()).find(node => node.type === 'textarea').props.value, 'Valid rejection reason');
  assert.ok(nodes(render()).some(node => node.props?.role === 'alert' && node.props.children === 'Mock transaction denied'));
  button('Cancel').props.onClick();
  button('Approve').props.onClick();
  assert.equal(render().props['aria-labelledby'], 'verification-title');
  assert.ok(button('Confirm decision')); // Existing approval confirmation remains intact.
});
