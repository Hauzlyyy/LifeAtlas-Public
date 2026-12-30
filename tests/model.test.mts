import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activeChapter, budgetTotals, currentAge, entryDescription, entryProgress, entrySchema, entryTitle, jakartaDate,
  matchesEntry, searchAtlas, savingsProgress, travelTotals, type Entry,
} from '../lib/model.ts';
import { normalizeSeed, seedCounts, seedWithNepal } from '../lib/seed.ts';
import { demoSeed } from '../lib/demo-seed.ts';
import { catalogVersion, isNepal, nepalId, updateStoredCatalog } from '../lib/catalog-update.ts';
import { destinationContinent } from '../lib/geography.ts';

test('search ranks titles across all results and ignores settings and profile details', () => {
  const entries: Entry[] = Array.from({ length: 25 }, (_, i) => ({
    id: 'note-' + i, kind: 'journal', data: { title: 'Log', status: 'unconfirmed', body: 'Nepal' }, related: [],
  }));
  for (const [id, title] of [['inside', 'Ke Nepal'], ['prefix', 'Nepal 2030'], ['exact', 'Nepal']]) {
    entries.push({ ...entries[0], id, data: { title, status: 'planned' } });
  }
  entries.push({ ...entries[0], id: 'profile', kind: 'profile' }, { ...entries[0], id: 'settings', kind: 'settings' });
  const results = searchAtlas(entries, '  NEpal ', '2026-01-01');
  assert.equal(results.length, 28);
  assert.deepEqual(results.slice(0, 4).map(item => item.id), ['exact', 'prefix', 'inside', 'note-0']);
  assert.deepEqual(searchAtlas(entries, '  ', '2026-01-01'), []);
});

test('future letters expose only their title to search until the opening date', () => {
  const letter: Entry = { id: 'future', kind: 'letters', related: [], data: {
    title: 'Dear me', status: 'planned', target_date: '2030-02-01', notes: 'private', body: 'surprise', translation_zh: '秘密',
  } };
  assert.equal(matchesEntry(letter, 'dear', '2030-01-31'), true);
  for (const query of ['private', 'surprise', '秘密']) {
    assert.equal(matchesEntry(letter, query), false);
    assert.equal(searchAtlas([letter], query, '2030-01-31').length, 0);
    assert.equal(searchAtlas([letter], query, '2030-02-01').length, 1);
  }
});

test('synthetic seed normalizes without changing IDs, quotes or category counts', () => {
  const source = demoSeed;
  const entries = normalizeSeed(source);
  const chapters = entries.filter(entry => entry.kind === 'chapter');
  assert.equal(new Set(entries.map(entry => entry.id)).size, entries.length);
  assert.equal(seedCounts(entries).international, 3);
  assert.equal(seedCounts(entries).timeline, 4);
  assert.ok(entries.some(entry => entry.id === source.destinations_international[0].id));
  assert.equal(entries.find(entry => entry.kind === 'international' && entry.data.country_or_region === 'Skotlandia')?.data.region_type, 'region');
  assert.equal(entries.filter(entry => entry.kind === 'quotes').every((entry, index) => entry.data.body === source.quotes[index]), true);
  assert.equal(entries.filter(entry => entry.kind === 'achievements' && entry.data.status === 'reported').length, 1);
  assert.equal(entries.filter(entry => entry.data.status === 'completed').length, 0);
  assert.equal(chapters.length, 2);
  for (const chapter of source.age_chapters) assert.equal(entries.filter(entry => entry.kind === 'timeline' && entry.data.chapter_id === chapter.id).length, chapter.items.length);
});

test('Jakarta birthday switches at midnight and timeline intervals are half-open', () => {
  const before = jakartaDate(new Date('2026-03-19T16:59:59Z'));
  const after = jakartaDate(new Date('2026-03-19T17:00:00Z'));
  assert.equal(before, '2026-03-19');
  assert.equal(after, '2026-03-20');
  assert.equal(currentAge(demoSeed.profile.birth_date as string, before), 25);
  assert.equal(currentAge(demoSeed.profile.birth_date as string, after), 26);
  assert.equal(currentAge(null, after), null);
  const entries = normalizeSeed(demoSeed);
  assert.equal(activeChapter(entries, before)?.data.age, 25);
  assert.equal(activeChapter(entries, after)?.data.age, 26);
  assert.equal(activeChapter(entries, '2027-03-20'), undefined);
});

test('catalog upgrade adds Nepal once while preserving edits, deletion and existing country IDs', () => {
  const legacy = { ...demoSeed, destinations_international: demoSeed.destinations_international.filter(item => !isNepal(item)) };
  const before = normalizeSeed(legacy);
  const state = { entries: before, seed_metadata: { schema_version: 1 }, catalog_version: 0 };
  const updated = updateStoredCatalog(state, '2026-03-20T00:00:00.000Z');
  assert.equal(updated.catalog_version, catalogVersion);
  assert.deepEqual(updated.entries.slice(0, -1), before);
  assert.equal(updated.entries.length, before.length + 1);
  assert.equal(updateStoredCatalog(updated, '2026-04-20T00:00:00.000Z'), updated);
  const afterDeletion = { ...updated, entries: before };
  assert.equal(updateStoredCatalog(afterDeletion, '2026-04-20T00:00:00.000Z'), afterDeletion);
  const manual = { ...updated.entries.at(-1)!, id: 'manual-np', data: { ...updated.entries.at(-1)!.data, notes: 'Custom entry' } };
  assert.deepEqual(updateStoredCatalog({ ...state, entries: [...before, manual] }, '2026-04-20T00:00:00.000Z').entries.at(-1), manual);
  const patched = seedWithNepal(legacy);
  assert.equal(seedWithNepal(patched), patched);
  assert.equal(patched.destinations_international.filter(isNepal).length, 1);
});

test('Nepal has a sourced capital pin, localized names and explicit visit status', () => {
  const entries = normalizeSeed(demoSeed);
  const nepal = entries.find(entry => entry.id === nepalId)!;
  assert.equal(nepal.data.country_code, 'NP');
  assert.equal(destinationContinent(nepal), 'asia');
  assert.equal(destinationContinent(entries.find(entry => entry.id === 'demo-scotland')!), 'europe');
  assert.equal(nepal.data.coordinate_label, 'Kathmandu');
  assert.match(nepal.data.coordinate_source ?? '', /ungegn\.un\.org/);
  assert.equal(nepal.data.target_year, null);
  assert.equal(nepal.data.saved_idr, null);
  assert.equal(entryTitle(nepal.data, 'zh'), '尼泊尔');
  assert.match(entryDescription(nepal.data, 'en') ?? '', /Phewa Lake/);
  assert.equal(matchesEntry(nepal, 'annapurna'), true);
  assert.equal(matchesEntry(nepal, '尼泊尔'), true);
  assert.deepEqual(travelTotals(entries), { total: 4, visited: 0, notVisited: 1, unknown: 3 });
});

test('unknown values and savings respect entered amounts, numeric limits and category boundaries', () => {
  assert.equal(savingsProgress(null, 0), null);
  assert.equal(savingsProgress(0, 50), null);
  assert.equal(savingsProgress(100, null), null);
  assert.equal(savingsProgress(100, 0), 0);
  assert.equal(savingsProgress(100, 25), 25);
  assert.equal(savingsProgress(100, 200), 100);
  const make = (id: string, kind: Entry['kind'], price: number | null, saved: number | null) =>
    entrySchema.parse({ id, kind, data: { title: 'Test', status: 'planned', price_idr: price, saved_idr: saved } });
  const wishlist = make('test-1', 'wishlist', 100, 25);
  assert.equal(entryProgress(wishlist.data, 'wishlist'), 25);
  assert.equal(budgetTotals([wishlist, make('test-2', 'indonesia', null, 75)], 'wishlist').saved, 25n);
  assert.deepEqual(budgetTotals([make('test-3', 'wishlist', null, null)], 'wishlist'), { cost: null, saved: null, costs: 0, savings: 0 });
  for (const bad of [-1, 2.5, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => make('bad', 'wishlist', bad, 0));
});

test('entry validation requires coordinate sources and rejects unsafe URLs', () => {
  const data = { title: 'Test', status: 'unconfirmed', latitude: -8, longitude: 112 };
  const entry = { id: 'test', kind: 'indonesia', data };
  assert.equal(entrySchema.safeParse(entry).success, false);
  assert.equal(entrySchema.safeParse({ ...entry, data: { ...data, coordinate_source: 'https://example.com/map' } }).success, true);
  assert.equal(entrySchema.safeParse({ ...entry, data: { ...data, coordinate_source: 'javascript:alert(1)' } }).success, false);
  assert.equal(entrySchema.safeParse({ ...entry, related: ['test'] }).success, false);
});
