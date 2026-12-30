import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Atlas } from '@/components/atlas';
import { Brand } from '@/components/brand';
import { privateContext, RequestError } from '@/lib/server/config';
import { translate, type Word } from '@/lib/i18n';
import '../planner.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Atlas', robots: { index: false, follow: false } };

export default async function AtlasPage({ searchParams }: { searchParams: Promise<{ view?: string; tool?: string }> }) {
  try { await privateContext(); }
  catch (error) {
    if (error instanceof RequestError && error.status === 401) redirect('/login');
    if (error instanceof RequestError && error.code === 'maintenance') redirect('/maintenance');
    const code = error instanceof RequestError ? error.code : 'storage';
    return <main className="auth-page"><Brand /><section className="auth-card">
      <h1>LifeAtlas</h1><p>{translate('id')(code as Word)}</p>
      <Link className="button button-secondary" href={code === 'inviteRequired' ? '/login' : '/'}>{translate('id')(code === 'inviteRequired' ? 'signIn' : 'back')}</Link>
    </section></main>;
  }
  const { view, tool } = await searchParams;
  return <Atlas initialView={view} initialTool={tool} />;
}
