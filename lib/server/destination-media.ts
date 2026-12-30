import 'server-only';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { destinationMediaSchema, type DestinationMedia } from '../destination-media';
import { localDir } from './local';

export const destinationMediaDir = join(localDir, 'destination-catalog');
const planningMediaDir = join(localDir, 'planning-catalog');
const manifests = new Map<string, { modified: number; size: number; media: DestinationMedia }>();

async function readCatalog(directory: string) {
  try {
    const path = join(directory, 'manifest.json');
    const info = await stat(path);
    const cached = manifests.get(directory);
    if (cached?.modified === info.mtimeMs && cached.size === info.size) return cached.media;
    const media = destinationMediaSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    manifests.set(directory, { modified: info.mtimeMs, size: info.size, media });
    return media;
  } catch {
    manifests.delete(directory);
    return {};
  }
}

export async function getDestinationMedia() {
  const [destinations, planning] = await Promise.all([readCatalog(destinationMediaDir), readCatalog(planningMediaDir)]);
  return { ...planning, ...destinations };
}

export async function readCatalogImage(file: string) {
  return readFile(join(destinationMediaDir, file)).catch(() => readFile(join(planningMediaDir, file)).catch(() => null));
}
