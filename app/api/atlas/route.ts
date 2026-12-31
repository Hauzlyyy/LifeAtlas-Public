import { env } from 'node:process';
import { z } from 'zod';
import { entryId, entrySchema, jakartaDate } from '@/lib/model';
import { apiError, apiResponse, readJson } from '@/lib/server/api';
import { privateContext, RequestError, requireWrite } from '@/lib/server/config';
import { deleteEntry, getEntries, saveEntry } from '@/lib/server/store';
import { localDemo, withLocal } from '@/lib/server/local';
import { getDestinationMedia } from '@/lib/server/destination-media';

function isPlannerSettings(value: unknown): boolean {
  if (!value || typeof value !== 'object' || !('id' in value) || value.id !== 'settings' ||
      !('kind' in value) || value.kind !== 'settings' || !('data' in value)) return false;
  const data = value.data;
  return !!data && typeof data === 'object' && 'planner' in data;
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const ctx = await privateContext();
    const demo = ctx.mode === 'local' && localDemo;
    if (new URL(request.url).searchParams.has('export')) {
      const backup = ctx.mode === 'local'
        ? await withLocal(state => ({ ...state, shares: [] }))
        : await getCloudBackup(ctx);
      return apiResponse({ ...backup, schema_version: 1, exported_at: new Date().toISOString() }, 200,
        { 'Content-Disposition': `attachment; filename="lifeatlas-backup-${demo ? 'demo-' : ''}${jakartaDate()}.json"` });
    }
    const mapUrl: string | undefined = Reflect.get(env, 'NEXT_PUBLIC_MAP_STYLE_URL');
    const mapStyle = z.url({ protocol: /^https$/ }).safeParse(mapUrl);
    const [entries, receipt, destinationMedia] = await Promise.all([
      getEntries(ctx),
      ctx.mode === 'cloud' ? ctx.client.from('lifeatlas_import_receipts').select('imported_at,synthetic')
        .eq('owner_id', ctx.owner).order('imported_at', { ascending: false }).limit(1).maybeSingle() : null,
      ctx.mode === 'local' ? getDestinationMedia() : {},
    ]);
    if (receipt?.error) throw new RequestError(503, 'storage');
    return apiResponse({ entries, mode: ctx.mode, demo, today: jakartaDate(), mapStyle: mapStyle.success ? mapStyle.data : null,
      lastImportedAt: receipt?.data?.imported_at ?? null, syntheticImport: receipt?.data?.synthetic === true,
      account: ctx.mode === 'cloud' ? { id: ctx.owner, email: ctx.email } : null, destinationMedia });
  } catch (error) { return apiError(error); }
}

async function getCloudBackup(ctx: Extract<Awaited<ReturnType<typeof privateContext>>, { mode: 'cloud' }>) {
  const [entries, metadata, shares] = await Promise.all([
    getEntries(ctx), ctx.client.from('lifeatlas_seed_metadata').select('payload').eq('owner_id', ctx.owner).maybeSingle(),
    ctx.client.from('lifeatlas_shares').select('token,entry_id,public_title,public_summary').eq('owner_id', ctx.owner),
  ]);
  if (metadata.error || shares.error) throw new RequestError(503, 'storage');
  return { entries, seed_metadata: metadata.data?.payload ?? null, shares: shares.data };
}

export async function PUT(request: Request) {
  try {
    requireWrite(request);
    const ctx = await privateContext();
    const entry = entrySchema.safeParse(await readJson(request, isPlannerSettings));
    if (!entry.success) throw new RequestError(400, 'invalid');
    return apiResponse(await saveEntry(ctx, entry.data));
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request) {
  try {
    requireWrite(request);
    const ctx = await privateContext();
    const input = z.object({ id: entryId, updatedAt: z.iso.datetime({ offset: true }) }).safeParse(await readJson(request));
    if (!input.success) throw new RequestError(400, 'invalid');
    await deleteEntry(ctx, input.data.id, input.data.updatedAt);
    return apiResponse({ ok: true });
  } catch (error) { return apiError(error); }
}
