import { entrySchema, type Entry, type Kind } from './model.ts';
import { isNepal, nepalData, nepalId } from './catalog-update.ts';

type Raw = Record<string, unknown> & { id: string; title?: string };
type Group = { title: string; items: Raw[] };
type Chapter = Group & Raw;
export type Seed = {
  schema_version: number;
  project: Record<string, unknown>;
  source_note: string;
  profile: Record<string, unknown> & { full_name: string; career_aspirations: string[] };
  destinations_international: Raw[];
  destinations_indonesia: Raw[];
  life_goals: Raw[];
  wishlist: Raw[];
  experiences: Raw[];
  skill_groups: Group[];
  age_chapters: Chapter[];
  achievements: Raw[];
  other_wishes: Group[];
  quotes: string[];
};

export function seedWithNepal(seed: Seed): Seed {
  if (seed.destinations_international.some(isNepal)) return seed;
  return { ...seed, destinations_international: [...seed.destinations_international, { id: nepalId, label: nepalData.title, ...nepalData }] };
}

export function normalizeSeed(seed: Seed) {
  if (seed.schema_version !== 1 || seed.project.default_visibility !== 'private') throw new Error('Unsupported seed');
  const entries: Entry[] = [];
  const add = (kind: Kind, item: Raw, extra = {}) => {
    const { id, items, ...data } = item;
    void items;
    entries.push(entrySchema.parse({
      id, kind, data: { status: 'unconfirmed', ...data, title: data.title ?? data.label, ...extra },
    }));
  };
  const base: [Kind, Raw[]][] = [
    ['international', seed.destinations_international], ['indonesia', seed.destinations_indonesia],
    ['goals', seed.life_goals], ['wishlist', seed.wishlist], ['experiences', seed.experiences], ['achievements', seed.achievements],
  ];
  for (const [kind, items] of base) for (const item of items) {
    add(kind, item, kind === 'international' ? { region_type: item.region_type ?? (item.country_or_region === 'Skotlandia' ? 'region' : 'country') } : {});
  }
  for (const group of seed.skill_groups) for (const item of group.items) add('skills', item, { group: group.title });
  for (const group of seed.other_wishes) for (const item of group.items) add('wishes', item, { group: group.title });
  for (const chapter of seed.age_chapters) {
    add('chapter', chapter);
    for (const item of chapter.items) add('timeline', item, { chapter_id: chapter.id });
  }
  const { career_aspirations, avatar, ...profile } = seed.profile;
  add('profile', { id: 'profile', title: 'Profil', ...profile, cover_image: avatar });
  career_aspirations.forEach((title, index) => add('careers', { id: `career-${index + 1}`, title }));
  seed.quotes.forEach((body, index) => add('quotes', { id: `quote-${index + 1}`, title: `Kutipan ${index + 1}`, body }));
  if (new Set(entries.map(entry => entry.id)).size !== entries.length) throw new Error('Duplicate seed entry ID');
  return entries;
}

export function seedCounts(entries: Entry[]) {
  return entries.reduce<Partial<Record<Kind, number>>>((counts, entry) => {
    counts[entry.kind] = (counts[entry.kind] ?? 0) + 1;
    return counts;
  }, {});
}
