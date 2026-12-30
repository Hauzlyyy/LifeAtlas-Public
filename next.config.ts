import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  logging: { incomingRequests: { ignore: [/^\/auth\/confirm(?:\?|$)/] } },
  outputFileTracingExcludes: { '/*': ['lifeatlas.seed.json', '.lifeatlas/**/*', 'private-seeds/**/*'] },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
    ] }, {
      source: '/sw.js', headers: [
        { key: 'Cache-Control', value: 'no-cache, max-age=0, must-revalidate' },
        { key: 'Service-Worker-Allowed', value: '/' },
      ],
    }, {
      source: '/pwa/offline.html', headers: [
        { key: 'Content-Security-Policy', value: "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      ],
    }, {
      source: '/world.geojson', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }],
    }];
  },
};

export default config;
