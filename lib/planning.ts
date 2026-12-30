import type { Entry } from './model.ts';

export function savingsPlan(price: number, saved: number, months: number) {
  if (![price, saved, months].every(Number.isSafeInteger) || price <= 0 || saved < 0 || months < 1 || months > 1200) return null;
  const remaining = Math.max(0, price - saved);
  const monthly = Number((BigInt(remaining) + BigInt(months) - 1n) / BigInt(months));
  return { remaining, monthly };
}

export function monthsUntil(today: string, target?: string | null) {
  if (!target || target < today) return null;
  const [fromYear, fromMonth, fromDay] = today.split('-').map(Number);
  const [toYear, toMonth, toDay] = target.split('-').map(Number);
  return Math.max(1, (toYear - fromYear) * 12 + toMonth - fromMonth + Number(toDay > fromDay));
}

export function ageTargets(entries: Entry[]) {
  const chapters = new Map(entries.filter(entry => entry.kind === 'chapter').map(entry => [entry.id, entry.data.age]));
  return entries.flatMap(entry => {
    if (!['international', 'indonesia', 'goals', 'wishlist', 'experiences', 'timeline'].includes(entry.kind)) return [];
    const age = entry.data.target_age ?? (entry.kind === 'timeline' ? chapters.get(entry.data.chapter_id ?? '') : null);
    return age == null ? [] : [{ age, entry }];
  });
}
