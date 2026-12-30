export function loopbackHost(host: string) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(host.toLowerCase());
}

export function serviceOrigin(value: string | undefined) {
  if (!value) throw new Error('Missing service URL');
  const url = new URL(value.trim());
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopbackHost(url.hostname)))) {
    throw new Error('Invalid service URL');
  }
  return url;
}

export function stagingOrigin(value: string | undefined, ref: string | undefined) {
  const url = serviceOrigin(value);
  if (ref === 'local' && loopbackHost(url.hostname)) return url.origin;
  if (!ref || !/^[a-z0-9]{20}$/.test(ref) || url.hostname !== `${ref}.supabase.co` || url.port || url.protocol !== 'https:') {
    throw new Error('Supabase URL does not match the explicitly selected LifeAtlas staging project');
  }
  return url.origin;
}

export function legacyJwtRole(key: string) {
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role; }
  catch { return undefined; }
}
