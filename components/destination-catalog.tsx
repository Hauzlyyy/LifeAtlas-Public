'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, ChevronDown, Globe2, Heart, Images, LayoutGrid, List, Map as MapIcon, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { destinationContinent, destinationCountry, destinationIsland, destinationTitle, highlightKey } from '@/lib/geography';
import type { DestinationMedia } from '@/lib/destination-media';
import type { Translate } from '@/lib/i18n';
import { matchesEntry, priorities, statuses, travelTotals, visitStatuses, type CatalogKind, type Entry, type Language, type TravelRoute } from '@/lib/model';
import { travelRouteGeometry, type Coordinate } from '@/lib/travel-routes';
import { isDestination } from './atlas-data';
import { DestinationFeatureCredit, DestinationPicture, destinationPhotos, mappedDestination } from './destination-photos';
import { Button } from './ui';
import { TravelRoutes } from './travel-routes';

const DestinationMap = dynamic(() => import('./destination-map'), { ssr: false });
const firstPage = 18;
const emptyFilters = { search: '', country: '', continent: '', province: '', island: '', status: '', visit: '', priority: '', age: '', sort: 'default' };
type View = 'grid' | 'list' | 'gallery' | 'map' | 'globe';
const views = [
  ['grid', 'gridView', LayoutGrid], ['list', 'listView', List],
  ['gallery', 'gallery', Images], ['map', 'map', MapIcon], ['globe', 'globe', Globe2],
] as const;

type Props = {
  entries: Entry[]; media: DestinationMedia; t: Translate; lang: Language; reduced: boolean;
  initialKind?: CatalogKind; mapStyle: string | null; open: (entry: Entry) => void; add: () => void;
  favoriteIds: string[]; favoriteBusy: boolean; toggleFavorite: (id: string) => void;
  explorer?: { routes: TravelRoute[]; save: (routes: TravelRoute[]) => Promise<boolean> };
};

const locale = (lang: Language) => ({ id: 'id-ID', en: 'en', zh: 'zh-Hans' }[lang]);
const place = (entry: Entry, t: Translate) => {
  const continent = destinationContinent(entry);
  return entry.data.province ?? (continent ? t(continent) : destinationCountry(entry));
};

export function DestinationCatalog({
  entries, media, t, lang, reduced, initialKind, mapStyle, open, add, favoriteIds, favoriteBusy, toggleFavorite, explorer,
}: Props) {
  const [kind, setKind] = useState(initialKind && isDestination(initialKind) ? initialKind : '');
  const [view, setView] = useState<View>(explorer ? 'map' : 'grid');
  const [indonesiaMode, setIndonesiaMode] = useState(false);
  const [routeId, setRouteId] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [visible, setVisible] = useState(firstPage);
  const favoriteSet = new Set(favoriteIds);
  const places = entries.filter(entry => isDestination(entry.kind));
  const inCategory = places.filter(entry => indonesiaMode ? entry.kind === 'indonesia' : !kind || entry.kind === kind);
  const countries = new Map<string, string>();
  for (const entry of inCategory) {
    const country = destinationCountry(entry);
    if (country) countries.set(country, entry.kind === 'indonesia' ? t('indonesia') : destinationTitle(entry, lang));
  }
  const continents = [...new Set(inCategory.map(destinationContinent).filter(value => value !== undefined))];
  const provinces = [...new Set(inCategory.flatMap(entry => entry.data.province ? [entry.data.province] : []))].sort();
  const islands = [...new Set(inCategory.map(destinationIsland).filter(value => value !== undefined))];
  const ages = [...new Set(inCategory.flatMap(entry => entry.data.target_age != null ? [entry.data.target_age] : []))].sort((a, b) => a - b);
  const pictures = new Map(places.map(entry => [entry.id, destinationPhotos(entry, lang, media)]));
  const featured = places.find(entry => entry.kind === 'indonesia' && /\bbromo\b/i.test(entry.data.title) && pictures.get(entry.id)?.length)
    ?? places.find(entry => entry.data.country_code === 'NP' && pictures.get(entry.id)?.length)
    ?? places.find(entry => pictures.get(entry.id)?.length) ?? places[0];
  const cover = featured ? pictures.get(featured.id)?.[0] : undefined;
  const matching = inCategory.filter(entry =>
    (!filters.search.trim() || matchesEntry(entry, filters.search.trim().toLocaleLowerCase(locale(lang)))) &&
    (!filters.country || destinationCountry(entry) === filters.country) &&
    (!filters.continent || destinationContinent(entry) === filters.continent) &&
    (!filters.province || entry.data.province === filters.province) &&
    (!filters.island || destinationIsland(entry) === filters.island) &&
    (!filters.status || entry.data.status === filters.status) &&
    (!filters.visit || entry.data.visit_status === filters.visit) &&
    (!filters.priority || entry.data.priority === filters.priority) &&
    (!filters.age || entry.data.target_age === Number(filters.age)) &&
    (!favoritesOnly || favoriteSet.has(entry.id)));
  if (filters.sort === 'name') matching.sort((a, b) => destinationTitle(a, lang).localeCompare(destinationTitle(b, lang), locale(lang)));
  if (filters.sort === 'age') matching.sort((a, b) => (a.data.target_age ?? 1000) - (b.data.target_age ?? 1000));
  if (filters.sort === 'priority') matching.sort((a, b) => priorities.indexOf(b.data.priority ?? 'low') - priorities.indexOf(a.data.priority ?? 'low') ||
    Number(Boolean(b.data.priority)) - Number(Boolean(a.data.priority)));
  if (filters.sort === 'default') matching.sort((a, b) => Number(Boolean(pictures.get(b.id)?.length)) - Number(Boolean(pictures.get(a.id)?.length)));
  const filter = (key: keyof typeof emptyFilters, value: string) => { setFilters(current => ({ ...current, [key]: value })); setVisible(firstPage); };
  const reset = () => { setFilters(emptyFilters); setFavoritesOnly(false); setVisible(firstPage); };
  const selector = (key: keyof typeof emptyFilters, label: string, placeholder: string, options: [string, string][]) =>
    <select aria-label={label} value={filters[key]} onChange={event => filter(key, event.target.value)}>
      <option value={key === 'sort' ? 'default' : ''}>{placeholder}</option>
      {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>;
  const format = new Intl.NumberFormat(locale(lang));
  const percent = new Intl.NumberFormat(locale(lang), { style: 'percent', maximumFractionDigits: 1 });
  const exploring = view === 'map' || view === 'globe';
  const projectionEntries = exploring ? matching.map(entry => mappedDestination(entry, media)) : [];
  const activeRoute = explorer?.routes.find(route => route.id === routeId);
  const coordinates = activeRoute && new Map(places.map(entry => {
    const { data } = mappedDestination(entry, media);
    const point: Coordinate | undefined = data.longitude != null && data.latitude != null && data.coordinate_source
      ? [data.longitude, data.latitude] : undefined;
    return [entry.id, point];
  }));
  const line = activeRoute && travelRouteGeometry(activeRoute.stops.map(id => coordinates?.get(id)));
  const totals = travelTotals(matching);
  const territories = new Set(matching.filter(entry => entry.kind === 'international').map(entry => highlightKey(entry) ?? destinationCountry(entry) ?? entry.id)).size;
  const distribution = (label: (entry: Entry) => string | undefined, subset = matching) => {
    const bins = new Map<string, number>();
    for (const entry of subset) {
      const value = label(entry) ?? t('unknown');
      bins.set(value, (bins.get(value) ?? 0) + 1);
    }
    return [...bins].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], locale(lang)));
  };
  const breakdown: [string, [string, number][]][] = explorer ? [
    [t('continent'), distribution(entry => { const continent = destinationContinent(entry); return continent && t(continent); })],
    [t('province'), distribution(entry => entry.data.province ?? undefined, matching.filter(entry => entry.kind === 'indonesia'))],
  ] : [];
  if (indonesiaMode) breakdown.push([t('island'), distribution(entry => { const island = destinationIsland(entry); return island && t(island); })]);

  function changeScope(next: boolean) {
    setIndonesiaMode(next);
    setKind('');
    reset();
  }

  return <div className="destination-page">
    <div className="destination-hero">
      <DestinationPicture photo={cover} t={t} large eager />
      <div className="destination-hero-copy">
        <h1>{t(explorer ? indonesiaMode ? 'indonesiaExplorer' : 'explorer' : 'destinations')}</h1>
        {featured && <div className="destination-hero-feature">
          <p>{t('featuredDestination')}</p>
          <h2>{destinationTitle(featured, lang)}</h2>
          {place(featured, t) && <span>{place(featured, t)}</span>}
          <button type="button" className="destination-feature-button" aria-label={t('openFeatured')} onClick={() => open(featured)}>
            <ArrowUpRight size={21} aria-hidden="true" />
          </button>
        </div>}
      </div>
      <Button className="destination-add" type="button" onClick={add}><Plus size={16} />{t('add')}</Button>
      <DestinationFeatureCredit photo={cover} t={t} />
    </div>
    {explorer && <div className="destination-switcher explorer-scope" role="group" aria-label={t('explorer')}>
      <button type="button" aria-pressed={!indonesiaMode} onClick={() => changeScope(false)}>{t('explorer')}</button>
      <button type="button" aria-pressed={indonesiaMode} onClick={() => changeScope(true)}>{t('indonesiaExplorer')}</button>
    </div>}
    <dl className="destination-stats">
      {explorer ? ([
        ['destinations', totals.total], ['countriesAndRegions', territories],
        ['indonesia', matching.filter(entry => entry.kind === 'indonesia').length],
        ['visited', totals.visited], ['not_visited', totals.notVisited],
        ['planned', matching.filter(entry => entry.data.status === 'planned').length],
        ['favorites', matching.filter(entry => favoriteSet.has(entry.id)).length],
        ['visitedShare', percent.format(totals.total ? totals.visited / totals.total : 0)],
      ] as const).map(([label, count]) => <div key={label}><dt>{t(label)}</dt><dd>{typeof count === 'number' ? format.format(count) : count}</dd></div>) :
      <>
      {([
        ['destinations', places.length],
        ['visited', places.filter(entry => entry.data.visit_status === 'visited').length],
        ['withPhotos', places.filter(entry => pictures.get(entry.id)?.length).length],
        ['favorites', places.filter(entry => favoriteSet.has(entry.id)).length],
      ] as const).map(([label, count]) => <div key={label}><dt>{t(label)}</dt><dd>{format.format(count)}</dd></div>)}
      </>}
    </dl>
    <section className="destination-library">
      <div className="destination-library-heading">
        <h2>{t(explorer ? 'mapLocations' : 'destinationLibrary')}</h2>
        <div className="destination-switcher" role="group" aria-label={t('destinationViews')}>
          {views.filter(([value]) => !explorer || value === 'map' || value === 'globe').map(([value, label, Icon]) => <button type="button" key={value} aria-pressed={view === value}
            onClick={() => setView(value)}><Icon size={15} aria-hidden="true" />{t(label)}</button>)}
        </div>
      </div>
      <div className="destination-filters">
        <div className="destination-filter-row">
          {!indonesiaMode && <div className="destination-switcher" role="group" aria-label={t('category')}>
            {(['', 'international', 'indonesia'] as const).map(value => <button type="button" key={value}
              aria-pressed={kind === value} onClick={() => { setKind(value); reset(); }}>{t(value || 'all')}</button>)}
          </div>}
          <label className="destination-search"><Search size={17} aria-hidden="true" />
            <input type="search" aria-label={t('search')} placeholder={t('search')} value={filters.search}
              onChange={event => filter('search', event.target.value)} />
          </label>
        </div>
        <button type="button" className="destination-filter-toggle" aria-controls="destination-filter-options" aria-expanded={advanced}
          onClick={() => setAdvanced(!advanced)}><SlidersHorizontal size={16} aria-hidden="true" />{t('travelFilters')}</button>
        <div className="destination-filter-options" id="destination-filter-options" data-expanded={advanced}>
          {countries.size > 0 && selector('country', t('country_or_region'), t('anyCountry'), [...countries].sort((a, b) => a[1].localeCompare(b[1], locale(lang))))}
          {continents.length > 0 && selector('continent', t('continent'), t('allContinents'), continents.map(value => [value, t(value)]))}
          {provinces.length > 0 && selector('province', t('province'), t('allProvinces'), provinces.map(value => [value, value]))}
          {indonesiaMode && islands.length > 0 && selector('island', t('island'), t('allIslands'), islands.map(value => [value, t(value)]))}
          {selector('status', t('status'), t('allStatuses'), statuses.map(value => [value, t(value)]))}
          {selector('visit', t('visit_status'), t('allVisitStatuses'), visitStatuses.map(value => [value, t(value)]))}
          {selector('priority', t('priority'), t('allPriorities'), priorities.map(value => [value, t(value)]))}
          {selector('age', t('target_age'), t('allAges'), ages.map(value => [String(value), format.format(value)]))}
          {selector('sort', t('sortDestinations'), t('originalOrder'), [
            ['name', t('alphabetical')], ['age', t('ageAscending')], ['priority', t('priorityFirst')],
          ])}
        </div>
        <div className="destination-filter-footer">
          <span role="status">{format.format(matching.length)} · {t('matchingDestinations')}</span>
          <button type="button" aria-pressed={favoritesOnly} className="destination-favorites-filter"
            onClick={() => { setFavoritesOnly(!favoritesOnly); setVisible(firstPage); }}><Heart size={15} aria-hidden="true" />{t('favorites')}</button>
          {(favoritesOnly || Object.keys(emptyFilters).some(key => filters[key as keyof typeof emptyFilters] !== emptyFilters[key as keyof typeof emptyFilters])) &&
            <button type="button" className="text-link" onClick={reset}>{t('resetFilters')}</button>}
        </div>
      </div>
      {matching.length === 0 && !exploring ? <div className="empty-state"><Images size={32} strokeWidth={1.2} />
        <p>{t(places.length ? 'noMatch' : 'empty')}</p></div>
        : exploring ? <DestinationMap entries={projectionEntries} routeLine={line} indonesiaMode={indonesiaMode} expectedPreview={!!explorer}
          relatedEntries={entries} {...{ favoriteIds, favoriteBusy, toggleFavorite }}
          projection={view === 'globe' ? 'globe' : 'mercator'} previewPictures={pictures}
          mapStyle={explorer ? null : mapStyle}
          open={entry => { const original = entries.find(item => item.id === entry.id); if (original) open(original); }} {...{ t, lang, reduced }} />
        : <div className={`destination-results destination-results-${view}`}>
          <AnimatePresence mode="popLayout">
            {matching.slice(0, visible).map((entry, index) => {
              const selected = favoriteSet.has(entry.id);
              const label = destinationTitle(entry, lang);
              const region = place(entry, t);
              const flag = entry.data.flag ?? entry.data.title.match(/^\p{Regional_Indicator}{2}|^🏴/u)?.[0];
              const photo = pictures.get(entry.id)?.[0];
              return <motion.article className="destination-card" key={entry.id}
                layout={!reduced && view !== 'gallery' ? 'position' : false}
                initial={reduced ? false : { opacity: 0, y: 13 }}
                whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }}
                exit={reduced ? undefined : { opacity: 0, y: -5 }}
                transition={{ duration: reduced ? 0 : 0.32, delay: reduced ? 0 : Math.min(index * 0.022, 0.19) }}>
                <button type="button" className="destination-card-open" onClick={() => open(entry)} aria-label={label}>
                  <DestinationPicture photo={photo} t={t} />
                  <div className="destination-card-copy">
                    <div className="destination-card-place">{flag && <span aria-hidden="true">{flag}</span>}{region}<ArrowUpRight size={16} aria-hidden="true" /></div>
                    <h3>{label}</h3>
                    <div className="destination-card-meta">
                      <span>{t(entry.data.visit_status ?? entry.data.status)}</span>
                      {entry.data.target_age != null && <span>{t('target_age')} {format.format(entry.data.target_age)}</span>}
                      {entry.data.priority && <span>{t(entry.data.priority)}</span>}
                    </div>
                  </div>
                </button>
                <button type="button" className="destination-heart" aria-pressed={selected} disabled={favoriteBusy}
                  aria-label={`${t('toggleFavorite')} · ${label}`} onClick={() => toggleFavorite(entry.id)}>
                  <Heart size={18} fill={selected ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
                {photo?.attribution && <figure className="destination-card-credit">
                  <figcaption><a href={photo.attribution.source} target="_blank" rel="noreferrer">{photo.attribution.credit}</a>
                    {' · '}<a href={photo.attribution.license_url} target="_blank" rel="noreferrer">{photo.attribution.license}</a></figcaption>
                </figure>}
              </motion.article>;
            })}
          </AnimatePresence>
        </div>}
      {!exploring && matching.length > visible && <div className="more-row"><Button variant="secondary" type="button"
        onClick={() => setVisible(visible + firstPage)}>{t('showMore')} · {format.format(matching.length - visible)}<ChevronDown size={16} /></Button></div>}
    </section>
    {explorer && <TravelRoutes routes={explorer.routes} places={places} active={activeRoute} select={setRouteId} save={explorer.save}
      busy={favoriteBusy} {...{ lang, t }} />}
    {explorer && <details className="panel-section explorer-distribution"><summary>{t('mapDistributions')}</summary>
      <div>{breakdown.map(([title, list]) => <section key={title}><h3>{title}</h3><dl>{list.map(([value, count]) =>
        <div key={value}><dt>{value}</dt><dd>{format.format(count)}</dd></div>)}</dl></section>)}</div>
    </details>}
  </div>;
}
