'use client';

import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import type { Language } from '@/lib/model';
import type { Translate } from '@/lib/i18n';
import { money } from './atlas-data';

export default function BudgetChart({ groups, t, lang }: {
  groups: { label: string; cost: bigint | null; saved: bigint | null }[]; t: Translate; lang: Language;
}) {
  if (groups.some(({ cost, saved }) => (cost ?? 0n) > BigInt(Number.MAX_SAFE_INTEGER) || (saved ?? 0n) > BigInt(Number.MAX_SAFE_INTEGER))) return null;
  const data = groups.map(({ label, cost, saved }) => ({ label, cost: cost == null ? null : Number(cost), saved: saved == null ? null : Number(saved) }));
  return <BarChart responsive width="100%" height={250} data={data} accessibilityLayer>
    <CartesianGrid vertical={false} stroke="var(--border)" />
    <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 12 }} />
    <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} />
    <Tooltip formatter={(value) => typeof value === 'number' ? money(value, lang, t) : undefined} />
    <Bar dataKey="cost" name={t('budget')} fill="var(--accent)" isAnimationActive={false} />
    <Bar dataKey="saved" name={t('saved_idr')} fill="var(--gold)" isAnimationActive={false} />
  </BarChart>;
}
