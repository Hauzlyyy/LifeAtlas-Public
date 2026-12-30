'use client';

import { useRef, useState, type PointerEvent } from 'react';
import { motion } from 'motion/react';
import { ArrowDown, ArrowUp, ArrowUpRight, Columns3, Expand, GripVertical, Heart, Images, LayoutGrid, List, Plus, Search, SlidersHorizontal } from 'lucide-react';
import type { DestinationMedia } from '@/lib/destination-media';
import type { Translate } from '@/lib/i18n';
import { entryProgress, entryTitle, matchesEntry, priorities, statuses, type Entry, type Kind, type Language } from '@/lib/model';
import { entrance } from '@/lib/motion';
import { money, type PlanningKind } from './atlas-data';
import { StatusChip } from './catalog';
import { DestinationFeatureCredit, DestinationPicture, PhotoLightbox, catalogDetails, destinationPhotos, type Photo } from './destination-photos';
import { Modal } from './editor';
import { Button } from './ui';

export function planningPhotos(entry: Entry, entries: Entry[], lang: Language, media: DestinationMedia) {
  const own = destinationPhotos(entry, lang, media);
  if (entry.kind !== 'vision' || own.length) return own;
  const linked = entries.filter(candidate => entry.related.includes(candidate.id) && candidate.kind !== 'letters')
    .flatMap(candidate => destinationPhotos(candidate, lang, media));
  return [...new Map(linked.map(photo => [photo.src, photo])).values()];
}

const views = [['grid', 'gridView', LayoutGrid], ['list', 'listView', List], ['gallery', 'gallery', Images], ['bento', 'bentoView', Columns3]] as const;
type View = typeof views[number][0];
const initialFilters = { query: '', category: '', priority: '', desire: '', status: '', age: '', year: '' };
type Drag = { id: string; pointer: number; x: number; y: number };
const targetYear = (entry: Entry) => entry.data.target_year ?? entry.data.target_date?.slice(0, 4);

export function PlanningCatalog({ kind, entries, all, media, t, lang, reduced, open, add, busy, favorites, favorite, reorder, choosePhoto }: {
  kind: PlanningKind; entries: Entry[]; all: Entry[]; media: DestinationMedia; t: Translate; lang: Language; reduced: boolean;
  open: (entry: Entry) => void; add: (kind: Kind) => void; busy: boolean;
  favorites: string[]; favorite: (id: string) => void; reorder: (from: string, onto: string) => void; choosePhoto: () => void;
}) {
  const board = kind === 'vision';
  const wish = kind === 'wishlist';
  const [view, setView] = useState<View>(board ? 'bento' : 'grid');
  const [filters, setFilters] = useState(initialFilters);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [visible, setVisible] = useState(18);
  const [preview, setPreview] = useState<Entry>();
  const [hover, setHover] = useState<{ source: string; target?: string }>();
  const drag = useRef<Drag | null>(null);
  const previewTrigger = useRef<HTMLButtonElement>(null);
  const gallery = useRef<HTMLDivElement>(null);
  const selected = new Set(favorites);
  const categoryOf = (entry: Entry) => {
    const theme = catalogDetails(entry, media)?.theme;
    return entry.data.category ?? entry.data.group ?? (theme ? t(`theme_${theme}`) : null);
  };
  const photos = new Map(entries.map(entry => [entry.id, planningPhotos(entry, all, lang, media)]));
  const featured = entries.find(entry => photos.get(entry.id)?.length) ?? entries[0];
  const hero = featured && photos.get(featured.id)?.[0];
  const categories = [...new Set(entries.map(categoryOf).filter((value): value is string => Boolean(value)))].sort();
  const ages = [...new Set(entries.flatMap(entry => entry.data.target_age == null ? [] : [entry.data.target_age]))].sort((a, b) => a - b);
  const years = [...new Set(entries.flatMap(entry => targetYear(entry) == null ? [] : [String(targetYear(entry))]))].sort();
  const query = filters.query.trim().toLocaleLowerCase();
  const filtered = entries.filter(entry => (!query || matchesEntry(entry, query)) &&
    (!filters.category || categoryOf(entry) === filters.category) && (!filters.status || entry.data.status === filters.status) &&
    (!filters.priority || entry.data.priority === filters.priority) && (!filters.desire || entry.data.desire === filters.desire) &&
    (!filters.age || String(entry.data.target_age) === filters.age) && (!filters.year || String(targetYear(entry)) === filters.year) &&
    (!onlyFavorites || selected.has(entry.id)));
  const selection = filtered.slice(0, visible);
  const update = (key: keyof typeof initialFilters, value: string) => { setFilters(current => ({ ...current, [key]: value })); setVisible(18); };
  const choice = (key: keyof typeof initialFilters, label: string, empty: string, choices: [string, string][]) =>
    <select aria-label={label} value={filters[key]} onChange={event => update(key, event.target.value)}>
      <option value="">{empty}</option>{choices.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>;
  const number = new Intl.NumberFormat(lang);
  const closePreview = () => { setPreview(undefined); requestAnimationFrame(() => previewTrigger.current?.focus()); };
  const visionText = (entry: Entry) => entry.data.body || entry.data.notes || all.find(item =>
    item.kind === 'quotes' && entry.related.includes(item.id))?.data.body;

  function pointerTarget(event: PointerEvent<HTMLButtonElement>) {
    const card = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-planning-card]');
    return card && gallery.current?.contains(card) ? card.dataset.planningCard : undefined;
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (busy || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id, pointer: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId || Math.hypot(event.clientX - active.x, event.clientY - active.y) < 7) return;
    const target = pointerTarget(event);
    setHover({ source: active.id, target: target === active.id ? undefined : target });
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>, commit = false) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const target = commit && Math.hypot(event.clientX - active.x, event.clientY - active.y) >= 7 ? pointerTarget(event) : undefined;
    drag.current = null;
    setHover(undefined);
    if (target && target !== active.id) reorder(active.id, target);
  }

  function credit(photo: Photo | undefined) {
    const source = photo?.attribution;
    return source && <div className="destination-card-credit">
      {t('referencePhoto')} · <a href={source.source} target="_blank" rel="noreferrer">{source.credit}</a> · <a href={source.license_url} target="_blank" rel="noreferrer">{source.license}</a>
    </div>;
  }

  return <div className="destination-page planning-page">
    <section className={`destination-hero planning-hero${hero ? '' : ' planning-hero-empty'}`}>
      {hero && <DestinationPicture photo={hero} t={t} large eager />}
      <div className="destination-hero-copy"><h1>{t(kind)}</h1>
        {featured && <div className="planning-hero-entry">
          <p>{entryTitle(featured.data, lang)}</p>
          <Button variant="icon" type="button" aria-label={t('openFeatured')} onClick={() => open(featured)}><ArrowUpRight size={18} /></Button>
        </div>}
      </div>
      <Button className="destination-add" type="button" onClick={() => add(kind)}><Plus size={16} />{t('add')}</Button>
      <DestinationFeatureCredit photo={hero} t={t} />
    </section>
    <dl className="destination-stats planning-stats">
      <div><dt>{t(kind)}</dt><dd>{number.format(entries.length)}</dd></div>
      <div><dt>{t('withPhotos')}</dt><dd>{number.format(entries.filter(entry => photos.get(entry.id)?.length).length)}</dd></div>
      {!board && <div><dt>{t('completed')}</dt><dd>{number.format(entries.filter(entry => entry.data.status === 'completed').length)}</dd></div>}
      {wish && <div><dt>{t('favorites')}</dt><dd>{number.format(entries.filter(entry => selected.has(entry.id)).length)}</dd></div>}
    </dl>
    <section className="destination-library">
      <div className="destination-library-heading"><h2>{t('plannerCollection')}</h2>
        <div className="destination-switcher" role="group" aria-label={t('destinationViews')}>
          {views.filter(([value]) => board ? value !== 'grid' : value !== 'bento').map(([value, label, Icon]) =>
            <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}><Icon size={16} aria-hidden="true" />{t(label)}</button>)}
        </div>
      </div>
      <div className="destination-filters">
        <label className="destination-search"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label={t('search')} placeholder={t('search')} value={filters.query} onChange={event => update('query', event.target.value)} />
        </label>
        <button type="button" className="destination-filter-toggle" aria-controls="planning-filter-options" aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal size={16} aria-hidden="true" />{t('planningFilters')}</button>
        <div className="destination-filter-options" id="planning-filter-options" data-expanded={showFilters}>
          {choice('category', t('category'), t('allGroups'), categories.map(value => [value, value]))}
          {choice('age', t('target_age'), t('allAges'), ages.map(age => [String(age), number.format(age)]))}
          {board ? choice('year', t('target_year'), t('allYears'), years.map(year => [year, year])) : <>
            {choice('status', t('status'), t('allStatuses'), statuses.filter(value => value !== 'reported').map(value => [value, t(value)]))}
            {choice('priority', t('priority'), t('allPriorities'), priorities.map(value => [value, t(value)]))}
            {wish && choice('desire', t('desire'), t('allDesires'), priorities.map(value => [value, t(value)]))}
          </>}
        </div>
        {wish && <div className="destination-filter-footer"><button type="button" className="destination-favorites-filter" aria-pressed={onlyFavorites}
          onClick={() => { setOnlyFavorites(!onlyFavorites); setVisible(18); }}><Heart size={15} aria-hidden="true" />{t('favorites')}</button></div>}
      </div>
      {selection.length === 0 ? <div className="empty-state"><Images size={30} /><p>{t(entries.length ? 'noMatch' : board ? 'noVisionYet' : 'empty')}</p>
        {board && !entries.length && <Button type="button" variant="secondary" onClick={choosePhoto}><Images size={16} />{t('chooseCatalogPhoto')}</Button>}
      </div> :
        <div ref={gallery} className={`destination-results destination-results-${view} planning-results`}>
          {selection.map((entry, index) => {
            const photo = photos.get(entry.id)?.[0];
            const title = entryTitle(entry.data, lang);
            const progress = entryProgress(entry.data, kind);
            const isFavorite = selected.has(entry.id);
            return <motion.article key={entry.id} data-planning-card={entry.id}
              className={`destination-card planning-card${hover?.target === entry.id ? ' drag-target' : ''}${hover?.source === entry.id ? ' dragging' : ''}`}
              layout={!reduced && view !== 'gallery' ? 'position' : false}
              {...entrance(index, reduced, true)}>
              <button className="destination-card-open" type="button" aria-label={title} onClick={() => open(entry)}>
                {(!board || photo) && <DestinationPicture photo={photo} t={t} />}
                <div className="destination-card-copy">
                  {categoryOf(entry) && <div className="destination-card-place">{categoryOf(entry)}</div>}
                  <h3>{title}</h3>
                  {board && visionText(entry) && <p className="line-clamp-3">{visionText(entry)}</p>}
                  <div className="planning-card-meta">
                    {!board && <StatusChip status={entry.data.status} t={t} />}
                    {entry.data.target_age != null && <span>{t('target_age')} {number.format(entry.data.target_age)}</span>}
                    {board && targetYear(entry) && <span>{targetYear(entry)}</span>}
                    {!board && entry.data.priority && <span>{t('priority')} · {t(entry.data.priority)}</span>}
                    {wish && entry.data.desire && <span>{t('desire')} · {t(entry.data.desire)}</span>}
                    {wish && entry.data.price_idr != null && <span>{money(entry.data.price_idr, lang, t)}</span>}
                  </div>
                  {!board && progress != null && <div className="planning-progress" role="progressbar" aria-label={t('progressLabel')} aria-valuenow={progress}>
                    <motion.span initial={reduced ? false : { scaleX: 0 }} whileInView={{ scaleX: progress / 100 }} viewport={{ once: true }}
                      style={reduced ? { scaleX: progress / 100 } : undefined} /><small>{progress}%</small>
                  </div>}
                </div>
              </button>
              {wish && <button type="button" className="destination-heart" disabled={busy} aria-pressed={isFavorite}
                aria-label={`${t('toggleFavorite')} · ${title}`} onClick={() => favorite(entry.id)}><Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} /></button>}
              {credit(photo)}
              {board && <div className="planning-card-controls">
                <Button className="planning-drag" type="button" variant="icon" aria-label={t('dragCard')} disabled={busy || selection.length < 2}
                  onPointerDown={event => startDrag(event, entry.id)} onPointerMove={moveDrag} onPointerUp={event => endDrag(event, true)}
                  onPointerCancel={event => endDrag(event)} onLostPointerCapture={event => endDrag(event)}><GripVertical size={17} /></Button>
                <Button type="button" variant="icon" aria-label={t('earlier')} disabled={busy || index === 0}
                  onClick={() => reorder(entry.id, selection[index - 1].id)}><ArrowUp size={16} /></Button>
                <Button type="button" variant="icon" aria-label={t('later')} disabled={busy || index + 1 >= selection.length}
                  onClick={() => reorder(entry.id, selection[index + 1].id)}><ArrowDown size={16} /></Button>
                <Button className="planning-expand" type="button" variant="icon" aria-label={t('fullPreview')}
                  onClick={event => { previewTrigger.current = event.currentTarget; setPreview(entry); }}><Expand size={17} /></Button>
              </div>}
            </motion.article>;
          })}
        </div>}
      {filtered.length > visible && <div className="more-row"><Button type="button" variant="secondary" onClick={() => setVisible(visible + 18)}>
        {t('showMore')} · {number.format(filtered.length - visible)}</Button></div>}
    </section>
    {preview && ((photos.get(preview.id)?.length ?? 0) > 0
      ? <PhotoLightbox photos={photos.get(preview.id)!} title={entryTitle(preview.data, lang)} t={t} close={closePreview} />
      : <Modal className="destination-lightbox planning-text-preview" overlayClassName="destination-lightbox-overlay"
        title={entryTitle(preview.data, lang)} t={t} close={closePreview}><p className="preserved">{visionText(preview)}</p></Modal>)}
  </div>;
}
