import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { localWorkspace, matchesProductionHost, runtimeConfig } from '../lib/runtime-config.ts';

const production = {
  LIFEATLAS_RUNTIME_MODE: 'production',
  LIFEATLAS_PRODUCTION_PROJECT_REF: 'abcdefghijklmnopqrst',
  LIFEATLAS_STAGING_PROJECT_REF: 'tsrqponmlkjihgfedcba',
  LIFEATLAS_PRODUCTION_PUBLISHABLE_KEY: 'sb_publishable_test_fixture',
  LIFEATLAS_APP_URL: 'https://atlas.example.test/',
};

test('production derives its endpoint and normalizes the HTTPS app origin', () => {
  const config = runtimeConfig({ ...production, VERCEL_ENV: 'production' });
  assert.equal(config?.mode, 'production');
  assert.equal(config.url, 'https://abcdefghijklmnopqrst.supabase.co');
  assert.equal(config.key, production.LIFEATLAS_PRODUCTION_PUBLISHABLE_KEY);
  assert.equal(config.app.origin, 'https://atlas.example.test');
});

test('incomplete or mixed production settings never fall back to local or staging', () => {
  for (const field of Object.keys(production)) assert.throws(() => runtimeConfig({ ...production, [field]: '' }), field);
  for (const overrides of [
    { LIFEATLAS_RUNTIME_MODE: 'staging' }, { LIFEATLAS_RUNTIME_MODE: 'personal' },
    { LIFEATLAS_PRODUCTION_PROJECT_REF: 'local' }, { LIFEATLAS_STAGING_PROJECT_REF: 'local' },
    { LIFEATLAS_PRODUCTION_PROJECT_REF: production.LIFEATLAS_STAGING_PROJECT_REF },
    { LIFEATLAS_PRODUCTION_PUBLISHABLE_KEY: 'sb_secret_dummy' },
    { LIFEATLAS_PRODUCTION_PUBLISHABLE_KEY: 'sb_publishable_' },
    { NEXT_PUBLIC_SUPABASE_URL: 'https://staging.example.test' },
    { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_other' },
    { LIFEATLAS_TEST_DATA_ID: 'qa' }, { LIFEATLAS_DEMO: '1' }, { LIFEATLAS_TEST_PASSWORD_A: 'dummy' },
    { SUPABASE_SECRET_KEY: 'dummy' }, { SUPABASE_SERVICE_ROLE_KEY: 'dummy' },
    { LIFEATLAS_PRIVATE_OWNER_ID: 'dummy' }, { VERCEL_ENV: 'preview' },
  ]) assert.throws(() => runtimeConfig({ ...production, ...overrides }));
  assert.throws(() => runtimeConfig({ VERCEL_ENV: 'production' }));
  assert.throws(() => runtimeConfig({ VERCEL_ENV: 'preview' }));
});

test('production requires one canonical HTTPS origin outside loopback', () => {
  for (const origin of [
    'http://atlas.example.test', 'https://localhost', 'https://atlas.localhost', 'https://127.0.0.2',
    'https://[::1]', 'https://*.example.test', 'https://example.test/path', 'https://example.test/..',
    'https://example.test?x=1', 'https://example.test#', 'https://user@example.test',
  ]) assert.throws(() => runtimeConfig({ ...production, LIFEATLAS_APP_URL: origin }), origin);
});

test('production rejects mismatched request hosts and forwarded protocols', () => {
  const app = new URL(production.LIFEATLAS_APP_URL);
  const headers = new Headers({ host: app.host, 'x-forwarded-host': app.host, 'x-forwarded-proto': 'https' });
  assert.ok(matchesProductionHost(app, headers));
  for (const [name, value] of [['host', 'other.test'], ['x-forwarded-host', 'other.test'], ['x-forwarded-proto', 'http']]) {
    const bad = new Headers(headers);
    bad.set(name, value);
    assert.equal(matchesProductionHost(app, bad), false);
  }
});

test('test and demo storage never use a personal directory or seed', () => {
  assert.deepEqual(localWorkspace({}), { directory: ['.lifeatlas'], demo: false });
  assert.deepEqual(localWorkspace({ LIFEATLAS_DEMO: '1' }), { directory: ['.lifeatlas', 'demo'], demo: true });
  assert.deepEqual(localWorkspace({ LIFEATLAS_TEST_DATA_ID: 'test-1' }),
    { directory: ['.lifeatlas', 'qa', 'test-1'], demo: true });
  for (const id of ['.', 'bad/id', ' ', 'x'.repeat(61)]) {
    assert.throws(() => localWorkspace({ LIFEATLAS_TEST_DATA_ID: id }));
  }
  assert.throws(() => localWorkspace({ LIFEATLAS_DEMO: 'true' }));
});

test('personal and staging retain local defaults and runtime selection', () => {
  assert.equal(runtimeConfig({}), null);
  assert.equal(runtimeConfig({ LIFEATLAS_RUNTIME_MODE: 'personal', LIFEATLAS_STAGING_PROJECT_REF: 'local' }), null);
  const staging = { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321', LIFEATLAS_STAGING_PROJECT_REF: 'local',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture', LIFEATLAS_APP_URL: 'http://127.0.0.1:3000' };
  assert.equal(runtimeConfig(staging)?.mode, 'staging');
  assert.equal(runtimeConfig({ ...staging, LIFEATLAS_RUNTIME_MODE: 'staging' })?.url, staging.NEXT_PUBLIC_SUPABASE_URL);
  assert.throws(() => runtimeConfig({ ...staging, LIFEATLAS_RUNTIME_MODE: 'personal' }));
  assert.throws(() => runtimeConfig({ LIFEATLAS_RUNTIME_MODE: 'staging' }));
});

test('offline production check never prints configuration values', () => {
  for (const valid of [true, false]) {
    const result = spawnSync(process.execPath, ['scripts/check-production.mts'], {
      env: { ...production, LIFEATLAS_RUNTIME_MODE: valid ? 'production' : 'personal' }, encoding: 'utf8',
    });
    assert.equal(result.status, valid ? 0 : 1, result.stderr);
    for (const secret of [production.LIFEATLAS_PRODUCTION_PROJECT_REF, production.LIFEATLAS_PRODUCTION_PUBLISHABLE_KEY]) {
      assert.ok(!(result.stdout + result.stderr).includes(secret));
    }
  }
});
