import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { demoSeed } from '../lib/demo-seed.ts';
import { normalizeSeed } from '../lib/seed.ts';
import { emptyPlanner, plannerSchema } from '../lib/planner-schema.ts';

test('PostgreSQL migration isolates owners, media and explicitly shared fields', async () => {
  const db = new PGlite();
  const owner = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';
  const photo = '20325487-35a9-48a1-9ea8-434f49572a2b';
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create function storage.foldername(name text) returns text[] language sql immutable as $$
        select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/'))-1]
      $$;
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
      create table storage.objects(bucket_id text, name text);
      alter table storage.objects enable row level security;
      grant usage on schema auth, storage, public to authenticated, anon;
      grant select, insert, delete on storage.objects to authenticated;
      insert into auth.users values ('${owner}'), ('${other}');
    `);
    for (const migration of ['202612110001_lifeatlas.sql', '202612110002_private_cloud_access.sql', '202612110003_snapshot_import.sql', '202612120001_catalog_media.sql']) {
      await db.exec(readFileSync(new URL(`../supabase/migrations/${migration}`, import.meta.url), 'utf8'));
    }
    const report = (await db.query(readFileSync(new URL('../supabase/checks/production-verify.sql', import.meta.url), 'utf8'))).rows[0];
    assert.ok(Number(report.validated_checks) > 0);
    assert.deepEqual({ ...report, validated_checks: null }, {
      tables_present: 8, tables_with_rls: 8, foreign_keys: 9, validated_checks: null, explicit_indexes: 4, public_functions_present: 13,
      table_grants_ok: true, function_grants_ok: true, storage_policies_present: 3, private_bucket_ok: true,
      access_mode: 'single_owner', admitted_rows: 0, entry_rows: 0, import_rows: 0, media_rows: 0,
    });
    await db.exec('set role service_role');
    await db.query('select public.lifeatlas_admit($1)', [owner]);
    await assert.rejects(db.query('select public.lifeatlas_admit($1)', [other]), /LA409/);
    await db.exec(`set role authenticated; set request.jwt.claim.sub to '${other}';`);
    assert.equal((await db.query('select public.lifeatlas_has_access() as allowed')).rows[0].allowed, false);
    await assert.rejects(db.query("select public.lifeatlas_save_entry('denied','goals','{}','{}',null)"), /42501/);
    await db.exec("set role service_role; select public.lifeatlas_set_access_mode('invited');");
    await db.query('select public.lifeatlas_admit($1)', [other]);
    await assert.rejects(db.query("select public.lifeatlas_set_access_mode('single_owner')"), /LA409/);
    await db.exec(`set role authenticated; set request.jwt.claim.sub to '${owner}';`);
    const payload = JSON.stringify({ title: 'Private title', notes: 'Private note', status: 'planned' });
    const created = await db.query<{ updated_at: string }>(`select updated_at::text from public.lifeatlas_save_entry('sample','goals',$1::jsonb,'{}',null)`, [payload]);
    assert.equal(created.rows.length, 1);
    await assert.rejects(db.query(`select public.lifeatlas_save_entry('sample','goals',$1::jsonb,'{}',null)`, [payload]), /LA409|P0001/);
    await assert.rejects(db.query(`select public.lifeatlas_save_entry('invalid-money','wishlist','{"title":"Price","status":"planned","price_idr":-1}'::jsonb,'{}',null)`), /check constraint/);
    await db.query(`select public.lifeatlas_save_entry('linked','experiences',$1::jsonb,'{sample}',null)`, [payload]);
    const share = await db.query<{ token: string }>(`select public.lifeatlas_publish('sample','Approved title','Approved summary') as token`);
    await db.query(`insert into storage.objects values ('lifeatlas-media',$1), ('lifeatlas-media',$2)`, [`${owner}/${photo}.webp`, `${owner}/${photo}-thumb.webp`]);
    const attached = await db.query<{ updated_at: string }>(`select updated_at::text from public.lifeatlas_save_entry('photo','experiences',$1::jsonb,'{}',null)`, [
      JSON.stringify({ title: 'Media sample', status: 'planned', cover_image: { id: photo, alt: 'Synthetic photo' } }),
    ]);
    await assert.rejects(db.query('select public.lifeatlas_claim_media_removal($1)', [photo]), /LA409/);
    assert.equal((await db.query('delete from storage.objects returning name')).rows.length, 0);
    await db.exec(`set request.jwt.claim.sub to '${other}';`);
    assert.equal((await db.query(`select * from public.lifeatlas_entries`)).rows.length, 0);
    assert.equal((await db.query(`select * from public.lifeatlas_links`)).rows.length, 0);
    assert.equal((await db.query(`select * from public.lifeatlas_shares`)).rows.length, 0);
    assert.equal((await db.query(`select * from storage.objects`)).rows.length, 0);
    await assert.rejects(db.query(`insert into storage.objects values ('lifeatlas-media',$1)`, [`${owner}/${photo}.webp`]), /row-level security/);
    await assert.rejects(db.query(`select public.lifeatlas_save_entry('other','goals',$1::jsonb,'{sample}',null)`, [payload]), /LA400/);
    await assert.rejects(db.query('select public.lifeatlas_import_snapshot($1,$2,$3,true)', [owner, 'a'.repeat(64), '{}']), /permission denied/);
    await db.exec(`reset request.jwt.claim.sub; set role anon;`);
    await assert.rejects(db.query(`select * from public.lifeatlas_entries`), /permission denied/);
    const published = await db.query(`select * from public.lifeatlas_public_share($1)`, [share.rows[0].token]);
    assert.deepEqual(published.rows, [{ title: 'Approved title', summary: 'Approved summary' }]);
    await db.exec(`set role authenticated; set request.jwt.claim.sub to '${owner}';`);
    await db.query(`select public.lifeatlas_delete_entry('sample',$1)`, [created.rows[0].updated_at]);
    await db.query(`select public.lifeatlas_delete_entry('photo',$1)`, [attached.rows[0].updated_at]);
    await db.query('select public.lifeatlas_claim_media_removal($1)', [photo]);
    assert.equal((await db.query('delete from storage.objects returning name')).rows.length, 2);
    await assert.rejects(db.query(`insert into storage.objects values ('lifeatlas-media',$1)`, [`${owner}/${photo}.webp`]), /row-level security/);
    assert.equal((await db.query(`select * from public.lifeatlas_links`)).rows.length, 0);
    assert.equal((await db.query(`select * from public.lifeatlas_public_share($1)`, [share.rows[0].token])).rows.length, 0);
    await db.exec(`reset role;`);
    await db.query(`insert into public.lifeatlas_entries(owner_id,id,kind,payload) values ($1,'sample','goals',$2)
      on conflict (owner_id,id) do nothing`, [owner, payload]);
    const tombstone = await db.query<{ deleted_at: Date }>(`select deleted_at from public.lifeatlas_entries where id = 'sample'`);
    assert.ok(tombstone.rows[0].deleted_at);

    const entries = normalizeSeed(demoSeed);
    const planner = plannerSchema.parse({ ...emptyPlanner, horizon: 70, showWidgets: false });
    entries.push({ id: 'settings', kind: 'settings', data: { title: 'Fixture settings', status: 'unconfirmed', planner }, related: [] });
    const goal = entries.find(item => item.kind === 'goals')!;
    const experience = entries.find(item => item.kind === 'experiences')!;
    experience.related = [goal.id];
    goal.updatedAt = '2026-01-01T00:00:00.000Z';
    const catalogPhoto = {
      id: photo, alt: { id: 'Uji', en: 'Fixture', zh: '测试' }, description: { id: 'Uji', en: 'Fixture', zh: '测试' },
      credit: 'Fixture author', license: 'CC BY 4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/',
      source: 'https://example.test/photo',
    };
    goal.data.catalog = experience.data.catalog = { images: [catalogPhoto] };
    const metadata = { source_note: 'Synthetic import' };
    const snapshot = { schema_version: 1, seed_metadata: metadata, entries };
    await db.exec('set role service_role');
    assert.equal((await db.query('select public.lifeatlas_catalog_import_ready() as ready')).rows[0].ready, true);
    const run = (digest: string, data = snapshot) => db.query<{ entry_count: number; image_count: number }>(
      'select entry_count, image_count from public.lifeatlas_import_snapshot($1,$2,$3,true)', [other, digest.repeat(64), JSON.stringify(data)],
    );
    await assert.rejects(run('b'), /LA422/);
    await db.exec('reset role');
    await db.query("insert into storage.objects values ('lifeatlas-media', $1)", [`${other}/${photo}.webp`]);
    await db.exec('set role service_role');
    await assert.rejects(run('b'), /LA422/);
    assert.equal((await db.query('select id from public.lifeatlas_entries where owner_id = $1', [other])).rows.length, 0);
    assert.equal((await db.query('select digest from public.lifeatlas_import_receipts where owner_id = $1', [other])).rows.length, 0);
    await db.exec('reset role');
    await db.query("insert into storage.objects values ('lifeatlas-media', $1)", [`${other}/${photo}-thumb.webp`]);
    await db.exec('set role service_role');
    assert.deepEqual((await run('b')).rows[0], { entry_count: entries.length, image_count: 1 });
    assert.deepEqual((await run('b')).rows[0], { entry_count: entries.length, image_count: 1 });
    const changed = { ...snapshot, entries: [...entries,
      { ...goal, id: 'extra', data: { ...goal.data, title: 'New' }, related: ['missing'] },
    ] };
    await assert.rejects(run('c', changed), /LA400/);
    const conflict = { ...snapshot, entries: entries.map(item => item.id === goal.id ? { ...item, data: { ...item.data, title: 'Conflict' } } : item) };
    await assert.rejects(run('d', conflict), /LA409/);
    await db.exec(`set role authenticated; set request.jwt.claim.sub to '${other}';`);
    await assert.rejects(db.query('select public.lifeatlas_catalog_import_ready()'), /permission denied/);
    await assert.rejects(db.query('select public.lifeatlas_claim_media_removal($1)', [photo]), /LA409/);
    assert.equal((await db.query('select id from public.lifeatlas_entries')).rows.length, entries.length);
    assert.deepEqual((await db.query('select payload from public.lifeatlas_seed_metadata')).rows, [{ payload: metadata }]);
    assert.deepEqual((await db.query("select payload->'planner' as planner from public.lifeatlas_entries where id = 'settings'")).rows, [{ planner }]);
    assert.equal((await db.query('select * from public.lifeatlas_import_receipts')).rows.length, 1);
    assert.equal((await db.query('select target_id from public.lifeatlas_links')).rows[0].target_id, goal.id);
    await db.exec(`set request.jwt.claim.sub to '${owner}';`);
    assert.equal((await db.query("select payload from public.lifeatlas_entries where id = 'settings'")).rows.length, 0);
    assert.equal((await db.query('select * from public.lifeatlas_import_receipts')).rows.length, 0);
    await db.exec('set role service_role');
    await db.query('select public.lifeatlas_revoke_access($1)', [other]);
    await db.exec("select public.lifeatlas_set_access_mode('single_owner')");
    await db.exec(`set role authenticated; set request.jwt.claim.sub to '${other}';`);
    assert.equal((await db.query('select id from public.lifeatlas_entries')).rows.length, 0);
    await db.exec('reset role');
    assert.equal((await db.query('select id from public.lifeatlas_entries where owner_id = $1', [other])).rows.length, entries.length);
  } finally { await db.close(); }
});
