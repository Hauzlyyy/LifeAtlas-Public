import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { legacyJwtRole, serviceOrigin, stagingOrigin } from '../lib/cloud-target.ts';

export class CloudCommandError extends Error {}

export function readLocalEnv(path: string): Record<string, string> {
  try { return parseEnv(readFileSync(path, 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new CloudCommandError(`Could not read local configuration at ${path}.`);
  }
}

export function cliCloud(privateImport = false) {
  const web = readLocalEnv('.env.local');
  const stagingAdmin = readLocalEnv('.lifeatlas/staging.admin.env');
  const stagingUrl = stagingOrigin(
    privateImport ? web.NEXT_PUBLIC_SUPABASE_URL : process.env.NEXT_PUBLIC_SUPABASE_URL ?? web.NEXT_PUBLIC_SUPABASE_URL,
    privateImport ? web.LIFEATLAS_STAGING_PROJECT_REF : process.env.LIFEATLAS_STAGING_PROJECT_REF ?? web.LIFEATLAS_STAGING_PROJECT_REF,
  );
  const admin = privateImport ? readLocalEnv('.lifeatlas/private.admin.env') : stagingAdmin;
  const url = privateImport ? stagingOrigin(admin.LIFEATLAS_PRIVATE_SUPABASE_URL, admin.LIFEATLAS_PRIVATE_PROJECT_REF) : stagingUrl;
  if (privateImport && url === stagingUrl) {
    throw new CloudCommandError('The private import target must be a separate LifeAtlas project from staging.');
  }
  const modern = privateImport ? admin.SUPABASE_SECRET_KEY : process.env.SUPABASE_SECRET_KEY ?? admin.SUPABASE_SECRET_KEY;
  const legacy = privateImport ? admin.SUPABASE_SERVICE_ROLE_KEY : process.env.SUPABASE_SERVICE_ROLE_KEY ?? admin.SUPABASE_SERVICE_ROLE_KEY;
  const key = modern?.trim() || legacy?.trim();
  if (!key) {
    const file = privateImport ? '.lifeatlas/private.admin.env' : '.lifeatlas/staging.admin.env';
    throw new CloudCommandError(`Set SUPABASE_SECRET_KEY in ${file} for authorized administration.`);
  }
  const modernSecret = key.startsWith('sb_secret_');
  if (!modernSecret && legacyJwtRole(key) !== 'service_role') {
    throw new CloudCommandError('Use the selected project’s Supabase Secret Key or a legacy service_role key.');
  }
  const appUrl = serviceOrigin(process.env.LIFEATLAS_APP_URL ?? web.LIFEATLAS_APP_URL).origin;
  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      fetch(input, init) {
        const destination = new URL(input instanceof Request ? input.url : input);
        if (destination.origin !== url) throw new CloudCommandError('The admin request must target the selected LifeAtlas origin.');
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        if (modernSecret && headers.get('authorization') === `Bearer ${key}`) headers.delete('authorization');
        return fetch(input, { ...init, headers, redirect: 'error' });
      },
    },
  });
  return { client, appUrl, ownerId: process.env.LIFEATLAS_OWNER_ID ?? stagingAdmin.LIFEATLAS_OWNER_ID,
    privateOwnerId: admin.LIFEATLAS_PRIVATE_OWNER_ID,
    inviteEmail: process.env.LIFEATLAS_INVITE_EMAIL ?? admin.LIFEATLAS_INVITE_EMAIL };
}

export function reportCloudError(error: unknown) {
  console.error(error instanceof CloudCommandError ? error.message : 'Cloud command failed. Review local configuration and the selected LifeAtlas project.');
  process.exitCode = 1;
}
