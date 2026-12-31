import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { destinationMediaSchema } from '../lib/destination-media.ts';
import { checkBackup } from '../lib/backup-check.ts';
import { mediaIds } from '../lib/model.ts';

const archiveFormat = z.object({
  schema_version: z.literal(1),
  created_at: z.iso.datetime({ offset: true }),
  files: z.array(z.object({ path: z.string(), bytes: z.number().int().nonnegative(), sha256: z.string().regex(/^[a-f0-9]{64}$/) })),
});
class RecoveryError extends Error {}

async function walk(root: string, directory = ''): Promise<string[]> {
  const entries = await readdir(join(root, directory), { withFileTypes: true });
  return (await Promise.all(entries.map(entry => {
    const path = directory ? directory + '/' + entry.name : entry.name;
    if (entry.isSymbolicLink()) throw new RecoveryError('Symbolic links are not supported in this recovery folder.');
    return entry.isDirectory() ? walk(root, path) : [path];
  }))).flat();
}

async function verify() {
  if (!process.argv[2]) throw new RecoveryError('Specify an extracted recovery folder.');
  const root = resolve(process.argv[2]);
  const paths = new Set(await walk(root));
  const state = checkBackup(JSON.parse(await readFile(join(root, 'atlas.json'), 'utf8')));
  if ('error' in state) {
    if (state.error === 'backupDuplicate') throw new RecoveryError('The backup contains duplicate entry IDs.');
    if (state.error === 'backupLinks') throw new RecoveryError('The backup contains incomplete relationships.');
    if (state.error === 'backupOverlap') throw new RecoveryError('The backup contains overlapping chapters.');
    throw new RecoveryError('Unsupported atlas data schema.');
  }
  const checksummed = paths.delete('backup-manifest.json');
  if (checksummed) {
    const manifest = archiveFormat.safeParse(JSON.parse(await readFile(join(root, 'backup-manifest.json'), 'utf8')));
    if (!manifest.success || manifest.data.files.length !== paths.size || new Set(manifest.data.files.map(file => file.path)).size !== paths.size) {
      throw new RecoveryError('Unsupported or incomplete backup manifest.');
    }
    for (const file of manifest.data.files) {
      if (!paths.has(file.path)) throw new RecoveryError('Manifest and archive inventory differ.');
      const content = await readFile(join(root, file.path));
      if (content.length !== file.bytes || createHash('sha256').update(content).digest('hex') !== file.sha256) {
        throw new RecoveryError('A backup checksum is invalid.');
      }
    }
  }
  const { entries } = state;
  for (const entry of entries.values()) {
    for (const id of mediaIds(entry.data)) {
      if (!paths.has(`media/${id}.webp`) || !paths.has(`media/${id}-thumb.webp`)) throw new RecoveryError('A referenced media rendition is missing.');
    }
  }
  const catalogs = ['destination-catalog', 'planning-catalog'];
  const available = (file: string) => catalogs.some(catalog => paths.has(`${catalog}/${file}`));
  for (const catalog of catalogs) {
    const manifest = `${catalog}/manifest.json`;
    if (!paths.has(manifest)) continue;
    const parsed = destinationMediaSchema.safeParse(JSON.parse(await readFile(join(root, manifest), 'utf8')));
    if (!parsed.success) throw new RecoveryError('Unsupported image catalog manifest.');
    for (const record of Object.values(parsed.data)) for (const image of record.images) {
      if (!available(image.file) || !available(image.file.replace('.webp', '-thumb.webp'))) {
        throw new RecoveryError('An image catalog rendition is missing.');
      }
    }
  }
  const images = [...paths].filter(path => path.endsWith('.webp'));
  for (let start = 0; start < images.length; start += 2) {
    await Promise.all(images.slice(start, start + 2).map(async path => {
      const image = sharp(join(root, path), { limitInputPixels: 40_000_000, failOn: 'warning' });
      const header = await image.metadata();
      if (header.format !== 'webp' || (header.pages ?? 1) !== 1) throw new RecoveryError('Unsupported WebP in backup.');
      // Metadata can survive a damaged pixel stream. Decode before reporting success.
      await image.resize(1, 1).raw().toBuffer();
    }));
  }
  console.log(JSON.stringify({ schemaVersion: 1, entries: entries.size, settings: Number(entries.has('settings')),
    planner: Boolean(entries.get('settings')?.data.planner), files: paths.size, webp: images.length, checksummed }));
}

verify().catch(error => {
  // Files can contain private names and locations. Report only our own fixed validation messages.
  console.error(error instanceof RecoveryError ? error.message : 'Backup validation could not read the expected files.');
  process.exitCode = 1;
});
