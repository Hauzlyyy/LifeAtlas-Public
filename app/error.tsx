'use client';

import Link from 'next/link';
import { Brand } from '@/components/brand';

export default function ErrorBoundary({ reset }: { reset: () => void }) {
  return <main className="auth-page"><Brand /><section className="auth-card">
    <h1>LifeAtlas belum dapat dimuat</h1>
    <button type="button" className="button button-primary" onClick={reset}>Coba lagi</button>
    <Link href="/" className="button button-secondary">Beranda</Link>
  </section></main>;
}
