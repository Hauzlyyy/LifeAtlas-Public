import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import sharp from 'sharp';
import { z } from 'zod';
import { destinationMediaSchema } from '../lib/destination-media.ts';
import { entrySchema, mediaIds } from '../lib/model.ts';
import { CloudCommandError, reportCloudError } from './cloud-client.mts';

const backups = resolve('.lifeatlas', 'backups');
const [name, ...options] = process.argv.slice(2);
const bundleName = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const preserveCatalog = options.includes('--preserve-catalog-bytes');
const sourceOption = options.indexOf('--source-backup');
const sourceName = sourceOption < 0 ? undefined : options[sourceOption + 1];
const local = sourceName && bundleName.test(sourceName) ? join(backups, sourceName) : resolve('.lifeatlas');
const catalogFolders = ['destination-catalog', 'planning-catalog'].map(folder => join(local, folder));
const sourceSchema = z.object({
  entries: z.array(entrySchema).max(10000),
  seed_metadata: z.record(z.string(), z.unknown()).nullable(),
  catalog_version: z.number().int().optional(),
});

async function readJSON(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function catalogFile(file: string) {
  for (const folder of catalogFolders) {
    try { return await readFile(join(folder, file)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  throw new CloudCommandError('A file referenced by a local catalog is missing.');
}

async function optimizedWebP(bytes: Buffer, limit: number) {
  const image = sharp(bytes, { limitInputPixels: 40_000_000 });
  const info = await image.metadata();
  if (info.format !== 'webp' || (info.pages ?? 1) !== 1 || !info.width || !info.height || info.width * info.height > 40_000_000) {
    throw new CloudCommandError('Catalog media must be still WebP images within the pixel limit.');
  }
  if (preserveCatalog) {
    if (bytes.length > 8 * 1024 * 1024) throw new CloudCommandError('An original catalog rendition exceeds the private bucket size limit.');
    return bytes;
  }
  return info.width <= limit && info.height <= limit ? bytes
    : image.resize(limit, limit, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toBuffer();
}

async function main() {
  const expectedOptions = (preserveCatalog ? 1 : 0) + (sourceOption >= 0 ? 2 : 0);
  if (!name || !bundleName.test(name) || options.length !== expectedOptions ||
      (sourceOption >= 0 && (!sourceName || !bundleName.test(sourceName)))) {
    throw new CloudCommandError('Usage: npm run cloud:prepare -- <bundle name> [--source-backup <restored folder name>] [--preserve-catalog-bytes].');
  }
  const raw = await readJSON(join(local, 'atlas.json'));
  const result = sourceSchema.safeParse(raw);
  if (!result.success || !isDeepStrictEqual(result.data.entries, (raw as { entries?: unknown }).entries)) {
    throw new CloudCommandError('The local snapshot contains unsupported fields or invalid entries. No entries were changed.');
  }
  const { entries, ...metadata } = result.data;
  const [destinations, planning] = await Promise.all(catalogFolders.map(async folder =>
    destinationMediaSchema.parse(await readJSON(join(folder, 'manifest.json'))),
  ));
  const catalog = { ...planning, ...destinations };
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  if (Object.entries(catalog).some(([id, item]) =>
    byId.get(id)?.data.title !== item.title || item.suggested?.some(suggestion => !byId.has(suggestion)),
  )) throw new CloudCommandError('Catalog entries or suggestions no longer match the local atlas.');

  const target = join(backups, name);
  await mkdir(backups, { recursive: true, mode: 0o700 });
  try { await mkdir(target, { mode: 0o700 }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new CloudCommandError('Choose a new snapshot bundle name.');
    throw error;
  }
  const media = join(target, 'media');
  await mkdir(media, { mode: 0o700 });
  const nativeIds = new Set(entries.flatMap(entry => mediaIds(entry.data)));
  for (const id of nativeIds) {
    for (const file of [`${id}.webp`, `${id}-thumb.webp`]) await copyFile(join(local, 'media', file), join(media, file));
  }
  const files = new Map<string, string>();
  const claimed = new Map<string, string>();
  for (const entry of entries) {
    const reference = catalog[entry.id];
    if (!reference) continue;
    if (entry.data.catalog) throw new CloudCommandError('A local entry already has embedded catalog media. Resolve the overlap before preparing the bundle.');
    const images = [];
    for (const { file, ...credit } of reference.images) {
      let id = files.get(file);
      if (!id) {
        const full = await catalogFile(file);
        const thumb = await catalogFile(file.replace(/\.webp$/, '-thumb.webp'));
        const hash = createHash('sha256').update('lifeatlas-catalog-v1:').update(file).update(full).update(thumb).digest('hex');
        id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
        if (nativeIds.has(id) || claimed.has(id)) throw new CloudCommandError('The planned catalog media ID overlaps an existing image.');
        const [optimized, thumbnail] = await Promise.all([optimizedWebP(full, 1600), optimizedWebP(thumb, 520)]);
        await writeFile(join(media, `${id}.webp`), optimized, { flag: 'wx', mode: 0o600 });
        await writeFile(join(media, `${id}-thumb.webp`), thumbnail, { flag: 'wx', mode: 0o600 });
        claimed.set(id, file);
        files.set(file, id);
      }
      images.push({ id, ...credit });
    }
    const { theme, suggested, coordinates } = reference;
    entry.data.catalog = { theme, suggested, coordinates, images };
  }

  await writeFile(join(target, 'atlas.json'), JSON.stringify({ ...metadata, entries }), { flag: 'wx', mode: 0o600 });
  console.log(`Offline bundle .lifeatlas/backups/${name}: ${entries.length} records, ${Object.keys(catalog).length} catalog associations, ${files.size} distinct catalog photos, ${nativeIds.size} existing private photos.`);
}

main().catch(reportCloudError);
