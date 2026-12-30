import { runtimeConfig } from '../lib/runtime-config.ts';

// Deliberately avoid .env.local and CLI credentials. Check only the supplied server environment.
try {
  if (runtimeConfig(process.env)?.mode !== 'production') throw new Error();
  console.log('LifeAtlas production settings passed offline validation. No connection was made.');
} catch {
  console.error('Invalid LifeAtlas production settings. Check runtime mode, project references, publishable key, HTTPS origin and environment isolation.');
  process.exitCode = 1;
}
