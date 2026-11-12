import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run only through firebase emulators:exec with demo-veresc-admin.');
const result = spawnSync(process.execPath, ['--test', '--test-skip-pattern=contact-profile', fileURLToPath(new URL('./rules.test.mjs', import.meta.url))], {
  env: { ...process.env, CONTACT_RULES_BASELINE: '1' },
  stdio: 'inherit',
  windowsHide: true,
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
