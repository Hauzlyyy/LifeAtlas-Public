import { catalogFile } from '@/lib/destination-media';
import { apiError } from '@/lib/server/api';
import { privateContext, RequestError } from '@/lib/server/config';
import { readCatalogImage } from '@/lib/server/destination-media';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  try {
    const ctx = await privateContext();
    const { file } = await params;
    if (ctx.mode !== 'local' || !catalogFile.test(file)) throw new RequestError(404, 'missing');
    const bytes = await readCatalogImage(file);
    if (!bytes) throw new RequestError(404, 'missing');
    return new Response(new Uint8Array(bytes), { headers: {
      'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) { return apiError(error); }
}
