import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { PwaProvider } from '@/components/pwa';
import '@fontsource-variable/inter';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import './globals.css';
import './presentation.css';
import './landscape.css';

export const metadata: Metadata = {
  title: { default: 'LifeAtlas', template: '%s · LifeAtlas' },
  description: 'Mapping My Dreams, Creating My Future.',
  appleWebApp: { capable: true, title: 'LifeAtlas', statusBarStyle: 'default' },
  icons: { apple: '/pwa/apple-touch.png' },
};
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#101715' }, { media: '(prefers-color-scheme: light)', color: '#f6f7f3' }],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  return <html lang="id" suppressHydrationWarning>
    <body><PwaProvider>{children}</PwaProvider></body>
  </html>;
}
