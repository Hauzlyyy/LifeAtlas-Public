import { nepalPhotos } from './landscapes.ts';
import { entrySchema, type Entry } from './model.ts';

export const catalogVersion = 1;
export const nepalId = 'int-032';

export const nepalData = {
  title: 'Nepal', name_en: 'Nepal', name_zh: '尼泊尔', country_or_region: 'Nepal',
  country_code: 'NP', flag: '🇳🇵', region_type: 'country', continent: 'asia', capital: 'Kathmandu',
  places_text: 'Kathmandu, Pokhara, Everest Base Camp, Annapurna, Nagarkot, Lumbini',
  activities: 'Trekking, menikmati pemandangan Pegunungan Himalaya, mengunjungi tempat bersejarah, dan fotografi alam.',
  status: 'unconfirmed', visit_status: 'not_visited',
  target_age: null, target_year: null, target_date: null, budget_idr: null, saved_idr: null, priority: null, cover_image: null,
  latitude: 27.70877, longitude: 85.32716, coordinate_label: 'Kathmandu',
  coordinate_source: 'https://ungegn.un.org/dashboard/cities/details?crM49=524&id=101',
  description: 'Mulai dari kuil dan alun-alun bersejarah Kathmandu, lalu singgah di tepi Danau Phewa di Pokhara untuk melihat Annapurna. Nagarkot menawarkan pemandangan Himalaya saat fajar, Everest Base Camp memberi tujuan bagi perjalanan kaki di dataran tinggi, dan Lumbini mengajakmu mengenal sejarah Buddha.',
  description_en: 'Start at Kathmandu’s historic temples and squares, then watch the Annapurna range from the shore of Phewa Lake in Pokhara. Nagarkot offers Himalayan views at dawn, Everest Base Camp is a destination for high-altitude trekking, and Lumbini offers a closer look at Buddhist history.',
  description_zh: '从加德满都的古老寺庙和广场出发，到博卡拉的费瓦湖畔眺望安纳普尔纳群山。在纳加阔特看喜马拉雅山的晨光，踏上前往珠穆朗玛峰大本营的高海拔徒步路线，再到蓝毗尼探访佛教历史。',
  reference_images: nepalPhotos,
};

export function isNepal(item: { country_code?: unknown; country_or_region?: unknown; title?: unknown; label?: unknown }) {
  return item.country_code === 'NP' || [item.country_or_region, item.title, item.label].some(value =>
    typeof value === 'string' && ['nepal', '尼泊尔'].includes(value.replace(/^🇳🇵\s*/, '').trim().toLowerCase()));
}

export function updateStoredCatalog<T extends { entries: Entry[]; seed_metadata: unknown; catalog_version?: number }>(state: T, now: string): T {
  if ((state.catalog_version ?? 0) >= catalogVersion) return state;
  const seen = state.entries.some(entry => entry.kind === 'international' && isNepal(entry.data));
  const entries = state.seed_metadata && !seen ? [...state.entries, entrySchema.parse({
    id: nepalId, kind: 'international', data: nepalData, updatedAt: now,
  })] : state.entries;
  if (new Set(entries.map(entry => entry.id)).size !== entries.length) throw new Error('Catalog migration would duplicate an entry ID');
  return { ...state, entries, catalog_version: catalogVersion };
}
