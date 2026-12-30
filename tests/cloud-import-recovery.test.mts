import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import sharp from 'sharp';
import type { Entry } from '../lib/model.ts';
import { plannerJsonCharacters } from '../lib/planner-limits.ts';
import { emptyPlanner } from '../lib/planner-schema.ts';

const run = promisify(execFile);
const importer = resolve('scripts/cloud-import.mts');

test('synthetic import resumes after one rendition is saved and reuses objects and the receipt', async () => {
  const owner = '11111111-1111-4111-8111-111111111111';
  const objects = new Map<string, Buffer>();
  let commits = 0;
  let uploads = 0;
  let failOnce = true;
  let completed: { digest: string; entries: Entry[]; seed_metadata: unknown; receipt: { entry_count: number; image_count: number } } | undefined;
  const fixture = createServer(async (request, response) => {
    const url = new URL(request.url!, 'http://127.0.0.1');
    const json = (status: number, value: unknown) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
    const contents: Buffer[] = [];
    for await (const chunk of request) contents.push(chunk);
    const body = Buffer.concat(contents);
    if (url.pathname === '/rest/v1/lifeatlas_members') return json(200, [{ owner_id: owner }]);
    if (url.pathname === '/rest/v1/lifeatlas_import_receipts') {
      const matches = completed && url.searchParams.get('digest') === 'eq.' + completed.digest;
      return json(200, matches ? [completed.receipt] : []);
    }
    if (url.pathname === '/rest/v1/lifeatlas_media_removals') return json(200, []);
    if (url.pathname === '/rest/v1/lifeatlas_entries') return json(200, completed?.entries.map(entry => ({
      id: entry.id, kind: entry.kind, payload: entry.data, updated_at: entry.updatedAt,
      lifeatlas_links: entry.related.map(id => ({ target_id: id })),
    })) ?? []);
    if (url.pathname === '/rest/v1/lifeatlas_seed_metadata') return json(200, completed ? [{ payload: completed.seed_metadata }] : []);
    if (url.pathname === '/rest/v1/rpc/lifeatlas_import_snapshot') {
      if (objects.size !== 2 || completed) return json(409, { code: 'fixture' });
      const { snapshot_digest, snapshot } = JSON.parse(body.toString()) as {
        snapshot_digest: string; snapshot: { entries: Entry[]; seed_metadata: unknown };
      };
      completed = { ...snapshot, digest: snapshot_digest, receipt: { entry_count: snapshot.entries.length, image_count: 1 } };
      commits++;
      return json(200, completed.receipt);
    }
    const prefix = '/storage/v1/object/lifeatlas-media/' + owner + '/';
    if (url.pathname.startsWith(prefix)) {
      const name = url.pathname.slice(prefix.length);
      if (request.method === 'POST') {
        uploads++;
        if (objects.has(name)) return json(409, { message: 'Already exists' });
        if (failOnce && objects.size === 1) { failOnce = false; return json(503, { message: 'Fixture interrupted' }); }
        objects.set(name, body);
        return json(200, { Key: name });
      }
      const object = objects.get(name);
      if (object) return response.writeHead(200, { 'Content-Type': 'image/webp' }).end(object);
      return json(404, { message: 'Missing object' });
    }
    return json(404, { message: 'Unexpected fixture request' });
  });
  await new Promise<void>((accept, reject) => fixture.once('error', reject).listen(0, '127.0.0.1', accept));
  const address = fixture.address();
  assert.ok(address && typeof address === 'object');
  const cwd = await mkdtemp(join(tmpdir(), 'lifeatlas-transfer-fixture-'));
  const env = {
    ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${address.port}`, LIFEATLAS_STAGING_PROJECT_REF: 'local',
    LIFEATLAS_APP_URL: 'http://127.0.0.1:3000', SUPABASE_SECRET_KEY: 'sb_secret_fixture', LIFEATLAS_OWNER_ID: owner,
  };
  const apply = () => run(process.execPath, [importer, '--demo', '--apply'], { cwd, env, timeout: 15_000 });
  try {
    await assert.rejects(apply(), /A media upload could not be verified/);
    assert.equal(objects.size, 1);
    assert.equal(commits, 0);
    const original = [...objects.values()][0];
    assert.match((await apply()).stdout, /Cloud readback verified/);
    assert.equal(commits, 1);
    assert.equal(objects.size, 2);
    assert.equal(uploads, 4);
    assert.deepEqual([...objects.values()][0], original);
    assert.match((await apply()).stdout, /Cloud readback verified/);
    assert.equal(commits, 1);
    assert.equal(uploads, 4);
  } finally {
    fixture.closeAllConnections();
    await new Promise<void>(accept => fixture.close(() => accept()));
    await rmdir(cwd);
  }
});

test('catalog dry run accepts the original bytes with explicit preservation and keeps upload dimensions enforced', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'lifeatlas-original-renditions-'));
  const media = join(cwd, 'media');
  await mkdir(media);
  const id = '20325487-35a9-48a1-9ea8-434f49572a2b';
  const fixture = (width: number) => sharp({ create: { width, height: 20, channels: 3, background: '#49685a' } }).webp().toBuffer();
  await writeFile(join(media, id + '.webp'), await fixture(1601));
  await writeFile(join(media, id + '-thumb.webp'), await fixture(32));
  const text = { id: 'Uji', en: 'Fixture', zh: '测试' };
  const entry = { id: 'synthetic-goal', kind: 'goals', related: [], data: { title: 'Synthetic goal', status: 'planned',
    catalog: { images: [{ id, alt: text, description: text, credit: 'Fixture', license: 'CC0', license_url: 'https://example.test/license', source: 'https://example.test/photo' }] },
  } };
  const snapshot = () => writeFile(join(cwd, 'atlas.json'), JSON.stringify({ entries: [entry] }));
  const dryRun = (...options: string[]) => run(process.execPath, [importer, '--source', cwd, ...options], { cwd });
  try {
    await snapshot();
    await assert.rejects(dryRun(), /lacks a valid optimized WebP/);
    assert.match((await dryRun('--preserve-catalog-bytes')).stdout, /1 entries, 2 WebP renditions/);
    Object.assign(entry.data, { cover_image: { id, alt: 'Synthetic upload' } });
    await snapshot();
    await assert.rejects(dryRun('--preserve-catalog-bytes'), /lacks a valid optimized WebP/);
  } finally {
    await Promise.all([unlink(join(media, id + '.webp')), unlink(join(media, id + '-thumb.webp')), unlink(join(cwd, 'atlas.json'))]);
    await rmdir(media);
    await rmdir(cwd);
  }
});

test('offline import accepts a valid Planner settings record at the full API character limit', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'lifeatlas-planner-envelope-'));
  const path = join(cwd, 'atlas.json');
  const memories = Array.from({ length: 300 }, () => ({
    id: randomUUID(), title: 'Synthetic capsule', date: '2026-01-01', unlock: null, notes: '', entryId: null,
  }));
  const settings: Entry = {
    id: 'settings', kind: 'settings', related: [], data: {
      title: 'Synthetic settings', status: 'unconfirmed', planner: { ...emptyPlanner, memories },
    },
  };
  let remaining = plannerJsonCharacters - JSON.stringify(settings).length;
  for (const memory of memories) {
    const size = Math.min(remaining, 4000);
    memory.notes = 'x'.repeat(size);
    remaining -= size;
  }
  assert.equal(JSON.stringify(settings).length, plannerJsonCharacters);
  await writeFile(path, JSON.stringify({ entries: [settings] }));
  try {
    const result = await run(process.execPath, [importer, '--source', cwd], { cwd, timeout: 15_000 });
    assert.match(result.stdout, /1 entries, 0 WebP renditions/);
  } finally {
    await unlink(path);
    await rmdir(cwd);
  }
});
