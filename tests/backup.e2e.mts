import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { demoSeed } from '../lib/demo-seed.ts';
import { entrySchema, kinds, type Entry } from '../lib/model.ts';
import { normalizeSeed } from '../lib/seed.ts';
import { emptyPlanner } from '../lib/planner-schema.ts';
import { catalogVersion } from '../lib/catalog-update.ts';

const run = (script: string, ...args: string[]) => execFileSync('pwsh',
  ['-NoProfile', '-NonInteractive', '-File', resolve('scripts', script), ...args],
  { encoding: 'utf8', stdio: 'pipe', timeout: 30000, windowsHide: true });
const qa = resolve('.lifeatlas', 'qa');
const photo = { id: randomUUID(), alt: 'Demo' };
const journal = { id: 'qa-note', kind: 'journal', related: ['demo-goal'],
  data: { title: 'Catatan 旅行', status: 'planned', cover_image: photo } };
const files = ['atlas.json', 'media/' + photo.id + '.webp', 'media/' + photo.id + '-thumb.webp'];
const oldDate = '2020-01-01T00:00:00.000Z';

function fixture() {
  const root = join(qa, randomUUID());
  mkdirSync(join(root, 'media'), { recursive: true });
  const entries = [...normalizeSeed(demoSeed), journal,
    { id: 'qa-letter', kind: 'letters', data: { title: 'Letter', target_date: '2099-12-31', status: 'planned' } },
    { id: 'qa-vision', kind: 'vision', data: { title: 'Vision', status: 'planned' } },
    { id: 'settings', kind: 'settings', data: {
      title: 'Preferences', language: 'zh', theme: 'dark', status: 'planned',
      travel_routes: [{ id: randomUUID(), name: 'Demo', stops: ['demo-iceland', 'demo-bandung'] }],
      planner: { ...emptyPlanner, tasks: [{ id: randomUUID(), title: 'Demo', notes: '', kind: 'task', priority: 'medium',
        due: null, completedOn: null, entryId: 'demo-goal', parentId: null }] },
    } },
  ].map(entry => entrySchema.parse({ ...entry, updatedAt: oldDate }));
  assert.deepEqual(new Set(entries.map(entry => entry.kind)), new Set(kinds));
  writeFileSync(join(root, files[0]), JSON.stringify({ entries, catalog_version: catalogVersion,
    seed_metadata: null, schema_version: 1, exported_at: oldDate }));
  writeFileSync(join(root, files[1]), readFileSync('public/bromo.webp'));
  writeFileSync(join(root, files[2]), readFileSync('public/bromo-small.webp'));
  for (const [folder, key] of [['destination-catalog', 'demo-bandung'], ['planning-catalog', 'demo-goal']]) {
    const dir = join(root, folder);
    mkdirSync(dir);
    const name = randomUUID().replaceAll('-', '').slice(0, 24);
    const copy = { id: 'Contoh', en: 'Demo', zh: '示例' };
    const source = 'https://example.org/';
    const image = { file: name + '.webp', alt: copy, description: copy, source, credit: 'Demo', license: 'Demo', license_url: source };
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ [key]: { title: key, images: [image] } }));
    writeFileSync(join(dir, name + '.webp'), readFileSync('public/bromo.webp'));
    writeFileSync(join(dir, name + '-thumb.webp'), readFileSync('public/bromo-small.webp'));
  }
  const archive = join(root, 'lifeatlas-backup.zip');
  const backup = () => run('backup-local.ps1', '-DataDirectory', root, '-Destination', archive);
  const restore = (target: string, ...args: string[]) => run('restore-local.ps1',
    '-Archive', archive, '-DestinationDirectory', target, ...args);
  return { root, archive, entries, backup, restore };
}

test('full ZIP dry run and restore preserve every kind, media, planner and re-export time', async t => {
  const { root, archive, entries, backup, restore } = fixture();
  const id = randomUUID();
  const target = join(qa, id);
  backup();
  assert.equal(readFileSync(archive + '.sha256', 'utf8').trim(),
    createHash('sha256').update(readFileSync(archive)).digest('hex'));
  const report = JSON.parse(restore(target, '-DryRun'));
  assert.equal(report.checksummed, true);
  assert.equal(report.planner, true);
  assert.equal(report.entries, entries.length);
  assert.equal(report.webp, 10);
  assert.equal(existsSync(target), false);
  restore(target);
  assert.throws(() => restore(target), /sudah ada/);
  assert.throws(backup, /sudah ada/);
  for (const file of files) assert.ok(readFileSync(join(root, file)).equals(readFileSync(join(target, file))));

  const reserve = createServer();
  await new Promise<void>(done => reserve.listen(0, '127.0.0.1', done));
  const address = reserve.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise<void>(done => reserve.close(() => done()));
  const base = 'http://127.0.0.1:' + address.port;
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start',
    '--hostname', '127.0.0.1', '--port', String(address.port)], {
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', LIFEATLAS_TEST_DATA_ID: id, LIFEATLAS_DEMO: '1',
      LIFEATLAS_RUNTIME_MODE: 'personal', NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' },
    stdio: 'ignore', windowsHide: true,
  });
  t.after(() => { child.kill(); });
  for (let attempt = 0; ; attempt++) {
    if (await fetch(base + '/api/health').then(r => r.ok).catch(() => false)) break;
    assert.ok(attempt < 60 && child.exitCode == null);
    await setTimeout(250);
  }
  const url = base + '/api/atlas';
  const restored = await (await fetch(url)).json();
  assert.equal(restored.demo, true);
  assert.deepEqual(Object.keys(restored.destinationMedia).sort(), ['demo-bandung', 'demo-goal']);
  assert.deepEqual(restored.entries, entries);
  for (const index of [1, 2]) {
    const response = await fetch(base + '/api/media/' + photo.id + (index === 2 ? '?thumb=1' : ''));
    assert.equal(response.status, 200);
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(readFileSync(join(root, files[index]))));
  }
  // Exercise the write path for all 17 kinds after recovery.
  for (const entry of entries) {
    const response = await fetch(url, { method: 'PUT', headers: { Origin: base, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...entry, data: { ...entry.data, title: entry.data.title + ' OK' } }) });
    assert.equal(response.status, 200, entry.kind);
    const saved = await response.json() as Entry;
    assert.notEqual(saved.updatedAt, entry.updatedAt);
    assert.deepEqual(saved.data, { ...entry.data, title: entry.data.title + ' OK' });
    Object.assign(entry, saved);
  }
  const before = Date.now();
  const exported = await (await fetch(url + '?export=1')).json();
  assert.ok(Date.parse(exported.exported_at) >= before);
  assert.deepEqual(exported.entries, entries);
});

test('a broken checksum stops restore and leaves the destination untouched', () => {
  const { root, archive, backup, restore } = fixture();
  backup();
  writeFileSync(archive + '.sha256', '0'.repeat(64));
  const target = join(root, 'rejected');
  assert.throws(() => restore(target), /Checksum/);
  assert.equal(existsSync(target), false);
});

test('incomplete and unreadable media cannot produce a successful backup', () => {
  const { root, archive, backup } = fixture();
  writeFileSync(join(root, files[2]), 'not an image');
  assert.throws(backup, /Pemeriksaan isi cadangan gagal/);
  writeFileSync(join(root, files[0]), JSON.stringify({ entries: [
    { ...journal, related: [], data: { ...journal.data, cover_image: { ...photo, id: randomUUID() } } },
  ] }));
  assert.throws(backup, /referenced media rendition is missing/);
  assert.equal(existsSync(archive), false);
  assert.equal(existsSync(archive + '.sha256'), false);
  assert.deepEqual(readdirSync(root).sort(), ['atlas.json', 'destination-catalog', 'media', 'planning-catalog']);
});
