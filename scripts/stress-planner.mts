import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { PGlite } from '@electric-sql/pglite';
import { demoSeed } from '../lib/demo-seed.ts';
import { addDays } from '../lib/life-planner.ts';
import { entrySchema, matchesEntry, type Entry } from '../lib/model.ts';
import { emptyPlanner, plannerSchema } from '../lib/planner-schema.ts';
import { plannerJsonCharacters, standardJsonCharacters } from '../lib/planner-limits.ts';
import { normalizeSeed } from '../lib/seed.ts';

const sampleDate = (offset: number) => addDays('2022-01-01', offset % 1826);
const notes = 'Synthetic multi-year capacity fixture.';
const clock = '2026-01-01T00:00:00.000Z';
const entries: Entry[] = normalizeSeed(demoSeed).map(entry => ({ ...entry, updatedAt: clock }));
for (let i = 0; i < 1200; i++) {
  entries.push({ id: `stress-journal-${i}`, kind: 'journal', updatedAt: clock, related: ['demo-goal'],
    data: { title: `Synthetic note ${i}`, status: 'planned', body: notes, target_date: sampleDate(i) } });
}
const persistedEvents = Array.from({ length: 5000 }, (_, i) => ({
  id: randomUUID(), date: sampleDate(i), kind: 'task' as const, action: 'recorded' as const,
})).slice(-100).reverse();
const planner = {
  ...emptyPlanner,
  tasks: Array.from({ length: 1600 }, (_, i) => ({
    id: randomUUID(), title: `Synthetic task ${i}`, notes, kind: 'task', priority: 'medium',
    due: sampleDate(i), completedOn: i % 2 ? sampleDate(i + 1) : null, entryId: 'demo-goal', parentId: null,
  })),
  habits: Array.from({ length: 8 }, (_, i) => ({
    id: randomUUID(), title: `Synthetic habit ${i}`, notes, schedules: [{ from: '2022-01-01', rate: 'daily', weekdays: [1, 2, 3, 4, 5, 6, 7] }],
    completions: Array.from({ length: 900 }, (_, j) => sampleDate(j * 2)),
  })),
  sessions: Array.from({ length: 1750 }, (_, i) => ({
    id: randomUUID(), title: `Synthetic study ${i}`, date: sampleDate(i), minutes: 55, notes, skillId: 'demo-skill', resource: null,
  })),
  deposits: Array.from({ length: 700 }, (_, i) => ({
    id: randomUUID(), date: sampleDate(i), amount: 7000, note: 'Synthetic deposit', allocations: [{ entryId: 'demo-goal', amount: 5000 }],
  })),
  reflections: Array.from({ length: 180 }, (_, i) => ({
    id: randomUUID(), period: 'week', date: addDays('2022-01-03', i * 7), notes,
  })),
  activity: persistedEvents,
};
const row: Entry = { id: 'settings', kind: 'settings', related: [], data: {
  title: 'Synthetic settings', status: 'unconfirmed', planner: plannerSchema.parse(planner),
} };
const body = JSON.stringify(row);
assert.ok(body.length > standardJsonCharacters && body.length < plannerJsonCharacters);
assert.ok(entrySchema.safeParse(row).success);
const legacy = process.argv.includes('--legacy');
const fixtureId = randomUUID();
const directory = join('.lifeatlas', 'qa', fixtureId);
await mkdir(directory, { recursive: true });
await writeFile(join(directory, 'atlas.json'), JSON.stringify({ entries, seed_metadata: null, catalog_version: 2 }));

function statistics(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (percentile: number) => Math.round(sorted[Math.ceil(values.length * percentile) - 1] * 10) / 10;
  return { samples: values.length, medianMs: at(0.5), p95Ms: at(0.95) };
}

async function sample<T>(n: number, callback: () => T | Promise<T>) {
  const times: number[] = [];
  let value!: T;
  for (let i = 0; i < n; i++) {
    const begin = performance.now();
    value = await callback();
    times.push(performance.now() - begin);
  }
  return { ...statistics(times), value };
}

const ephemeralPort = await new Promise<number>((accept, reject) => {
  const socket = createServer().once('error', reject);
  socket.listen(0, '127.0.0.1', () => {
    const address = socket.address();
    socket.close(() => address && typeof address === 'object' ? accept(address.port) : reject(new Error('Missing test port')));
  });
});
const base = `http://127.0.0.1:${ephemeralPort}`;
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(ephemeralPort)], {
  env: { ...process.env, LIFEATLAS_TEST_DATA_ID: fixtureId, LIFEATLAS_DEMO: '1', LIFEATLAS_RUNTIME_MODE: 'personal', LIFEATLAS_MAINTENANCE: '',
    NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' }, stdio: 'ignore',
});
const route = base + '/api/atlas';
async function send(data: Entry, scenario: string) {
  try {
    return await fetch(route, { method: 'PUT', headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' }, body: JSON.stringify(data) });
  } catch (cause) {
    throw new Error(`Planner fixture lost the connection during ${scenario}`, { cause });
  }
}
const measurements: Record<string, unknown> = {
  entries: entries.length + 1, journals: 1200, relations: 1200, tasks: planner.tasks.length, sessions: planner.sessions.length,
  habits: planner.habits.length, completions: planner.habits.reduce((sum, item) => sum + item.completions.length, 0),
  deposits: planner.deposits.length, reflections: planner.reflections.length, activityEventsSimulated: 5000,
  activityRetained: planner.activity.length, settingsCharacters: body.length, settingsBytes: Buffer.byteLength(body),
};
try {
  for (let retry = 0; ; retry++) {
    if (await fetch(route).then(result => result.ok).catch(() => false)) break;
    assert.ok(retry < 80 && server.exitCode == null);
    await setTimeout(250);
  }
  const first = await send(row, 'initial write');
  measurements.initialWriteStatus = first.status;
  if (legacy) {
    assert.equal(first.status, 413);
  } else {
    assert.equal(first.status, 200);
    let current = await first.json() as Entry;
    assert.deepEqual(current.data.planner, row.data.planner);
    const { value: exportBytes, ...reads } = await sample(7, async () => {
      const response = await fetch(route, { headers: { Connection: 'close' } });
      assert.ok(response.ok);
      return (await response.arrayBuffer()).byteLength;
    });
    measurements.apiRead = { ...reads, responseBytes: exportBytes };
    const { value: ignored, ...writes } = await sample(7, async () => {
      const response = await send(current, 'repeated versioned write');
      assert.ok(response.ok);
      current = await response.json() as Entry;
      return response.status;
    });
    assert.equal(ignored, 200);
    measurements.apiWrite = writes;
    const collision = await Promise.all([send(current, 'concurrent write'), send(current, 'concurrent write')]);
    assert.deepEqual(collision.map(response => response.status).sort(), [200, 409]);
    await Promise.all(collision.map(response => response.arrayBuffer()));
    const retry = await send(current, 'stale retry');
    assert.equal(retry.status, 409);
    await retry.arrayBuffer();
    const oversized = await send({ ...row, data: { ...row.data, notes: 'x'.repeat(plannerJsonCharacters) } }, 'over-limit planner write');
    assert.equal(oversized.status, 413);
    const ordinary = { ...entries[0], data: { ...entries[0].data, notes: 'x'.repeat(standardJsonCharacters + 1) } };
    assert.equal((await send(ordinary, 'over-limit regular entry write')).status, 413);
    const exported = await (await fetch(route + '?export=1', { headers: { Connection: 'close' } })).json() as { entries: Entry[] };
    assert.deepEqual(exported.entries.find(entry => entry.id === 'settings')?.data.planner, row.data.planner);
    const { value: found, ...search } = await sample(31, () => entries.filter(entry => matchesEntry(entry, 'synthetic')));
    assert.equal(found.length, 1200);
    measurements.search = search;
    measurements.localFileBytes = (await readFile(join(directory, 'atlas.json'))).byteLength;
  }
} catch (cause) {
  throw new Error('Planner production API fixture failed', { cause });
} finally { server.kill(); }

if (!legacy) {
  const db = new PGlite();
  const owner = '11111111-1111-4111-8111-111111111111';
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${owner}');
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
    `);
    for (const migration of (await readdir('supabase/migrations')).filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(await readFile(join('supabase/migrations', migration), 'utf8'));
    }
    await db.exec('set role service_role');
    await db.query('select public.lifeatlas_admit($1)', [owner]);
    const importSql = 'select entry_count from public.lifeatlas_import_snapshot($1,$2,$3,true)';
    const snapshot = JSON.stringify({ schema_version: 1, entries: [...entries, { ...row, updatedAt: clock }] });
    const imported = await sample(1, () => db.query<{ entry_count: number }>(importSql, [owner, 'a'.repeat(64), snapshot]));
    assert.equal(imported.value.rows[0].entry_count, entries.length + 1);
    const repeated = await sample(1, () => db.query<{ entry_count: number }>(importSql, [owner, 'a'.repeat(64), snapshot]));
    assert.equal(repeated.value.rows[0].entry_count, imported.value.rows[0].entry_count);
    await db.exec(`set role authenticated; set request.jwt.claim.sub to '${owner}';`);
    const { value: lookup, ...queries } = await sample(15, () => db.query<{ bytes: number; updated_at: string }>(`
      select octet_length(payload::text) as bytes, updated_at::text from public.lifeatlas_entries where id = 'settings'
    `));
    assert.ok(lookup.rows[0].bytes >= Buffer.byteLength(JSON.stringify(row.data)));
    const { value: results, ...databaseSearch } = await sample(15, () => db.query('select id from public.lifeatlas_entries where payload->>\'title\' ilike $1', ['%Synthetic note%']));
    assert.equal(results.rows.length, 1200);
    let timestamp = lookup.rows[0].updated_at;
    const { value: last, ...databaseWrites } = await sample(7, async () => {
      const result = await db.query<{ updated_at: string }>(
        "select updated_at::text from public.lifeatlas_save_entry('settings','settings',$1::jsonb,'{}',$2::timestamptz)",
        [JSON.stringify({ ...row.data, planner: { ...row.data.planner, horizon: 60 } }), timestamp],
      );
      timestamp = result.rows[0].updated_at;
      return timestamp;
    });
    assert.ok(last);
    await db.exec('reset role');
    const size = await db.query<{ bytes: number }>("select pg_database_size(current_database())::integer as bytes");
    measurements.postgres = {
      importMs: imported.medianMs, repeatedImportMs: repeated.medianMs, lookup: queries, search: databaseSearch, write: databaseWrites,
      databaseBytes: size.rows[0].bytes, settingsBytes: lookup.rows[0].bytes, processRssBytes: process.memoryUsage().rss,
    };
  } finally { await db.close(); }
}
console.log(JSON.stringify(measurements));
