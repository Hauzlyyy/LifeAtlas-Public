import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cliCloud } from '../scripts/cloud-client.mts';

test('staging admin client sends a modern Secret Key as apikey for RPC and Storage', async t => {
  const origin = 'http://127.0.0.1:54321';
  const fixtureKey = 'sb_secret_fixture';
  const environment = {
    NEXT_PUBLIC_SUPABASE_URL: origin,
    LIFEATLAS_STAGING_PROJECT_REF: 'local',
    LIFEATLAS_APP_URL: 'http://127.0.0.1:3000',
    SUPABASE_SECRET_KEY: fixtureKey,
  };
  const previous = Object.fromEntries(Object.keys(environment).map(key => [key, process.env[key]]));
  Object.assign(process.env, environment);
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const headers = new Headers(init?.headers);
    assert.equal(url.origin, origin);
    assert.ok(headers.get('apikey') === fixtureKey);
    assert.ok(!headers.has('authorization'));
    assert.equal(init?.redirect, 'error');
    paths.push(url.pathname);
    if (url.pathname.startsWith('/rest/v1/')) return Response.json({ entry_count: 1, image_count: 1 });
    if (init?.method === 'POST') return Response.json({ Key: 'lifeatlas-media/fixture/media.webp' });
    return new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'image/webp' } });
  });
  try {
    const { client } = cliCloud();
    const snapshot = await client.rpc('lifeatlas_import_snapshot', {});
    assert.equal(snapshot.error, null);
    const uploaded = await client.storage.from('lifeatlas-media').upload('fixture/media.webp', new Uint8Array([1, 2]), { contentType: 'image/webp' });
    assert.equal(uploaded.error, null);
    const downloaded = await client.storage.from('lifeatlas-media').download('fixture/media.webp');
    assert.equal(downloaded.error, null);
    assert.deepEqual(paths, [
      '/rest/v1/rpc/lifeatlas_import_snapshot',
      '/storage/v1/object/lifeatlas-media/fixture/media.webp',
      '/storage/v1/object/lifeatlas-media/fixture/media.webp',
    ]);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('private imports require a separate origin and select its own administrative key', async t => {
  const stageRef = 'a'.repeat(20);
  const privateRef = 'b'.repeat(20);
  const key = 'sb_secret_private_fixture';
  const directory = await mkdtemp(join(tmpdir(), 'lifeatlas-private-target-'));
  const ignored = join(directory, '.lifeatlas');
  const stageFile = join(directory, '.env.local');
  const privateFile = join(ignored, 'private.admin.env');
  const original = process.cwd();
  try {
    await mkdir(ignored);
    await writeFile(stageFile, `NEXT_PUBLIC_SUPABASE_URL=https://${stageRef}.supabase.co\nLIFEATLAS_STAGING_PROJECT_REF=${stageRef}\nLIFEATLAS_APP_URL=http://127.0.0.1:3000\n`);
    const select = (ref: string) => writeFile(privateFile, `LIFEATLAS_PRIVATE_SUPABASE_URL=https://${ref}.supabase.co\nLIFEATLAS_PRIVATE_PROJECT_REF=${ref}\nSUPABASE_SECRET_KEY=${key}\n`);
    process.chdir(directory);
    await select(stageRef);
    assert.throws(() => cliCloud(true), /separate LifeAtlas project/);
    await select(privateRef);
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      assert.equal(url.origin, `https://${privateRef}.supabase.co`);
      assert.ok(new Headers(init?.headers).get('apikey') === key);
      return Response.json(true);
    });
    const result = await cliCloud(true).client.rpc('lifeatlas_catalog_import_ready');
    assert.equal(result.data, true);
    assert.equal(result.error, null);
  } finally {
    process.chdir(original);
    await unlink(privateFile);
    await unlink(stageFile);
    await rmdir(ignored);
    await rmdir(directory);
  }
});
