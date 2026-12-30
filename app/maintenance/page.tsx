import Link from 'next/link';
import { Brand } from '@/components/brand';

export const metadata = { title: 'Pemeliharaan', robots: { index: false, follow: false } };

export default function Maintenance() {
  return <main className="auth-page"><Brand /><section className="auth-card">
    <h1>Pemeliharaan LifeAtlas</h1>
    <p>Atlas sementara tidak tersedia. Coba kembali setelah pemeliharaan selesai.</p>
    <Link href="/atlas" className="button button-secondary">Coba lagi</Link>
  </section></main>;
}
