function httpsOrigin(value: string | undefined) {
  try {
    if (!value) return null;
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.origin : null;
  } catch { return null; }
}

export function pagePolicy(nonce: string, inputs: { development: boolean; mapStyle?: string; mapOrigins?: string; supabase?: string }) {
  const sources = [...new Set([
    httpsOrigin(inputs.mapStyle),
    ...inputs.mapOrigins?.split(',').map(httpsOrigin) ?? [],
    httpsOrigin(inputs.supabase),
  ].filter(Boolean))].join(' ');
  return [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${inputs.development ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${sources}`.trim(),
    "font-src 'self'",
    `connect-src 'self' ${sources}`.trim(),
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
