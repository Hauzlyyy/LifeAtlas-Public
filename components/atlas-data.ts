import {
  Archive, BriefcaseBusiness, CalendarDays, Camera, Compass, Flag, Globe2, Grid2X2, LayoutDashboard, MapPin,
  Mountain, NotebookPen, Quote, Route, Send, Settings, ShoppingBag, Sparkles, Trophy, UserRound, Wallet,
} from 'lucide-react';
import type { Entry, CatalogKind, Language, Kind } from '@/lib/model';
import { sessionExpired } from '@/lib/session-events';
import { locales, type Translate, type Word } from '@/lib/i18n';

export const primaryNav = ['dashboard', 'destinations', 'explorer', 'planner', 'goals', 'wishlist', 'experiences', 'skills', 'timeline', 'achievements'] as const;
export const studioNav = ['vision', 'journal', 'letters', 'budget', 'collection'] as const;
export const accountNav = ['profile', 'settings'] as const;
export const sections = [...primaryNav, ...studioNav, ...accountNav] as const;
export type Section = typeof sections[number];
export type PlanningKind = 'goals' | 'wishlist' | 'experiences' | 'vision';
export function isPlanningKind(kind: string): kind is PlanningKind {
  return kind === 'goals' || kind === 'wishlist' || kind === 'experiences' || kind === 'vision';
}
export const sectionFor = (kind: Kind): Section => {
  if (kind === 'international' || kind === 'indonesia') return 'destinations';
  if (kind === 'chapter') return 'timeline';
  if (kind === 'quotes' || kind === 'careers' || kind === 'wishes') return 'collection';
  return kind;
};
export const sectionFrom = (value?: string | null) => sections.find(section => section === value) ?? 'dashboard';
export const icons = {
  dashboard: LayoutDashboard, destinations: Globe2, explorer: Compass, planner: CalendarDays, goals: Flag, wishlist: ShoppingBag, experiences: Mountain,
  skills: Sparkles, timeline: Route, achievements: Trophy, vision: Camera, journal: NotebookPen,
  letters: Send, budget: Wallet, collection: Archive, profile: UserRound, settings: Settings,
  international: Compass, indonesia: MapPin, wishes: Grid2X2, careers: BriefcaseBusiness, quotes: Quote,
  chapter: Route,
} as const;
export const catalogSection = {
  goals: ['goals'], wishlist: ['wishlist'], experiences: ['experiences'], skills: ['skills'],
  achievements: ['achievements'], vision: ['vision'], journal: ['journal'], letters: ['letters'],
  destinations: ['international', 'indonesia'], collection: ['wishes', 'careers', 'quotes', 'international', 'indonesia'],
} satisfies Partial<Record<Section, CatalogKind[]>>;

export const art = {
  src: '/bromo.webp', thumb: '/bromo-small.webp',
  alt: { id: 'Matahari terbit di atas pegunungan Bromo', en: 'Sunrise over the Bromo mountains', zh: '布罗莫群山上的日出' },
};

export function groupOf(entry: Entry) {
  return entry.data.group ?? entry.data.category ?? entry.data.province ?? null;
}
export function isDestination(kind: Kind) { return kind === 'indonesia' || kind === 'international'; }
export function isShareable(kind: Kind) { return ['international', 'indonesia', 'goals', 'experiences', 'skills', 'achievements', 'vision'].includes(kind); }
export function money(value: number | bigint | null | undefined, lang: Language, t: Translate) {
  return value == null ? t('unknown') : `IDR ${new Intl.NumberFormat(locales[lang]).format(value)}`;
}
export function displayDate(value: string, lang: Language) {
  return new Intl.DateTimeFormat(locales[lang], { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'));
}
export function localizedError(error: unknown, t: Translate) {
  const code = error instanceof Error ? error.message : 'storage';
  if (code === 'unauthenticated') return t('retryAfterLogin');
  return t((['configuration', 'invalid', 'storage', 'relationships', 'forbidden', 'unauthenticated', 'missing', 'conflict', 'image', 'inviteRequired', 'mediaInUse'].includes(code)
    ? code : 'storage') as Word);
}
export async function jsonRequest<T>(url: string, method = 'GET', input?: unknown): Promise<T> {
  const result = await fetch(url, {
    method, cache: 'no-store',
    ...(input instanceof FormData ? { body: input } : input !== undefined
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {}),
  });
  const body = await result.json();
  if (result.status === 401 && body.error === 'unauthenticated') {
    window.dispatchEvent(new Event(sessionExpired));
  }
  if (result.status === 403 && body.error === 'inviteRequired' && url !== '/api/auth') {
    window.location.replace('/login?access=denied');
  }
  if (!result.ok) throw new Error(body.error ?? 'storage');
  return body as T;
}
