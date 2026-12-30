import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/atlas',
    name: 'LifeAtlas',
    short_name: 'LifeAtlas',
    description: 'Atlas privat untuk merencanakan impian, perjalanan, dan kenangan.',
    lang: 'id',
    start_url: '/atlas',
    scope: '/',
    display: 'standalone',
    theme_color: '#181c21',
    background_color: '#0d0f12',
    icons: [
      { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Perencana Hidup', url: '/atlas?view=planner', icons: [{ src: '/pwa/icon-192.png', sizes: '192x192' }] },
      { name: 'World Explorer', url: '/atlas?view=explorer', icons: [{ src: '/pwa/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
