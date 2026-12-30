import 'server-only';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizeSeed, seedWithNepal, type Seed } from '../seed';
import { catalogVersion, updateStoredCatalog } from '../catalog-update';
import { localWorkspace } from '../runtime-config';
import { demoSeed } from '../demo-seed';
import type { Entry } from '../model';

const workspace = localWorkspace(process.env);
export const localDemo = workspace.demo;
// Runtime storage is external to the application bundle.
export const localDir = join(/*turbopackIgnore: true*/ process.cwd(), ...workspace.directory);
const stateFile = join(localDir, 'atlas.json');
export type LocalState = { entries: Entry[]; seed_metadata: Pick<Seed, 'project' | 'schema_version' | 'source_note'> | null; catalog_version?: number };
let queue: Promise<unknown> = Promise.resolve();

async function writeState(state: LocalState) {
  const temporary = join(localDir, `atlas.${randomUUID()}.tmp`);
  await writeFile(temporary, JSON.stringify(state), { mode: 0o600 });
  await rename(temporary, stateFile);
}

async function readState(): Promise<LocalState> {
  let raw: string | undefined;
  try {
    raw = await readFile(stateFile, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (raw !== undefined) {
    const current: LocalState = JSON.parse(raw);
    // Older archives lack revision and link fields. Use a stable initial revision across reads.
    for (const entry of current.entries) {
      entry.related ??= [];
      entry.updatedAt ??= '1970-01-01T00:00:00.000Z';
    }
    const migrated = updateStoredCatalog(current, new Date().toISOString());
    if (migrated !== current) await writeState(migrated);
    return migrated;
  }
  await mkdir(localDir, { recursive: true, mode: 0o700 });
  let seed: Seed | undefined = workspace.demo ? demoSeed : undefined;
  if (!seed) {
    try {
      seed = JSON.parse(await readFile(join(/*turbopackIgnore: true*/ process.cwd(), 'lifeatlas.seed.json'), 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  const now = new Date().toISOString();
  const state = {
    entries: seed ? normalizeSeed(seedWithNepal(seed)).map(entry => ({ ...entry, updatedAt: now })) : [],
    seed_metadata: seed ? { schema_version: seed.schema_version, project: seed.project, source_note: seed.source_note } : null,
    catalog_version: catalogVersion,
  };
  await writeState(state);
  return state;
}

export function withLocal<T>(run: (state: LocalState) => T | Promise<T>, save = false): Promise<T> {
  const task = queue.then(async () => {
    const state = await readState();
    const result = await run(state);
    if (save) await writeState(state);
    return result;
  });
  queue = task.catch(() => {});
  return task;
}
