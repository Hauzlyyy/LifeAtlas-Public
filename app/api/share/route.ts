import { z } from 'zod';
import { entryId } from '@/lib/model';
import { apiError, apiResponse, readJson } from '@/lib/server/api';
import { privateContext, RequestError, requireWrite } from '@/lib/server/config';

async function cloudOwner() {
  const context = await privateContext();
  if (context.mode !== 'cloud') throw new RequestError(403, 'forbidden');
  return context;
}

export async function GET(request: Request) {
  try {
    const ctx = await cloudOwner();
    const id = entryId.safeParse(new URL(request.url).searchParams.get('id'));
    if (!id.success) throw new RequestError(400, 'invalid');
    const { data, error } = await ctx.client.from('lifeatlas_shares').select('token,public_title,public_summary')
      .eq('owner_id', ctx.owner).eq('entry_id', id.data).maybeSingle();
    if (error) throw new RequestError(503, 'storage');
    return apiResponse(data);
  } catch (error) { return apiError(error); }
}

export async function PUT(request: Request) {
  try {
    requireWrite(request);
    const ctx = await cloudOwner();
    const input = z.object({
      id: entryId, title: z.string().trim().min(1).max(180), summary: z.string().trim().max(2000), approved: z.literal(true),
    }).safeParse(await readJson(request));
    if (!input.success) throw new RequestError(400, 'invalid');
    const { id, title, summary } = input.data;
    const { data, error } = await ctx.client.rpc('lifeatlas_publish', { item_id: id, title, summary: summary || null });
    if (error) throw new RequestError(error.code === 'LA404' ? 404 : 503, 'storage');
    return apiResponse({ token: data, public_title: title, public_summary: summary });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request) {
  try {
    requireWrite(request);
    const ctx = await cloudOwner();
    const input = z.object({ id: entryId }).safeParse(await readJson(request));
    if (!input.success) throw new RequestError(400, 'invalid');
    const { error } = await ctx.client.rpc('lifeatlas_unpublish', { item_id: input.data.id });
    if (error) throw new RequestError(503, 'storage');
    return apiResponse({ ok: true });
  } catch (error) { return apiError(error); }
}
