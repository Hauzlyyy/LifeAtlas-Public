import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assetId } from '@/lib/model';
import { apiError } from '@/lib/server/api';
import { privateContext, requireWrite, RequestError } from '@/lib/server/config';
import { localDir } from '@/lib/server/local';
import { deleteMedia } from '@/lib/server/media';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await privateContext();
    const { id } = await params;
    if (!assetId.test(id)) throw new RequestError(404, 'missing');
    const name = id + (new URL(request.url).searchParams.has('thumb') ? '-thumb.webp' : '.webp');
    const headers = { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
    if (ctx.mode === 'local') {
      try {
        const data = await readFile(join(localDir, 'media', name));
        return new Response(new Uint8Array(data), { headers });
      } catch { throw new RequestError(404, 'missing'); }
    }
    // The Storage CDN can still serve an authenticated response for a recently deleted object.
    const { data, error } = await ctx.client.storage.from('lifeatlas-media')
      .download(`${ctx.owner}/${name}`, { cacheNonce: randomUUID() });
    if (error || !data) throw new RequestError(404, 'missing');
    return new Response(data, { headers });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireWrite(request);
    const ctx = await privateContext();
    const { id } = await params;
    if (!assetId.test(id)) throw new RequestError(404, 'missing');
    await deleteMedia(ctx, id);
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
