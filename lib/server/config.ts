import 'server-only';
import { env } from 'node:process';
import { cookies, headers } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { matchesProductionHost, runtimeConfig } from '../runtime-config';

export class RequestError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

export function cloudConfig() {
  if (env.LIFEATLAS_MAINTENANCE === '1') throw new RequestError(503, 'maintenance');
  try {
    const config = runtimeConfig(env);
    if (!config) return null;
    const { app, mode, url, key } = config;
    return { mode, url, key, appUrl: app.origin,
      cookieOptions: { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: app.protocol === 'https:' } };
  } catch { throw new RequestError(503, 'configuration'); }
}

export async function supabase() {
  const config = cloudConfig();
  if (!config) return null;
  if (config.mode === 'production' && !matchesProductionHost(new URL(config.appUrl), await headers())) {
    throw new RequestError(403, 'forbidden');
  }
  const jar = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: config.cookieOptions,
    cookies: {
      getAll: () => jar.getAll(),
      setAll: values => {
        try { for (const { name, value, options } of values) jar.set(name, value, options); }
        catch { /* Server Components cannot set cookies. API handlers can. */ }
      },
    },
  });
}

const loopback = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;
export async function requireLoopback() {
  const incoming = await headers();
  if (!loopback.test(incoming.get('host') ?? '') ||
      (incoming.has('x-forwarded-host') && !loopback.test(incoming.get('x-forwarded-host') ?? '')) ||
      incoming.get('sec-fetch-site') === 'cross-site') throw new RequestError(403, 'forbidden');
}

export function requireWrite(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') throw new RequestError(403, 'forbidden');
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!origin || !host || !['http://', 'https://'].some(protocol => origin === protocol + host)) {
    throw new RequestError(403, 'forbidden');
  }
  const cloud = cloudConfig();
  if (cloud && cloud.appUrl !== origin) throw new RequestError(403, 'forbidden');
  if (cloud?.mode === 'production' && !matchesProductionHost(new URL(cloud.appUrl), request.headers)) {
    throw new RequestError(403, 'forbidden');
  }
}

export async function requireCloudMembership(client: NonNullable<Awaited<ReturnType<typeof supabase>>>) {
  const { data, error } = await client.rpc('lifeatlas_has_access');
  if (error) throw new RequestError(503, 'storage');
  if (data !== true) throw new RequestError(403, 'inviteRequired');
}

export async function privateContext() {
  const client = await supabase();
  if (!client) {
    await requireLoopback();
    return { mode: 'local' as const };
  }
  const { data, error } = await client.auth.getUser();
  if (error && (error.status === 0 || (error.status ?? 0) >= 500)) throw new RequestError(503, 'storage');
  if (error || !data.user) throw new RequestError(401, 'unauthenticated');
  await requireCloudMembership(client);
  return { mode: 'cloud' as const, client, owner: data.user.id, email: data.user.email ?? null };
}
export type Context = Awaited<ReturnType<typeof privateContext>>;
