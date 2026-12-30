import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { apiError, apiResponse, readJson } from '@/lib/server/api';
import { cloudConfig, RequestError, requireCloudMembership, requireWrite } from '@/lib/server/config';

const changePassword = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{20,200}$/),
  type: z.enum(['invite', 'recovery']),
  password: z.string().min(12).max(72).refine(value => Buffer.byteLength(value) <= 72),
});

export async function POST(request: Request) {
  try {
    requireWrite(request);
    const config = cloudConfig();
    if (!config) throw new RequestError(400, 'invalid');
    const parsed = changePassword.safeParse(await readJson(request));
    if (!parsed.success) throw new RequestError(400, 'passwordRules');
    const { token, type, password } = parsed.data;
    // Keep the one-time session server-side until both admission and the password update succeed.
    const ephemeral = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data, error } = await ephemeral.auth.verifyOtp({ token_hash: token, type });
    if (error && (error.status === 0 || (error.status ?? 0) >= 500)) throw new RequestError(503, 'storage');
    if (error || !data.session) throw new RequestError(400, 'linkExpired');
    try {
      await requireCloudMembership(ephemeral);
      const { error: updateError } = await ephemeral.auth.updateUser({ password });
      if (updateError) throw new RequestError(updateError.status === 422 ? 400 : 503, updateError.status === 422 ? 'passwordRules' : 'storage');
    } finally {
      await ephemeral.auth.signOut({ scope: 'local' });
    }
    return apiResponse({ ok: true });
  } catch (error) { return apiError(error); }
}
