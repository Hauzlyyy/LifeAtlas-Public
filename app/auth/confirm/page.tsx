import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/login-form';
import { cloudConfig } from '@/lib/server/config';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Akses LifeAtlas', robots: { index: false, follow: false } };

export default async function Confirm({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string }> }) {
  let cloud;
  try { cloud = cloudConfig(); }
  catch { redirect('/login'); }
  if (!cloud) redirect('/atlas');
  const { token_hash: token, type } = await searchParams;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,200}$/.test(token) || (type !== 'invite' && type !== 'recovery')) {
    return <LoginForm expired />;
  }
  return <LoginForm link={{ token, type }} />;
}
