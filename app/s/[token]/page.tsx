import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Brand } from '@/components/brand';
import { supabase } from '@/lib/server/config';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Atlas publik', robots: { index: false, follow: false } };

export default async function PublicShare({ params }: { params: Promise<{ token: string }> }) {
  const id = z.uuid().safeParse((await params).token);
  if (!id.success) notFound();
  const client = await supabase();
  if (!client) notFound();
  const { data, error } = await client.rpc('lifeatlas_public_share', { share_token: id.data }).maybeSingle();
  const result = z.object({ title: z.string(), summary: z.string().nullable() }).safeParse(data);
  if (error || !result.success) notFound();
  return <main className="auth-page"><Brand /><article className="auth-card public-entry">
    <p className="eyebrow">LifeAtlas · Publik</p><h1>{result.data.title}</h1>
    {result.data.summary && <p className="preserved">{result.data.summary}</p>}
  </article></main>;
}
