import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { localTestProfile } from './local-test-profile.mjs';

const names = process.argv.slice(2);
if (!names.length || names.some((name) => !name)) throw new Error('Specify one or more local test profiles.');
for (const name of names) localTestProfile(name);

const selected = names.flatMap((name) => name === 'commerce' ? ['commerce', 'brokerage'] : [name]);
for (const name of new Set(selected)) {
  const { origin } = localTestProfile(name);
  const env = { ...process.env, SOUQAK_LOCAL_TEST_PROFILE: name, SOUQAK_LOCAL_TEST_RUN: randomBytes(16).toString('hex') };
  const supervisor = fork(fileURLToPath(new URL('./local-api.mjs', import.meta.url)),
    ['--auth-fixtures', '--market-fixtures'], { env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const stopped = once(supervisor, 'exit');
  let spawned = false;
  supervisor.on('message', (message) => { spawned = message === 'local-test-server-spawned'; });
  try {
    const readiness = `${origin}/api/health/readiness`;
    for (let attempt = 0; ; attempt++) {
      if (supervisor.exitCode !== null || supervisor.signalCode !== null || attempt === 180) {
        throw new Error(`Isolated profile ${name} failed to start.`);
      }
      const status = spawned ? await fetch(readiness, { redirect: 'error', signal: AbortSignal.timeout(600) }).catch(() => null) : null;
      if (status?.ok && (await status.json()).ok === true) break;
      await sleep(500);
    }
    const suite = name === 'brokerage' ? 'commerce' : name;
    const brokerageCase = '^seller owns campaign writes';
    const filters = name === 'brokerage' ? ['--test-name-pattern=' + brokerageCase]
      : name === 'commerce' ? ['--test-skip-pattern=' + brokerageCase] : [];
    const file = suite === 'marketplace' ? 'test-marketplace.mjs' : `test-native-${suite}.mjs`;
    const test = spawn(process.execPath, ['--test', '--test-concurrency=1', ...filters,
      fileURLToPath(new URL(file, import.meta.url))], { env, stdio: 'inherit' });
    const [code] = await once(test, 'exit');
    if (code !== 0) process.exitCode = 1;
  } finally {
    if (supervisor.connected) supervisor.send('stop-local-test');
    await stopped;
  }
}
