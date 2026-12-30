import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { normalizeSeed, seedCounts, seedWithNepal, type Seed } from '../lib/seed.ts';
import { demoSeed } from '../lib/demo-seed.ts';

const validationOnly = process.argv.includes('--validate');
const useDemo = process.argv.includes('--demo');
const updatePrivate = process.argv.includes('--update-private');
const privateSeed = new URL('../lifeatlas.seed.json', import.meta.url);
class SeedError extends Error {}
async function run() {
  if (process.argv.includes('--apply')) throw new SeedError('Use cloud:import for verified staging imports. This command only works on local seed data.');
  if (updatePrivate && useDemo) throw new SeedError('Update the private seed separately from demo seed.');
  const original: Seed = useDemo ? demoSeed : JSON.parse(await readFile(privateSeed, 'utf8'));
  const source = seedWithNepal(original);
  const entries = normalizeSeed(source);
  console.table(seedCounts(entries));
  if (updatePrivate) {
    if (source === original) { console.log('Private seed already contains Nepal.'); return; }
    const temporary = new URL(`../private-seed-${randomUUID()}.seed.json`, import.meta.url);
    await writeFile(temporary, JSON.stringify(source, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temporary, privateSeed);
    console.log('Added one catalog entry to the private seed.');
    return;
  }
  if (validationOnly) return;
  throw new SeedError('Use --validate or --update-private.');
}

run().catch(error => {
  if (error instanceof z.ZodError) console.error('Seed or configuration validation failed. Review required fields and formats.');
  else if ((error as NodeJS.ErrnoException).code === 'ENOENT') console.error('lifeatlas.seed.json was not found.');
  else console.error(error instanceof SeedError ? error.message : 'Seed import failed. Review the file and project configuration.');
  process.exitCode = 1;
});
