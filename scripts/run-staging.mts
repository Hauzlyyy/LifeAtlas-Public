import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { loadEnvFile } from 'node:process';
import { legacyJwtRole, serviceOrigin, stagingOrigin } from '../lib/cloud-target.ts';

try {
  try { loadEnvFile('.env.local'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const env = { ...process.env, LIFEATLAS_RUNTIME_MODE: 'staging', LIFEATLAS_TEST_DATA_ID: '', LIFEATLAS_DEMO: '' };
  stagingOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.LIFEATLAS_STAGING_PROJECT_REF);
  const origin = serviceOrigin(process.env.LIFEATLAS_APP_URL);
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  if (origin.origin !== 'http://127.0.0.1:3000' || !(key.startsWith('sb_publishable_') || legacyJwtRole(key) === 'anon') ||
      Object.keys(process.env).some(name => /^(?:SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|SUPABASE_ACCESS_TOKEN|LIFEATLAS_TEST_(?:EMAIL|PASSWORD))/i.test(name))) {
    throw new Error('Staging settings rejected');
  }
  const require = createRequire(import.meta.url);
  const server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '3000'], {
    env, stdio: 'inherit',
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal));
  server.on('exit', code => { process.exitCode = code ?? 1; });
  server.on('error', () => { console.error('LifeAtlas staging could not start.'); process.exitCode = 1; });
} catch {
  console.error('Check the staging project reference, publishable key and http://127.0.0.1:3000 origin. Keep admin and test credentials in their dedicated files.');
  process.exitCode = 1;
}
