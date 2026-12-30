import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { legacyJwtRole, stagingOrigin } from '../lib/cloud-target.ts';
import { readLocalEnv } from '../scripts/cloud-client.mts';

const web = readLocalEnv('.env.local');
const credentials = readLocalEnv('.lifeatlas/staging.test.env');

const values = [
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? web.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? web.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  process.env.LIFEATLAS_STAGING_PROJECT_REF ?? web.LIFEATLAS_STAGING_PROJECT_REF,
  credentials.LIFEATLAS_TEST_EMAIL_A, credentials.LIFEATLAS_TEST_PASSWORD_A,
  credentials.LIFEATLAS_TEST_EMAIL_B, credentials.LIFEATLAS_TEST_PASSWORD_B,
] as const;

test('dedicated Supabase staging isolates two invited synthetic accounts', {
  skip: values.every(Boolean) ? false : 'No dedicated Supabase configuration and two staging test accounts were supplied.',
  timeout: 90_000,
}, async () => {
  const [rawUrl, key, ref, emailA, passwordA, emailB, passwordB] = values as readonly [string, string, string, string, string, string, string];
  assert.ok(emailA.toLowerCase() !== emailB.toLowerCase(), 'Choose two different synthetic accounts.');
  const url = stagingOrigin(rawUrl, ref);
  assert.ok(key.startsWith('sb_publishable_') || legacyJwtRole(key) === 'anon', 'Use the publishable API key for the staging test.');
  const makeClient = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const a = makeClient();
  const b = makeClient();
  const guest = makeClient();
  const resumed = makeClient();
  let paths: string[] = [];
  const id = `qa-${randomUUID()}`;
  const asset = randomUUID();
  const bytes = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#607a51' } }).webp().toBuffer();
  let current: { updated_at: string } | null = null;
  try {
    const [loginA, loginB] = await Promise.all([
      a.auth.signInWithPassword({ email: emailA, password: passwordA }),
      b.auth.signInWithPassword({ email: emailB, password: passwordB }),
    ]);
    assert.ok(loginA.data.user && loginA.data.session && loginB.data.user && loginB.data.session,
      'Both synthetic test accounts must be able to sign in.');
    assert.ok(loginA.data.user.email_confirmed_at && loginB.data.user.email_confirmed_at, 'Both synthetic emails must be confirmed.');
    const owner = loginA.data.user.id;
    assert.ok(owner !== loginB.data.user.id, 'Synthetic staging accounts must be distinct.');
    const { access_token, refresh_token } = loginA.data.session;
    const restored = await resumed.auth.setSession({ access_token, refresh_token });
    assert.ok(restored.data.user?.id === owner, 'A fresh client must be able to resume the owner session.');
    const restoredUser = await resumed.auth.getUser();
    assert.ok(restoredUser.data.user?.id === owner, 'The resumed session must authenticate as the original account.');
    const admissions = await Promise.all([a.rpc('lifeatlas_has_access'), b.rpc('lifeatlas_has_access')]);
    assert.ok(admissions.every(result => result.data === true), 'Both synthetic accounts must be admitted.');
    const anonymous = await guest.from('lifeatlas_entries').select('id').limit(1);
    assert.ok(anonymous.error, 'Anonymous data access must be denied.');

    const bucket = a.storage.from('lifeatlas-media');
    paths = [`${owner}/${asset}.webp`, `${owner}/${asset}-thumb.webp`];
    for (const path of paths) assert.ok(!(await bucket.upload(path, bytes, { contentType: 'image/webp', upsert: false })).error, 'Owner upload failed.');
    const loaded = await bucket.download(paths[0]);
    assert.ok(loaded.data);
    assert.deepEqual(Buffer.from(await loaded.data.arrayBuffer()), bytes);
    assert.ok((await b.storage.from('lifeatlas-media').download(paths[0])).error, 'Another owner must not download the file.');
    assert.ok((await b.storage.from('lifeatlas-media').createSignedUrl(paths[0], 30)).error,
      'Another owner must not be able to sign the file.');
    const signed = await bucket.createSignedUrl(paths[0], 30);
    assert.ok(signed.data?.signedUrl, 'The owner must be able to create a signed preview.');
    assert.ok(new URL(signed.data.signedUrl).origin === url, 'The signed preview must use the selected staging project.');
    const preview = await fetch(signed.data.signedUrl, { redirect: 'error', signal: AbortSignal.timeout(8000) });
    assert.ok(preview.ok, 'The signed preview must be readable.');
    assert.deepEqual(Buffer.from(await preview.arrayBuffer()), bytes);

    const create = await a.rpc('lifeatlas_save_entry', { entry_id: id, entry_kind: 'experiences',
      body: { title: 'Synthetic staging check', status: 'planned', cover_image: { id: asset, alt: 'Synthetic sample' } }, targets: [], expected: null });
    assert.ok(!create.error && create.data, 'The owner must be able to create an entry.');
    current = create.data;
    const own = await a.from('lifeatlas_entries').select('id').eq('id', id);
    assert.equal(own.data?.length, 1);
    const other = await b.from('lifeatlas_entries').select('id').eq('id', id);
    assert.equal(other.data?.length, 0);
    assert.ok((await b.rpc('lifeatlas_delete_entry', { entry_id: id, expected: current!.updated_at })).error);
    assert.ok((await a.rpc('lifeatlas_claim_media_removal', { asset })).error, 'Referenced media must not be deleted.');
    const edit = await a.rpc('lifeatlas_save_entry', { entry_id: id, entry_kind: 'experiences',
      body: { title: 'Edited synthetic staging check', status: 'completed' }, targets: [], expected: current!.updated_at });
    assert.ok(!edit.error && edit.data, 'The owner must be able to edit an entry.');
    current = edit.data;
    assert.ok(!(await a.rpc('lifeatlas_claim_media_removal', { asset })).error);
    const removed = await bucket.remove(paths);
    assert.ok(!removed.error && removed.data.length === paths.length, 'Storage must delete both renditions.');
    for (const path of paths) {
      assert.ok((await bucket.download(path, { cacheNonce: randomUUID() })).error,
        'An uncached request must not retrieve deleted media.');
    }
    assert.ok((await bucket.createSignedUrl(paths[0], 30)).error, 'Deleted media must not receive a new signed preview.');
    assert.ok(!(await a.rpc('lifeatlas_delete_entry', { entry_id: id, expected: current!.updated_at })).error);
    current = null;
    assert.equal((await a.from('lifeatlas_entries').select('id').eq('id', id)).data?.length, 0);
  } finally {
    if (current) await a.rpc('lifeatlas_delete_entry', { entry_id: id, expected: current.updated_at });
    if (paths.length) {
      await a.rpc('lifeatlas_claim_media_removal', { asset });
      await a.storage.from('lifeatlas-media').remove(paths);
    }
    await Promise.all([a.auth.signOut({ scope: 'local' }), b.auth.signOut({ scope: 'local' })]);
  }
});
