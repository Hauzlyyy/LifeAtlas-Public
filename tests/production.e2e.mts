import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, get } from 'node:http';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';

const host = 'atlas.example.test';
const ref = 'abcdefghijklmnopqrst';

for (const valid of [true, false]) {
  test(`production build with ${valid ? 'isolated' : 'mixed'} runtime settings`, { timeout: 30_000 }, async t => {
    const reserve = createServer();
    await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
    const address = reserve.address();
    assert.ok(address && typeof address !== 'string');
    const port = address.port;
    await new Promise<void>(resolve => reserve.close(() => resolve()));
    const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
      env: {
        ...process.env, NEXT_TELEMETRY_DISABLED: '1', LIFEATLAS_RUNTIME_MODE: 'production',
        LIFEATLAS_PRODUCTION_PROJECT_REF: ref, LIFEATLAS_STAGING_PROJECT_REF: valid ? 'tsrqponmlkjihgfedcba' : ref,
        LIFEATLAS_PRODUCTION_PUBLISHABLE_KEY: 'sb_publishable_fixture', LIFEATLAS_APP_URL: `https://${host}`,
        NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', LIFEATLAS_MAINTENANCE: '',
        LIFEATLAS_DEMO: '', LIFEATLAS_TEST_DATA_ID: '',
      },
      stdio: 'ignore',
    });
    t.after(() => { child.kill(); });
    function request(path: string, domain = host) {
      return new Promise<{ status?: number; body: string; csp?: string; cache?: string }>((resolve, reject) => {
        get({ hostname: '127.0.0.1', port, path, headers: { host: domain, 'x-forwarded-proto': 'https' } }, res => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', chunk => { body += chunk; });
          res.on('end', () => resolve({ status: res.statusCode, body, csp: res.headers['content-security-policy'], cache: res.headers['cache-control'] }));
        }).on('error', reject);
      });
    }
    for (let attempt = 0; ; attempt++) {
      if (await request('/api/health').catch(() => null)) break;
      assert.ok(attempt < 60 && child.exitCode === null, 'Next server did not start');
      await setTimeout(250);
    }
    const health = await request('/api/health');
    assert.equal(health.status, valid ? 200 : 503);
    assert.deepEqual(JSON.parse(health.body), { status: valid ? 'ok' : 'unavailable' });
    const atlas = await request('/api/atlas');
    assert.equal(atlas.status, valid ? 401 : 503);
    assert.deepEqual(JSON.parse(atlas.body), { error: valid ? 'unauthenticated' : 'configuration' });
    assert.match(atlas.cache ?? '', /no-store/);
    if (valid) {
      assert.equal((await request('/api/atlas', 'other.example.test')).status, 403);
      assert.equal((await request('/login', 'other.example.test')).status, 403);
      const login = await request('/login');
      assert.equal(login.status, 200);
      assert.ok(login.csp?.includes(`https://${ref}.supabase.co`));
      assert.ok(!login.body.includes('sb_publishable_fixture'));
    }
  });
}
