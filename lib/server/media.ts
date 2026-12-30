import 'server-only';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { mediaIds } from '../model';
import { RequestError, type Context } from './config';
import { localDir, withLocal } from './local';

export function mediaFiles(id: string) { return [`${id}.webp`, `${id}-thumb.webp`]; }

export async function deleteMedia(ctx: Context, id: string) {
  if (ctx.mode === 'local') {
    return withLocal(async state => {
      if (state.entries.some(entry => mediaIds(entry.data).includes(id))) throw new RequestError(409, 'mediaInUse');
      await Promise.all(mediaFiles(id).map(name => rm(join(localDir, 'media', name), { force: true })));
    });
  }
  const { error: claimError } = await ctx.client.rpc('lifeatlas_claim_media_removal', { asset: id });
  if (claimError?.code === 'LA409') throw new RequestError(409, 'mediaInUse');
  if (claimError) throw new RequestError(503, 'storage');
  const { error } = await ctx.client.storage.from('lifeatlas-media').remove(mediaFiles(id).map(name => `${ctx.owner}/${name}`));
  if (error) throw new RequestError(503, 'storage');
}
