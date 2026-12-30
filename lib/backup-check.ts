import { entrySchema, mediaIds, type Entry } from './model.ts';
import { z } from './schema-zod.ts';

const envelope = z.object({
  schema_version: z.unknown().optional(),
  exported_at: z.iso.datetime({ offset: true }).optional(),
  entries: z.array(z.unknown()),
});

export const backupByteLimit = 12 * 1024 * 1024;
const entryLimit = 10_000;

export type BackupIssue = 'invalidBackup' | 'backupVersion' | 'backupDuplicate' | 'backupLinks' | 'backupOverlap' | 'backupCount' | 'backupSize';
export type BackupReport = { error: BackupIssue } | {
  count: number; media: number; tasks: number; exportedAt?: string;
};

// Raw local atlas files predate the versioned JSON export.
export function checkBackup(input: unknown, maxEntries = Infinity): { error: BackupIssue } | {
  entries: Map<string, Entry>; exportedAt?: string;
} {
  const parsed = envelope.safeParse(input);
  if (!parsed.success) return { error: 'invalidBackup' };
  const { entries: records, schema_version: version, exported_at: exportedAt } = parsed.data;
  if (version !== undefined && version !== 1) return { error: 'backupVersion' };
  if (records.length > maxEntries) return { error: 'backupCount' };

  const entries = new Map<string, Entry>();
  const chapters: Entry[] = [];
  for (const record of records) {
    const result = entrySchema.safeParse(record);
    if (!result.success) return { error: 'invalidBackup' };
    const entry = result.data;
    if (entries.has(entry.id)) return { error: 'backupDuplicate' };
    entries.set(entry.id, entry);
    if (entry.kind === 'chapter') chapters.push(entry);
  }
  for (const entry of entries.values()) {
    if (entry.related.some(id => !entries.has(id)) ||
      (entry.kind === 'timeline' && entries.get(entry.data.chapter_id!)?.kind !== 'chapter')) {
      return { error: 'backupLinks' };
    }
  }
  chapters.sort((a, b) => a.data.start_date!.localeCompare(b.data.start_date!));
  if (chapters.some((chapter, index) => index > 0 &&
    chapter.data.start_date! < chapters[index - 1].data.end_date_exclusive!)) return { error: 'backupOverlap' };
  return { entries, exportedAt };
}

export function inspectBackup(input: unknown): BackupReport {
  const result = checkBackup(input, entryLimit);
  if ('error' in result) return result;
  const { entries, exportedAt } = result;
  const media = new Set<string>();
  for (const entry of entries.values()) {
    for (const id of mediaIds(entry.data)) media.add(id);
  }
  return { count: entries.size, media: media.size, tasks: entries.get('settings')?.data.planner?.tasks.length ?? 0, exportedAt };
}
