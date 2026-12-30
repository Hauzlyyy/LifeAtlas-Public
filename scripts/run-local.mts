import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const [mode, port = mode === 'demo' ? '3002' : '3001', ...extra] = process.argv.slice(2);
const demo = mode === 'demo';
const command = demo ? 'dev' : mode;
if (!['dev', 'start'].includes(command) || !/^\d{2,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535 || extra.length) {
  console.error('Usage: npm run demo, npm run dev:local or npm run start:local [-- PORT]. Choose a loopback port between 1024 and 65535.');
  process.exit(1);
}

const require = createRequire(import.meta.url);
const env = { ...process.env };
for (const name of Object.keys(env)) {
  if (/^(?:SUPABASE_|LIFEATLAS_TEST_)/i.test(name)) delete env[name];
}
const next = spawn(process.execPath, [require.resolve('next/dist/bin/next'), command, '--hostname', '127.0.0.1', '--port', port], {
  stdio: 'inherit',
  env: {
    ...env,
    NEXT_PUBLIC_SUPABASE_URL: '',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '',
    LIFEATLAS_RUNTIME_MODE: 'personal',
    LIFEATLAS_TEST_DATA_ID: '',
    LIFEATLAS_DEMO: demo ? '1' : '',
  },
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => next.kill(signal));
next.on('exit', code => { process.exitCode = code ?? 1; });
next.on('error', () => {
  console.error('Could not start the local LifeAtlas server.');
  process.exitCode = 1;
});
