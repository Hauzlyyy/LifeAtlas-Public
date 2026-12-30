import 'server-only';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { entrySchema, mediaIds, type Entry } from '../model';
import { RequestError, type Context } from './config';
import { localDir, withLocal } from './local';
import { mediaFiles } from './media';

type DbRow = { id: string; kind: string; payload: unknown; updated_at: string; lifeatlas_links?: { target_id: string }[] };

function rowEntry(row: DbRow): Entry {
  return entrySchema.parse({ id: row.id, kind: row.kind, data: row.payload, updatedAt: row.updated_at,
    related: row.lifeatlas_links?.map(edge => edge.target_id) ?? [] });
}

export async function getEntries(ctx: Context): Promise<Entry[]> {
  if (ctx.mode === 'local') return withLocal(state => state.entries);
  const entries: Entry[] = [];
  const limit = 250;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await ctx.client.from('lifeatlas_entries')
      .select('id,kind,payload,updated_at,lifeatlas_links!lifeatlas_links_source(target_id)')
      .eq('owner_id', ctx.owner).is('deleted_at', null).order('created_at').order('id').range(offset, offset + limit - 1);
    if (error) throw new RequestError(503, 'storage');
    entries.push(...data.map(rowEntry));
    if (data.length < limit) return entries;
  }
}

function storeError(code: string | undefined) {
  if (code === 'LA409') throw new RequestError(409, 'conflict');
  if (code === 'LA400' || code === '23503') throw new RequestError(400, 'relationships');
  if (code === 'LA404') throw new RequestError(404, 'missing');
  if (code === 'LA422') throw new RequestError(422, 'image');
  if (code === '42501') throw new RequestError(403, 'inviteRequired');
  throw new RequestError(503, 'storage');
}

export async function saveEntry(ctx: Context, entry: Entry) {
  if (ctx.mode === 'cloud') {
    const { data, error } = await ctx.client.rpc('lifeatlas_save_entry', {
      entry_id: entry.id, entry_kind: entry.kind, body: entry.data,
      targets: entry.related, expected: entry.updatedAt ?? null,
    });
    if (error) storeError(error.code);
    return { ...rowEntry(data), related: entry.related };
  }
  return withLocal(async state => {
    const index = state.entries.findIndex(item => item.id === entry.id);
    const previous = state.entries[index];
    if (previous?.updatedAt !== entry.updatedAt || (previous && previous.kind !== entry.kind)) throw new RequestError(409, 'conflict');
    const oldMedia = previous ? mediaIds(previous.data) : [];
    const newMedia = mediaIds(entry.data).filter(id => !oldMedia.includes(id));
    try { await Promise.all(newMedia.flatMap(mediaFiles).map(name => access(join(localDir, 'media', name)))); }
    catch { throw new RequestError(422, 'image'); }
    const exists = (id: string, kind?: string) => state.entries.some(item => item.id === id && (!kind || item.kind === kind));
    if (entry.related.some(id => !exists(id)) || (entry.kind === 'timeline' && !exists(entry.data.chapter_id!, 'chapter'))) {
      throw new RequestError(400, 'relationships');
    }
    if (entry.kind === 'chapter' && state.entries.some(item => item.kind === 'chapter' && item.id !== entry.id &&
      item.data.start_date! < entry.data.end_date_exclusive! && entry.data.start_date! < item.data.end_date_exclusive!)) {
      throw new RequestError(400, 'relationships');
    }
    const updated = { ...entry, updatedAt: new Date(Math.max(Date.now(), Date.parse(previous?.updatedAt ?? '1970-01-01') + 1)).toISOString() };
    if (index === -1) state.entries.push(updated);
    else state.entries[index] = updated;
    return updated;
  }, true);
}

export async function deleteEntry(ctx: Context, id: string, expected: string) {
  if (ctx.mode === 'cloud') {
    const { error } = await ctx.client.rpc('lifeatlas_delete_entry', { entry_id: id, expected });
    if (error) storeError(error.code);
    return;
  }
  await withLocal(state => {
    const entry = state.entries.find(item => item.id === id);
    if (!entry) throw new RequestError(404, 'missing');
    if (entry.updatedAt !== expected) throw new RequestError(409, 'conflict');
    if (entry.kind === 'chapter' && state.entries.some(item => item.kind === 'timeline' && item.data.chapter_id === id)) {
      throw new RequestError(400, 'relationships');
    }
    state.entries = state.entries.filter(item => item.id !== id).map(item =>
      item.related.includes(id) ? { ...item, related: item.related.filter(target => target !== id),
        updatedAt: new Date(Math.max(Date.now(), Date.parse(item.updatedAt ?? '1970-01-01') + 1)).toISOString() } : item);
  }, true);
}
