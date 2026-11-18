import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/services/bookings.ts', import.meta.url), 'utf8');
const start = source.indexOf('export async function loadAutomaticSuspensionCases');
const end = source.indexOf('/** Groups distinct bookings', start);
assert.ok(start >= 0 && end > start);
const compiled = ts.transpile(source.slice(start, end), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });

function fixture(authorized = true, failure?: Error) {
  const requests: unknown[] = [];
  const cases = ['open', 'resolved'].map((status, index) => ({
    id: `case-${index}`, data: () => ({ providerId: 'provider', providerRole: 'onsite-mechanic', status, count: 4,
      evidence: [{ bookingId: 'booking', occurredAt: { toDate: () => new Date('2026-01-01') }, reason: 'Unavailable' }] }),
  }));
  const firestore = {
    collection: (_db: unknown, path: string) => path,
    orderBy: (...args: unknown[]) => args,
    query: (...args: unknown[]) => { requests.push(args); return args; },
    getDocsFromServer: async () => { if (failure) throw failure; return { docs: cases }; },
    doc: (_db: unknown, ...parts: string[]) => parts.join('/'),
    getDocFromServer: async (path: string) => ({ exists: () => path.startsWith('users/'), data: () => path.startsWith('users/') ? { displayName: 'Mechanic', accountStatus: 'active' } : undefined }),
  };
  const exports: Record<string, any> = {};
  new Function('exports', 'require', 'auth', 'hasAdminAccess', 'getDb', compiled)(exports,
    () => firestore, { currentUser: { uid: 'admin' } }, async () => authorized, async () => ({}));
  return { load: exports.loadAutomaticSuspensionCases as () => Promise<any[]>, requests };
}

test('automatic Action Review retains open and resolved cases, evidence, and accounts without listings', async () => {
  const { load, requests } = fixture();
  const cases = await load();
  assert.deepEqual(requests, [['providerSuspensionCases', ['createdAt', 'desc']]]);
  assert.deepEqual(cases.map(item => item.caseStatus), ['open', 'resolved']);
  assert.deepEqual(cases.map(item => item.automaticCaseId), ['case-0', 'case-1']);
  assert.equal(cases[0].account.listingVisibility, 'missing');
  assert.equal(cases[0].events[0].reason, 'Unavailable');
  assert.equal(cases[0].events[0].eventType, 'provider_decline');
  assert.equal(cases[0].count, 4);
});

test('automatic case lookup requires admin verification before querying and preserves query errors', async () => {
  const denied = fixture(false);
  await assert.rejects(denied.load(), /Administrator access/);
  assert.deepEqual(denied.requests, []);
  const failure = Object.assign(new Error('Rules not deployed'), { code: 'permission-denied' });
  await assert.rejects(fixture(true, failure).load(), error => error === failure);
});
