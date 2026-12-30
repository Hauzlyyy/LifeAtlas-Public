import Link from 'next/link';
import { Brand } from '@/components/brand';

export default function NotFound() {
  return <main className="auth-page"><Brand /><section className="auth-card">
    <h1>Halaman tidak ditemukan</h1>
    <Link href="/atlas" className="button button-secondary">Buka atlas</Link>
  </section></main>;
}
