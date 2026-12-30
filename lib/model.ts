import { z } from './schema-zod.ts';
import { embeddedCatalogSchema } from './destination-media.ts';
import { plannerSchema } from './planner-schema.ts';

export const catalogKinds = ['international', 'indonesia', 'goals', 'wishlist', 'experiences', 'skills', 'timeline', 'achievements', 'wishes', 'careers', 'quotes', 'vision', 'journal', 'letters'] as const;
export const kinds = [...catalogKinds, 'chapter', 'profile', 'settings'] as const;
export const statuses = ['unconfirmed', 'planned', 'in_progress', 'completed', 'reported', 'paused'] as const;
export type Kind = (typeof kinds)[number];
export type CatalogKind = (typeof catalogKinds)[number];
export type Status = (typeof statuses)[number];
export const priorities = ['low', 'medium', 'high'] as const;
export const continents = ['africa', 'antarctica', 'asia', 'europe', 'north_america', 'oceania', 'south_america'] as const;
export const visitStatuses = ['not_visited', 'visited'] as const;
export const globeQualities = ['auto', 'performance', 'balanced', 'high'] as const;
export const motionPreferences = ['system', 'reduced'] as const;
export const assetId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const optionalText = z.string().max(20000).nullable().optional();
const shortText = z.string().trim().max(500).nullable().optional();
const nonnegative = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional();
const age = z.number().int().min(0).max(150).nullable().optional();
const percentage = z.number().int().min(0).max(100).nullable().optional();
const date = z.iso.date().nullable().optional();
const webUrl = z.url({ protocol: /^https?$/ }).nullable().optional();
export const entryId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,119}$/i);
export const travelRouteSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  stops: z.array(entryId).min(2).max(30).refine(stops => new Set(stops).size === stops.length),
  targetAge: age,
  targetYear: z.number().int().min(1).max(9999).nullable().optional(),
  notes: z.string().max(2000).optional(),
});
export type TravelRoute = z.infer<typeof travelRouteSchema>;
const coverSchema = z.object({
  id: z.string().regex(assetId),
  alt: z.string().trim().min(1).max(500),
  source: webUrl, license: shortText, credit: shortText,
});
const referenceImage = z.object({
  path: z.string().regex(/^\/catalog\/[a-z0-9-]+\.webp$/),
  alt: z.object({ id: z.string().min(1).max(300), en: z.string().min(1).max(300), zh: z.string().min(1).max(300) }),
  source: z.url({ protocol: /^https$/ }), license: z.string().min(1).max(100),
  license_url: z.url({ protocol: /^https$/ }), credit: z.string().min(1).max(140),
});
const fields = {
  title: z.string().trim().min(1).max(500),
  status: z.enum(statuses),
  group: shortText, notes: optionalText, translation_en: optionalText, translation_zh: optionalText,
  category: shortText, country_or_region: shortText, flag: shortText, province: shortText,
  region_type: z.enum(['country', 'region']).nullable().optional(),
  name_en: shortText, name_zh: shortText,
  country_code: z.string().regex(/^[A-Z]{2}$/).nullable().optional(),
  continent: z.enum(continents).nullable().optional(), capital: shortText,
  description: optionalText, description_en: optionalText, description_zh: optionalText,
  visit_status: z.enum(visitStatuses).nullable().optional(),
  places_text: optionalText, activities: optionalText,
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(), coordinate_source: webUrl,
  coordinate_label: shortText,
  brand: shortText, model: shortText, link: webUrl, price_idr: nonnegative, saved_idr: nonnegative, budget_idr: nonnegative,
  target_age: age, target_date: date, achieved_date: date, priority: z.enum(priorities).nullable().optional(),
  desire: z.enum(priorities).nullable().optional(),
  target_year: z.number().int().min(1).max(9999).nullable().optional(),
  progress: percentage, current_proficiency: shortText, target_proficiency: shortText,
  roadmap: optionalText, learning_log: optionalText,
  checklist: z.array(z.object({ text: z.string().trim().min(1).max(500), done: z.boolean() })).max(100).optional(),
  cover_image: coverSchema.nullable().optional(),
  gallery: z.array(coverSchema).max(20).optional(),
  reference_images: z.array(referenceImage).max(10).optional(),
  catalog: embeddedCatalogSchema.optional(),
  chapter_id: entryId.nullable().optional(), age, start_date: date, end_date_exclusive: date,
  full_name: shortText, nickname: shortText, birth_date: date, origin: shortText, education: shortText,
  university: shortText, motto: optionalText,
  language: z.enum(['id', 'en', 'zh']).optional(), theme: z.enum(['dark', 'light', 'system']).optional(),
  motion_preference: z.enum(motionPreferences).optional(), globe_quality: z.enum(globeQualities).optional(),
  vision_order: z.array(entryId).max(1000).optional(),
  favorite_destinations: z.array(entryId).max(1000).optional(),
  favorite_wishlist: z.array(entryId).max(1000).optional(),
  travel_routes: z.array(travelRouteSchema).max(50).refine(routes => new Set(routes.map(route => route.id)).size === routes.length).optional(),
  planner: plannerSchema.optional(),
  order: nonnegative, body: optionalText,
};
export const itemData = z.object(fields);
export type ItemData = z.infer<typeof itemData>;
export type Cover = z.infer<typeof coverSchema>;
export type ReferenceImage = z.infer<typeof referenceImage>;
export type Continent = (typeof continents)[number];
export const entrySchema = z.object({
  id: entryId,
  kind: z.enum(kinds),
  data: itemData,
  related: z.array(entryId).max(100).default([]),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
}).superRefine((entry, ctx) => {
  const { kind, data, related, id } = entry;
  const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (related.includes(id) || new Set(related).size !== related.length) issue('related', 'Invalid relationships');
  const images = [data.cover_image, ...(data.gallery ?? [])].flatMap(image => image?.id ?? []);
  if (new Set(images).size !== images.length) issue('data', 'Duplicate images');
  if (kind === 'chapter' && (data.age == null || !data.start_date || !data.end_date_exclusive || data.start_date >= data.end_date_exclusive)) issue('data', 'A chapter requires an age and a valid date interval');
  if (kind === 'timeline' && !data.chapter_id) issue('data', 'Select a chapter');
  if (data.travel_routes && kind !== 'settings') issue('data', 'Travel routes belong to settings');
  if (data.planner && kind !== 'settings') issue('data', 'Planner data belongs to settings');
  if (kind !== 'settings' && (data.motion_preference || data.globe_quality)) issue('data', 'Presentation preferences belong to settings');
  const coordinates = [data.latitude, data.longitude, data.coordinate_source];
  if (coordinates.some(value => value != null) && !coordinates.every(value => value != null)) issue('data', 'Coordinates require a latitude, longitude and source');
  if (id !== kind && (kind === 'profile' || kind === 'settings' || id === 'profile' || id === 'settings')) issue('id', 'Invalid singleton ID');
  if (data.status === 'reported' && kind !== 'achievements') issue('data', 'Reported history belongs to achievements');
});
export type Entry = z.infer<typeof entrySchema>;
export type Language = 'id' | 'en' | 'zh';
export type Theme = 'dark' | 'light' | 'system';
export type GlobeQuality = (typeof globeQualities)[number];
export type MotionPreference = (typeof motionPreferences)[number];

export function mediaIds(data: ItemData) {
  const images = [data.cover_image, ...data.gallery ?? [], ...data.catalog?.images ?? []];
  return [...new Set(images.flatMap(image => image?.id ?? []))];
}

export function entryTitle(data: ItemData, language: Language) {
  return (language === 'en' ? data.name_en : language === 'zh' ? data.name_zh : null) || data.title;
}

export function entryDescription(data: ItemData, language: Language) {
  return (language === 'en' ? data.description_en : language === 'zh' ? data.description_zh : null) || data.description;
}

export function letterLocked(entry: Entry, today?: string) {
  return entry.kind === 'letters' && Boolean(entry.data.target_date && (!today || today < entry.data.target_date));
}

function searchRank(entry: Entry, needle: string, locked: boolean) {
  const { data } = entry;
  const titles = [data.title, data.name_en, data.name_zh].map(value => value?.toLowerCase());
  if (titles.includes(needle)) return 0;
  if (titles.some(title => title?.startsWith(needle))) return 1;
  if (titles.some(title => title?.includes(needle))) return 2;
  if (locked) return -1;
  const fields = [data.country_or_region, data.country_code, data.capital, data.places_text,
    data.province, data.group, data.category, data.description, data.description_en, data.description_zh,
    data.notes, data.body, data.translation_en, data.translation_zh];
  return fields.some(value => value?.toLowerCase().includes(needle)) ? 3 : -1;
}

export function matchesEntry(entry: Entry, needle: string, today?: string) {
  return searchRank(entry, needle.toLowerCase(), letterLocked(entry, today)) >= 0;
}

// Rank every match before pagination so a later title cannot be buried under earlier notes.
export function searchAtlas(entries: Entry[], query: string, today: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const buckets: Entry[][] = [[], [], [], []];
  for (const entry of entries) {
    if (entry.kind === 'profile' || entry.kind === 'settings') continue;
    const rank = searchRank(entry, needle, letterLocked(entry, today));
    if (rank >= 0) buckets[rank].push(entry);
  }
  return buckets.flat();
}

export function travelTotals(entries: Entry[]) {
  const destinations = entries.filter(entry => entry.kind === 'international' || entry.kind === 'indonesia');
  const visited = destinations.filter(entry => entry.data.visit_status === 'visited').length;
  const notVisited = destinations.filter(entry => entry.data.visit_status === 'not_visited').length;
  return { total: destinations.length, visited, notVisited, unknown: destinations.length - visited - notVisited };
}

export function jakartaDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Jakarta' }).formatToParts(now);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}

export function currentAge(birth: string | null | undefined, today: string) {
  if (!birth || birth > today) return null;
  return Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - Number(today.slice(5) < birth.slice(5));
}

export function activeChapter(entries: Entry[], today: string) {
  return entries.find(({ kind, data }) => kind === 'chapter' && data.start_date! <= today && today < data.end_date_exclusive!);
}

export function savingsProgress(price?: number | null, saved?: number | null) {
  if (price == null || price <= 0 || saved == null) return null;
  return Math.min(100, Math.round((saved / price) * 100));
}

export function entryProgress(data: ItemData, kind: Kind) {
  if (kind === 'wishlist') return savingsProgress(data.price_idr, data.saved_idr);
  if (data.status === 'completed') return 100;
  if (data.progress != null) return data.progress;
  const checklist = data.checklist ?? [];
  return checklist.length ? Math.round(checklist.filter(item => item.done).length / checklist.length * 100) : null;
}

export function budgetTotals(entries: Entry[], kind: 'wishlist' | 'international' | 'indonesia') {
  const rows = entries.filter(entry => entry.kind === kind);
  const costs = rows.flatMap(({ data }) => (kind === 'wishlist' ? data.price_idr : data.budget_idr) ?? []);
  const savings = rows.flatMap(({ data }) => data.saved_idr ?? []);
  return {
    cost: costs.length ? costs.reduce((sum, value) => sum + BigInt(value), 0n) : null,
    saved: savings.length ? savings.reduce((sum, value) => sum + BigInt(value), 0n) : null,
    costs: costs.length, savings: savings.length,
  };
}
