import { legacyJwtRole, serviceOrigin, stagingOrigin } from './cloud-target.ts';

type Environment = Record<string, string | undefined>;

// A test run must never fall back to the personal directory or seed.
export function localWorkspace(env: Environment) {
  const sandbox = env.LIFEATLAS_TEST_DATA_ID;
  if (sandbox) {
    if (!/^[a-z0-9-]{1,60}$/.test(sandbox)) throw new Error('Invalid local test directory');
    return { directory: ['.lifeatlas', 'qa', sandbox], demo: true };
  }
  if (env.LIFEATLAS_DEMO && !['0', '1'].includes(env.LIFEATLAS_DEMO)) throw new Error('Invalid demo mode');
  const demo = env.LIFEATLAS_DEMO === '1';
  return { directory: demo ? ['.lifeatlas', 'demo'] : ['.lifeatlas'], demo };
}

function productionConfig(env: Environment) {
  const ref = env.LIFEATLAS_PRODUCTION_PROJECT_REF?.trim();
  const staging = env.LIFEATLAS_STAGING_PROJECT_REF?.trim();
  const key = env.LIFEATLAS_PRODUCTION_PUBLISHABLE_KEY?.trim();
  if (!ref || !/^[a-z0-9]{20}$/.test(ref) || !staging || !/^[a-z0-9]{20}$/.test(staging) || ref === staging) {
    throw new Error('Expected distinct production and staging project references');
  }
  if (!key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    throw new Error('Expected a production publishable key');
  }
  if (env.VERCEL_ENV && env.VERCEL_ENV !== 'production') throw new Error('Invalid deployment environment');
  if (env.LIFEATLAS_DEMO === '1' || env.LIFEATLAS_TEST_DATA_ID ||
      Object.keys(env).some(name => env[name] &&
        /^(?:NEXT_PUBLIC_SUPABASE_|SUPABASE_(?:SERVICE_ROLE_KEY|SECRET_KEY|ACCESS_TOKEN)|LIFEATLAS_(?:TEST_|PRIVATE_|OWNER_ID|INVITE_EMAIL))/i.test(name))) {
    throw new Error('Unexpected staging, demo or administration settings');
  }
  const origin = env.LIFEATLAS_APP_URL?.trim() ?? '';
  const app = serviceOrigin(origin);
  if (app.protocol !== 'https:' || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(app.hostname) ||
      app.hostname.endsWith('.localhost') || app.hostname.endsWith('.local') ||
      ![app.origin, app.origin + '/'].includes(origin)) {
    throw new Error('Expected a production HTTPS origin');
  }
  // Derive the only permitted Supabase endpoint from the selected project.
  return { mode: 'production' as const, url: `https://${ref}.supabase.co`, key, app };
}

export function runtimeConfig(env: Environment) {
  const mode = env.LIFEATLAS_RUNTIME_MODE?.trim();
  if (mode === 'production') return productionConfig(env);
  if (env.VERCEL_ENV === 'production' || env.LIFEATLAS_PRODUCTION_PROJECT_REF?.trim() ||
      env.LIFEATLAS_PRODUCTION_PUBLISHABLE_KEY?.trim() || (mode && mode !== 'personal' && mode !== 'staging')) {
    throw new Error('Invalid runtime mode');
  }
  // Read public variables dynamically so a staging build does not pin the server to staging.
  const url: string | undefined = Reflect.get(env, 'NEXT_PUBLIC_SUPABASE_URL')?.trim();
  const key: string | undefined = Reflect.get(env, 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')?.trim();
  if (!url && !key && mode !== 'staging' && env.VERCEL_ENV !== 'preview') return null;
  if (mode === 'personal' || !key || !(key.startsWith('sb_publishable_') || legacyJwtRole(key) === 'anon')) {
    throw new Error('Invalid staging settings');
  }
  return { mode: 'staging' as const, url: stagingOrigin(url, env.LIFEATLAS_STAGING_PROJECT_REF),
    key, app: serviceOrigin(env.LIFEATLAS_APP_URL) };
}

export function matchesProductionHost(app: URL, headers: Pick<Headers, 'get'>) {
  const forwardedHost = headers.get('x-forwarded-host');
  const protocol = headers.get('x-forwarded-proto');
  return headers.get('host')?.toLowerCase() === app.host &&
    (forwardedHost === null || forwardedHost.toLowerCase() === app.host) &&
    (protocol === null || protocol === 'https');
}
