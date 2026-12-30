import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Brand } from '@/components/brand';
import { LoginForm } from '@/components/login-form';
import { cloudConfig, RequestError } from '@/lib/server/config';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Masuk', robots: { index: false, follow: false } };

export default async function Login({ searchParams }: { searchParams: Promise<{ password?: string; recover?: string; access?: string }> }) {
  let cloud;
  try { cloud = cloudConfig(); }
  catch (error) {
    if (error instanceof RequestError && error.code === 'maintenance') redirect('/maintenance');
    return <main className="auth-page"><Brand /><section className="auth-card">
      <h1>LifeAtlas</h1><p>Konfigurasi Supabase perlu diperiksa.</p><Link className="button button-secondary" href="/">Kembali</Link>
    </section></main>;
  }
  if (!cloud) redirect('/atlas');
  const { password, recover, access } = await searchParams;
  return <LoginForm key={recover === '1' ? 'recover' : 'login'} recovery={recover === '1'}
    updated={password === 'updated'} denied={access === 'denied'} />;
}
