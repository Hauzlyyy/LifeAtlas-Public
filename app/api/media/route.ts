import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { maxPhotoBytes, maxPhotoEdge, maxPhotoPixels, photoTypes } from '@/lib/photo-limits';
import { apiError, apiResponse } from '@/lib/server/api';
import { privateContext, requireWrite, RequestError } from '@/lib/server/config';
import { localDir } from '@/lib/server/local';
import { deleteMedia, mediaFiles } from '@/lib/server/media';

export const runtime = 'nodejs';

async function readPhoto(request: Request) {
  const maximum = maxPhotoBytes + 65536;
  if (!request.body || Number(request.headers.get('content-length')) > maximum) throw new RequestError(413, 'image');
  let size = 0;
  const bounded = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > maximum) throw new RequestError(413, 'image');
      controller.enqueue(chunk);
    },
  }));
  try { return (await new Response(bounded, { headers: request.headers }).formData()).get('file'); }
  catch (error) { throw error instanceof RequestError ? error : new RequestError(400, 'image'); }
}

export async function POST(request: Request) {
  try {
    requireWrite(request);
    const ctx = await privateContext();
    const file = await readPhoto(request);
    if (!(file instanceof File) || !photoTypes.includes(file.type) || file.size === 0 || file.size > maxPhotoBytes) {
      throw new RequestError(400, 'image');
    }
    let image: Buffer;
    let thumb: Buffer;
    try {
      const input = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: maxPhotoPixels }).rotate();
      const metadata = await input.metadata();
      if (!metadata.format || `image/${metadata.format}` !== file.type || (metadata.pages ?? 1) !== 1) throw new Error();
      [image, thumb] = await Promise.all([
        input.clone().resize({ width: maxPhotoEdge, height: maxPhotoEdge, fit: 'inside', withoutEnlargement: true }).webp({ quality: 83 }).toBuffer(),
        input.resize({ width: 520, height: 420, fit: 'inside', withoutEnlargement: true }).webp({ quality: 76 }).toBuffer(),
      ]);
    } catch { throw new RequestError(400, 'image'); }
    const id = randomUUID();
    const names = mediaFiles(id);
    if (ctx.mode === 'local') {
      const directory = join(localDir, 'media');
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const writes = await Promise.allSettled([writeFile(join(directory, names[0]), image), writeFile(join(directory, names[1]), thumb)]);
      if (writes.some(result => result.status === 'rejected')) {
        await deleteMedia(ctx, id).catch(() => {});
        throw new RequestError(503, 'storage');
      }
    } else {
      const bucket = ctx.client.storage.from('lifeatlas-media');
      const paths = names.map(name => `${ctx.owner}/${name}`);
      const options = { contentType: 'image/webp' };
      const uploads = await Promise.allSettled([bucket.upload(paths[0], image, options), bucket.upload(paths[1], thumb, options)]);
      if (uploads.some(result => result.status === 'rejected' || result.value.error)) {
        await deleteMedia(ctx, id).catch(() => {});
        throw new RequestError(503, 'storage');
      }
    }
    return apiResponse({ id }, 201);
  } catch (error) { return apiError(error); }
}
