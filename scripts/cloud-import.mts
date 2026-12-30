import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import sharp from 'sharp';
import { z } from 'zod';
import { demoSeed } from '../lib/demo-seed.ts';
import { entrySchema, mediaIds } from '../lib/model.ts';
import { normalizeSeed } from '../lib/seed.ts';
import { cliCloud, CloudCommandError, readLocalEnv, reportCloudError } from './cloud-client.mts';

const flags = process.argv.slice(2);
const mediaBucket = 'lifeatlas-media';
const maxBytes = 8 * 1024 * 1024;
const sha256 = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
const snapshotSchema = z.object({
  entries: z.array(entrySchema).max(10000),
  seed_metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});
type Snapshot = { schema_version: 1; entries: z.infer<typeof snapshotSchema>['entries']; seed_metadata: Record<string, unknown> | null };
type FilePlan = { name: string; checksum: string; read: () => Promise<Buffer> };

async function prepare(): Promise<{ snapshot: Snapshot; files: FilePlan[]; synthetic: boolean }> {
  const synthetic = flags.includes('--demo');
  const preserveCatalog = flags.includes('--preserve-catalog-bytes');
  const dirIndex = flags.indexOf('--source');
  const directory = dirIndex < 0 ? undefined : flags[dirIndex + 1];
  if (synthetic === Boolean(directory)) throw new CloudCommandError('Choose either --demo or --source <directory containing atlas.json and media/>.');
  if (synthetic && preserveCatalog) throw new CloudCommandError('Use catalog preservation with a prepared source bundle.');
  const writesOrReadsCloud = flags.includes('--apply') || flags.includes('--verify');
  if (!synthetic && writesOrReadsCloud && !flags.includes('--authorized-private-upload')) {
    throw new CloudCommandError('Private snapshot cloud access requires explicit owner authorization and --authorized-private-upload. No connection was made.');
  }

  let source: unknown;
  const generated = new Map<string, Buffer>();
  if (synthetic) {
    const time = '2026-01-01T00:00:00.000Z';
    const entries = normalizeSeed(demoSeed).map(entry => ({ ...entry, updatedAt: time }));
    const imageId = 'ce813bd4-f384-4e93-873e-2802afa45404';
    const visual = entries.find(entry => entry.kind === 'experiences');
    const goal = entries.find(entry => entry.kind === 'goals');
    if (!visual || !goal) throw new CloudCommandError('Invalid synthetic fixture.');
    visual.related = [goal.id];
    visual.data.cover_image = { id: imageId, alt: 'Synthetic staging image' };
    for (const [name, size] of [[`${imageId}.webp`, 128], [`${imageId}-thumb.webp`, 64]] as const) {
      generated.set(name, await sharp({ create: { width: size, height: size, channels: 3, background: '#49685a' } }).webp().toBuffer());
    }
    source = { entries, seed_metadata: { schema_version: 1, source_note: 'Synthetic staging import' } };
  } else {
    source = JSON.parse(await readFile(join(directory!, 'atlas.json'), 'utf8'));
  }
  const parsed = snapshotSchema.safeParse(source);
  if (!parsed.success) throw new CloudCommandError('Snapshot entries or metadata do not match the LifeAtlas schema.');
  const snapshot: Snapshot = { schema_version: 1, entries: parsed.data.entries, seed_metadata: parsed.data.seed_metadata ?? null };
  const entriesById = new Map(snapshot.entries.map(entry => [entry.id, entry]));
  if (entriesById.size !== snapshot.entries.length || snapshot.entries.some(({ data, related, updatedAt }) =>
    [...related, ...data.catalog?.suggested ?? []].some(id => !entriesById.has(id)) ||
    (data.chapter_id && entriesById.get(data.chapter_id)?.kind !== 'chapter') ||
    (updatedAt && !z.iso.datetime({ offset: true }).safeParse(updatedAt).success))) {
    throw new CloudCommandError('Snapshot contains duplicate IDs, incomplete relations or invalid edit timestamps.');
  }
  const media = [...new Set(snapshot.entries.flatMap(entry => mediaIds(entry.data)))].sort();
  const catalogIds = new Set(snapshot.entries.flatMap(entry => entry.data.catalog?.images.map(image => image.id) ?? []));
  const uploadIds = new Set(snapshot.entries.flatMap(entry => [entry.data.cover_image, ...entry.data.gallery ?? []].flatMap(image => image?.id ?? [])));
  const files: FilePlan[] = [];
  for (const id of media) {
    for (const [name, limit] of [[`${id}.webp`, 1600], [`${id}-thumb.webp`, 520]] as const) {
      const read = async () => {
        if (synthetic) return generated.get(name)!;
        const path = join(directory!, 'media', name);
        const info = await stat(path).catch(() => null);
        if (!info?.isFile() || info.size === 0 || info.size > maxBytes) throw new CloudCommandError('A referenced media file is missing or too large.');
        return readFile(path);
      };
      const bytes = await read();
      const header = await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata();
      const preserve = preserveCatalog && catalogIds.has(id) && !uploadIds.has(id);
      if (header.format !== 'webp' || !header.width || !header.height || header.width * header.height > 40_000_000 ||
          (!preserve && (header.width > limit || header.height > limit)) || (header.pages ?? 1) !== 1) {
        throw new CloudCommandError('A referenced media file lacks a valid optimized WebP rendition.');
      }
      files.push({ name, checksum: sha256(bytes), read });
    }
  }
  return { snapshot, files, synthetic };
}

async function main() {
  const { snapshot, files, synthetic } = await prepare();
  const digest = sha256(JSON.stringify([snapshot, files.map(({ name, checksum }) => [name, checksum])]));
  console.log(`Snapshot validated: ${snapshot.entries.length} entries, ${files.length} WebP renditions.`);
  if (!flags.includes('--apply') && !flags.includes('--verify')) {
    console.log(`Offline dry run. Snapshot SHA-256: ${digest}.`);
    return;
  }
  const { client, ownerId, privateOwnerId } = cliCloud(!synthetic);
  const userVariable = synthetic ? 'LIFEATLAS_OWNER_ID' : 'LIFEATLAS_PRIVATE_OWNER_ID';
  const owner = z.uuid().safeParse(synthetic ? ownerId : privateOwnerId);
  if (!owner.success) throw new CloudCommandError(`Set the intended account UUID in ${userVariable}.`);
  if (ownerId && privateOwnerId && ownerId.toLowerCase() === privateOwnerId.toLowerCase()) {
    throw new CloudCommandError('The private owner must be different from the synthetic owner.');
  }
  const account = owner.data.toLowerCase();
  const member = await client.from('lifeatlas_members').select('owner_id').eq('owner_id', account).is('revoked_at', null).maybeSingle();
  if (member.error || !member.data) throw new CloudCommandError('The intended account must be admitted to the selected LifeAtlas project first.');
  const receipts = client.from('lifeatlas_import_receipts');
  const previous = await receipts.select('entry_count,image_count').eq('owner_id', account).eq('digest', digest).maybeSingle();
  if (previous.error) throw new CloudCommandError('The snapshot import migration is unavailable.');
  const opposite = await receipts.select('digest').eq('owner_id', account).eq('synthetic', !synthetic).limit(1);
  if (opposite.error || opposite.data.length) throw new CloudCommandError('This account cannot mix synthetic and private snapshots.');
  if (!synthetic) {
    const stagingData = await receipts.select('digest').eq('synthetic', true).limit(1);
    if (stagingData.error || stagingData.data.length) throw new CloudCommandError('The private project must be free of synthetic imports.');
    const identity = await client.auth.admin.getUserById(account);
    const email = identity.data.user?.email?.toLowerCase();
    const test = readLocalEnv('.lifeatlas/staging.test.env');
    if (identity.error || identity.data.user?.id !== account || !identity.data.user.email_confirmed_at || !email ||
      /\.(example|test|invalid)$/.test(email) || [test.LIFEATLAS_TEST_EMAIL_A, test.LIFEATLAS_TEST_EMAIL_B]
        .some(value => value?.trim().toLowerCase() === email)) {
      throw new CloudCommandError('The private owner must be a separate confirmed account, not a synthetic test account.');
    }
    if (snapshot.entries.some(entry => entry.data.catalog?.images.length)) {
      const support = await client.rpc('lifeatlas_catalog_import_ready');
      if (support.error || support.data !== true) throw new CloudCommandError('Apply the catalog media migration before importing this bundle.');
    }
  }
  let receipt = previous.data;
  const bucket = client.storage.from(mediaBucket);
  const pathFor = (name: string) => `${account}/${name}`;

  if (flags.includes('--apply') && !receipt) {
    if (!synthetic) {
      const existing = await client.from('lifeatlas_entries').select('id').eq('owner_id', account).limit(1);
      if (existing.error || existing.data.length) throw new CloudCommandError('The first private import requires an empty owner account.');
    }
    const removed = await client.from('lifeatlas_media_removals').select('media_id').eq('owner_id', account);
    if (removed.error) throw new CloudCommandError('Could not check media deletion records before import.');
    const removedIds = new Set(removed.data.map(item => item.media_id));
    if (files.some(file => removedIds.has(file.name.slice(0, 36)))) throw new CloudCommandError('A photo in the snapshot was previously deleted in staging.');
    for (const file of files) {
      const bytes = await file.read();
      if (sha256(bytes) !== file.checksum) throw new CloudCommandError('A local media file changed during the import. Restore a stable snapshot and retry.');
      const upload = await bucket.upload(pathFor(file.name), bytes, { contentType: 'image/webp', upsert: false });
      if (upload.error) {
        const existing = await bucket.download(pathFor(file.name));
        if (existing.error || !existing.data || sha256(Buffer.from(await existing.data.arrayBuffer())) !== file.checksum) {
          throw new CloudCommandError('A media upload could not be verified. Existing files were left intact. Retry the same snapshot after restoring connectivity.');
        }
      }
    }
    const result = await client.rpc('lifeatlas_import_snapshot', {
      account_id: account, snapshot_digest: digest, snapshot, synthetic_data: synthetic,
    });
    if (result.error) throw new CloudCommandError(result.error.code === 'LA409'
      ? 'Snapshot conflicts with existing records or deletions. Existing cloud records were left intact.'
      : 'The database import could not be confirmed. Retry the same snapshot to resume safely.');
    receipt = result.data;
  }

  if (!receipt || receipt.entry_count !== snapshot.entries.length || receipt.image_count * 2 !== files.length) {
    throw new CloudCommandError('No matching completed snapshot receipt was found.');
  }

  const pending = new Map(snapshot.entries.map(entry => [entry.id, entry]));
  for (let offset = 0; pending.size; offset += 250) {
    const result = await client.from('lifeatlas_entries')
      .select('id,kind,payload,updated_at,lifeatlas_links!lifeatlas_links_source(target_id)')
      .eq('owner_id', account).is('deleted_at', null).order('id').range(offset, offset + 249);
    if (result.error) throw new CloudCommandError('Could not read back the committed snapshot. Retry with --verify.');
    for (const row of result.data) {
      const expected = pending.get(row.id);
      if (!expected) continue;
      if (row.kind !== expected.kind || !isDeepStrictEqual(row.payload, expected.data) ||
          !isDeepStrictEqual(row.lifeatlas_links.map(link => link.target_id).sort(), [...expected.related].sort()) ||
          (expected.updatedAt && Date.parse(row.updated_at) !== Date.parse(expected.updatedAt))) {
        throw new CloudCommandError('A committed entry differs from the snapshot. Later cloud edits were left intact.');
      }
      pending.delete(row.id);
    }
    if (result.data.length < 250) break;
  }
  if (pending.size) throw new CloudCommandError('Readback is missing one or more snapshot entries.');
  if (snapshot.seed_metadata) {
    const result = await client.from('lifeatlas_seed_metadata').select('payload').eq('owner_id', account).maybeSingle();
    if (result.error || !isDeepStrictEqual(result.data?.payload, snapshot.seed_metadata)) {
      throw new CloudCommandError('Readback does not match the snapshot metadata.');
    }
  }
  for (const file of files) {
    const result = await bucket.download(pathFor(file.name));
    if (result.error || !result.data || sha256(Buffer.from(await result.data.arrayBuffer())) !== file.checksum) {
      throw new CloudCommandError('Media readback did not match the snapshot checksum. Retry with --verify.');
    }
  }
  console.log(`Cloud readback verified: ${snapshot.entries.length} entries and ${files.length} media files. Local data was retained.`);
}

void main().catch(reportCloudError);
