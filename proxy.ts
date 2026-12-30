import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { env } from 'node:process';
import { cloudConfig } from '@/lib/server/config';
import { matchesProductionHost } from '@/lib/runtime-config';
import { pagePolicy } from '@/lib/security-headers';

export async function proxy(request: NextRequest) {
  let cloud;
  try { cloud = cloudConfig(); }
  catch { /* Pages handle maintenance and configuration errors. */ }
  if (cloud?.mode === 'production' && !matchesProductionHost(new URL(cloud.appUrl), request.headers)) {
    return new NextResponse(null, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
  }
  const policy = pagePolicy(Buffer.from(crypto.randomUUID()).toString('base64'), {
    development: env.NODE_ENV === 'development',
    mapStyle: Reflect.get(env, 'NEXT_PUBLIC_MAP_STYLE_URL'),
    mapOrigins: env.LIFEATLAS_MAP_ASSET_ORIGINS,
    supabase: cloud?.url,
  });
  function forward() {
    const headers = new Headers(request.headers);
    headers.set('Content-Security-Policy', policy);
    return NextResponse.next({ request: { headers } });
  }
  let response = forward();
  try {
    if (cloud && request.nextUrl.pathname === '/atlas') {
      const client = createServerClient(cloud.url, cloud.key, {
        cookieOptions: cloud.cookieOptions,
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: values => {
            for (const { name, value } of values) request.cookies.set(name, value);
            response = forward();
            for (const { name, value, options } of values) response.cookies.set(name, value, options);
          },
        },
      });
      await client.auth.getUser();
    }
  } catch {
    // The private page performs its own authorization and displays configuration errors.
  }
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Content-Security-Policy', policy);
  if (request.nextUrl.protocol === 'https:') {
    response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  }
  return response;
}

export const config = { matcher: ['/', '/atlas', '/login', '/auth/confirm', '/s/:path*', '/maintenance'] };
