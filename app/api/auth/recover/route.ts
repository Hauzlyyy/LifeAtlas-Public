import { z } from 'zod';
import { apiError, apiResponse, readJson } from '@/lib/server/api';
import { cloudConfig, RequestError, requireWrite, supabase } from '@/lib/server/config';

export async function POST(request: Request) {
  try {
    requireWrite(request);
    const config = cloudConfig();
    const client = await supabase();
    if (!config || !client) throw new RequestError(400, 'invalid');
    const address = z.object({ email: z.email().max(254) }).safeParse(await readJson(request));
    if (!address.success) throw new RequestError(400, 'invalid');
    const { error } = await client.auth.resetPasswordForEmail(address.data.email, { redirectTo: `${config.appUrl}/auth/confirm` });
    if (error && (error.status === 0 || (error.status ?? 0) >= 500)) throw new RequestError(503, 'storage');
    return apiResponse({ ok: true });
  } catch (error) { return apiError(error); }
}
