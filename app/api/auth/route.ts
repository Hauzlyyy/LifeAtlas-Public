import { z } from 'zod';
import { apiError, apiResponse, readJson } from '@/lib/server/api';
import { RequestError, requireCloudMembership, requireWrite, supabase } from '@/lib/server/config';

export async function POST(request: Request) {
  try {
    requireWrite(request);
    const client = await supabase();
    if (!client) throw new RequestError(400, 'invalid');
    const credentials = z.object({
      email: z.email().max(254), password: z.string().min(1).max(256), expectedOwner: z.uuid().optional(),
    }).safeParse(await readJson(request));
    if (!credentials.success) throw new RequestError(400, 'invalid');
    const { email, password, expectedOwner } = credentials.data;
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error && (error.status === 0 || (error.status ?? 0) >= 500)) throw new RequestError(503, 'storage');
    if (error) throw new RequestError(401, 'credentials');
    // A suspended editor must never resume under a different account.
    try {
      if (expectedOwner && data.user?.id !== expectedOwner) throw new RequestError(403, 'accountMismatch');
      await requireCloudMembership(client);
    }
    catch (failure) { await client.auth.signOut({ scope: 'local' }); throw failure; }
    return apiResponse({ ok: true });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request) {
  try {
    requireWrite(request);
    const client = await supabase();
    if (!client) throw new RequestError(400, 'invalid');
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw new RequestError(503, 'storage');
    return apiResponse({ ok: true });
  } catch (error) { return apiError(error); }
}
