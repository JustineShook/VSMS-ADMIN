import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/pages/ActionReviewPage.tsx', import.meta.url), 'utf8');
const start = source.indexOf('const refresh = useCallback');
const end = source.indexOf('\n  useEffect', start);
assert.ok(start >= 0 && end > start);
const code = ts.transpile(source.slice(start, end) + '\nreturn refresh;', { target: ts.ScriptTarget.ES2022 });

test('production manual review loads booking counts without reading automatic policy records or writing statuses', async () => {
  const calls: string[] = [], rows = [{ id: 'provider', count: 4, eventType: 'provider_decline' }];
  let result: unknown, error = '';
  const refresh = new Function('useCallback', 'automaticPolicyAvailable', 'loadActionRiskQueue', 'loadAutomaticSuspensionCases',
    'setBusy', 'setError', 'setAutomaticUnavailable', 'setCases', 'bookingError', code)(
    (fn: unknown) => fn, false,
    async () => { calls.push('manual'); return rows; },
    async () => { calls.push('automatic'); throw new Error('Automatic policy must not be read'); },
    () => {}, (value: string) => { error = value; }, () => {}, (value: unknown) => { result = value; }, String,
  );
  await refresh();
  assert.deepEqual(calls, ['manual']);
  assert.deepEqual(result, rows);
  assert.equal(error, '');
});
