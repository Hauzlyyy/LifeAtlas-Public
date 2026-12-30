'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { motion } from 'motion/react';
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronDown, ImagePlus, Images, LayoutGrid, List, LockKeyhole, Map as MapIcon, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { entryProgress, entryTitle, matchesEntry, statuses, type CatalogKind, type Entry, type Language, type ReferenceImage, type Status } from '@/lib/model';
import { destinationContinent, destinationCountry } from '@/lib/geography';
import type { Translate } from '@/lib/i18n';
import { entrance } from '@/lib/motion';
import { art, displayDate, groupOf, icons, isDestination, money } from './atlas-data';
import { Button } from './ui';

const DestinationMap = dynamic(() => import('./destination-map'), { ssr: false });
export const illustratedKinds = ['international', 'indonesia', 'wishlist', 'experiences', 'achievements', 'vision'];

export function ReferenceCredit({ image }: { image: ReferenceImage }) {
  return <span className="photo-credit">
    <a href={image.source} target="_blank" rel="noreferrer">{image.credit}</a>
    {' · '}<a href={image.license_url} target="_blank" rel="noreferrer">{image.license}</a>
  </span>;
}

export function Photo({ entry, lang, t, full = false }: { entry: Entry; lang: Language; t: Translate; full?: boolean }) {
  const file = entry.data.cover_image ?? (entry.kind === 'achievements' ? entry.data.gallery?.[0] : undefined);
  const reference = entry.kind === 'achievements' ? undefined : entry.data.reference_images?.[0];
  const bromo = entry.kind === 'indonesia' && /\bbromo\b/i.test(entry.data.title);
  if (file || reference || bromo) {
    return <div className="entry-photo"><Image
      src={file ? `/api/media/${file.id}${full ? '' : '?thumb=1'}` : reference?.path ?? (full ? art.src : art.thumb)}
      alt={file?.alt ?? reference?.alt[lang] ?? art.alt[lang]} fill unoptimized={Boolean(file)}
      sizes={full ? '(max-width: 680px) 94vw, 670px' : '(max-width: 540px) 92vw, (max-width: 950px) 45vw, 28vw'} />
    </div>;
  }
  const Icon = icons[entry.kind];
  return <div className="entry-photo photo-placeholder"><Icon size={27} strokeWidth={1.1} /><span>{t('noPhoto')}</span></div>;
}

export function StatusChip({ status, t }: { status: Status; t: Translate }) {
  return <span className={`status-chip status-${status}`}><i />{t(status)}</span>;
}

export function EntryCard({ entry, t, lang, open, index, reduced, visionMove, locked, imageFrom, onEdit }: {
  entry: Entry; t: Translate; lang: Language; open: (entry: Entry) => void; index: number; reduced: boolean;
  visionMove?: { earlier?: () => void; later?: () => void }; locked?: boolean;
  imageFrom?: Entry;
  onEdit?: (entry: Entry) => void;
}) {
  const { data, kind } = entry;
  const group = groupOf(entry) ?? data.country_or_region;
  const Icon = icons[kind];
  const progress = entryProgress(data, kind);
  const visual = data.cover_image || illustratedKinds.includes(kind);
  return <motion.article className={`entry-card entry-card-${kind} ${visual ? 'entry-card-visual' : ''}`}
    {...entrance(index, reduced, true)}>
    <button type="button" className="entry-button" onClick={() => open(entry)}>
      {visual && <Photo entry={data.cover_image || !imageFrom ? entry : imageFrom} lang={lang} t={t} />}
      <div className="entry-body">
        <div className="entry-meta"><span>{data.flag ? <span>{data.flag}</span> : <Icon size={15} />}{group ?? t(kind)}</span><ArrowUpRight size={16} /></div>
        <h2>{entryTitle(data, lang)}</h2>
        {kind === 'quotes' && data.body && <p className="line-clamp-2">{data.body}</p>}
        {isDestination(kind) && data.places_text && <p className="line-clamp-2">{data.places_text}</p>}
        {kind === 'wishlist' && <p>{money(data.price_idr, lang, t)}</p>}
        {kind === 'skills' && data.target_proficiency && <p>{data.target_proficiency}</p>}
        {kind === 'skills' && (data.checklist?.length ?? 0) > 0 && <p>{data.checklist?.filter(item => item.done).length} / {data.checklist?.length} · {t('learningMilestones')}</p>}
        {kind === 'achievements' && (data.achieved_date || data.age != null) && <p>
          {[data.achieved_date && displayDate(data.achieved_date, lang), data.age != null && `${data.age} ${t('years')}`].filter(Boolean).join(' · ')}
        </p>}
        {kind === 'letters' && data.target_date && <p>{t(locked ? 'locked' : 'unlock')} · {displayDate(data.target_date, lang)}</p>}
        {kind === 'journal' && data.target_date && <p>{displayDate(data.target_date, lang)}</p>}
        {kind === 'journal' && data.body && <p className="line-clamp-2">{data.body}</p>}
        {['international', 'indonesia', 'wishlist', 'goals', 'experiences', 'skills', 'achievements', 'wishes', 'careers'].includes(kind) &&
          (isDestination(kind) && data.visit_status ? <span className="status-chip"><i />{t(data.visit_status)}</span> : <StatusChip status={data.status} t={t} />)}
        {progress != null && <div className="card-progress"><progress value={progress} max={100} aria-label={t('progressLabel')} /><small>{progress}%</small></div>}
      </div>
    </button>
    {kind === 'achievements' && onEdit && !data.cover_image && !data.gallery?.length && <div className="museum-card-actions">
      <Button type="button" variant="secondary" onClick={() => onEdit(entry)}><ImagePlus size={15} />{t('addDocumentation')}</Button>
    </div>}
    {visionMove && <div className="vision-controls">
      <Button variant="icon" type="button" aria-label={t('earlier')} disabled={!visionMove.earlier} onClick={visionMove.earlier}><ArrowUp size={16} /></Button>
      <Button variant="icon" type="button" aria-label={t('later')} disabled={!visionMove.later} onClick={visionMove.later}><ArrowDown size={16} /></Button>
    </div>}
  </motion.article>;
}

const pageSize = 18;

export function Catalog({ items, kinds, t, lang, open, create, reduced, initialKind, today, mapStyle, reorder, sources, onEdit }: {
  items: Entry[]; kinds: CatalogKind[]; t: Translate; lang: Language; open: (entry: Entry) => void;
  create: (kind: CatalogKind) => void; reduced: boolean; initialKind?: CatalogKind; today: string;
  mapStyle: string | null; reorder: (first: string, second: string) => void;
  sources: Entry[];
  onEdit?: (entry: Entry) => void;
}) {
  const [kind, setKind] = useState(initialKind ?? '');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [group, setGroup] = useState('');
  const [country, setCountry] = useState('');
  const [continent, setContinent] = useState('');
  const [visible, setVisible] = useState(pageSize);
  const [map, setMap] = useState(false);
  const [list, setList] = useState(false);
  const categoryItems = useMemo(() => items
    .filter(entry => kinds.includes(entry.kind as CatalogKind) && (!kind || entry.kind === kind))
    .sort((a, b) => Number(Boolean(b.data.reference_images?.length)) - Number(Boolean(a.data.reference_images?.length))), [items, kind, kinds]);
  const groups = [...new Set(categoryItems.map(groupOf).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b));
  const destinations = kinds.every(isDestination);
  const countryOptions = new Map(categoryItems.flatMap(entry => {
    const place = destinationCountry(entry);
    return place ? [[place, (lang === 'en' ? entry.data.name_en : lang === 'zh' ? entry.data.name_zh : null) ?? place] as const] : [];
  }));
  const continentOptions = [...new Set(categoryItems.map(destinationContinent))].filter(value => value !== undefined);
  const filtered = categoryItems.filter(entry => {
    const needle = query.trim().toLocaleLowerCase();
    return (!status || entry.data.status === status) && (!group || groupOf(entry) === group) &&
      (!country || destinationCountry(entry) === country) && (!continent || destinationContinent(entry) === continent) &&
      (!needle || matchesEntry(entry, needle, !(entry.kind === 'letters' && entry.data.target_date && today < entry.data.target_date)));
  });
  const vision = kinds.includes('vision');
  const filterStatus = !kinds.some(value => ['vision', 'journal', 'letters', 'quotes'].includes(value)) || kinds.length > 1;
  const currentKind = (kind || kinds[0]) as CatalogKind;
  const layoutChoice = kinds.length === 1 && ['skills', 'achievements'].includes(currentKind);
  const personalWriting = kinds.length === 1 && ['journal', 'letters'].includes(currentKind);
  const presentation = layoutChoice && list && currentKind === 'achievements'
    ? [...filtered].sort((a, b) => (b.data.achieved_date ?? '').localeCompare(a.data.achieved_date ?? '')) : filtered;

  return <>
    <div className="catalog-topline">
      {kinds.length > 1 ? <div className="segmented" aria-label={t('category')}>
        {['', ...kinds].map(value => <button type="button" key={value} aria-pressed={kind === value}
          onClick={() => { setKind(value as CatalogKind); setGroup(''); setCountry(''); setContinent(''); setVisible(pageSize); }}>{value ? t(value as CatalogKind) : t('all')}</button>)}
      </div> : <span className="category-count">{categoryItems.length} · {t(currentKind)}</span>}
      {personalWriting && <span className="privacy-badge"><LockKeyhole size={14} />{t('privacy')}</span>}
      {layoutChoice && <div className="segmented" role="group" aria-label={t('galleryLayout')}>
        <button type="button" aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid size={15} />{t('gridView')}</button>
        <button type="button" aria-pressed={list} onClick={() => setList(true)}><List size={15} />{t(currentKind === 'achievements' ? 'timeline' : 'listView')}</button>
      </div>}
      {destinations && <div className="segmented" aria-label={t('destinations')}>
        <button type="button" aria-pressed={!map} onClick={() => setMap(false)}><LayoutGrid size={15} />{t('gallery')}</button>
        <button type="button" aria-pressed={map} onClick={() => setMap(true)}><MapIcon size={15} />{t('map')}</button>
      </div>}
    </div>
    <div className="filter-bar">
      <label className="search-control"><Search size={17} /><input type="search" value={query} aria-label={t('search')} placeholder={t('search')}
        onChange={event => { setQuery(event.target.value); setVisible(pageSize); }} /></label>
      <div className="filter-controls">
        {filterStatus && <label className="select-control"><SlidersHorizontal size={16} /><select aria-label={t('status')} value={status}
          onChange={event => { setStatus(event.target.value); setVisible(pageSize); }}><option value="">{t('allStatuses')}</option>
          {statuses.map(value => <option key={value} value={value}>{t(value)}</option>)}</select></label>}
        {groups.length > 0 && <label className="select-control"><select aria-label={t('group')} value={group}
          onChange={event => { setGroup(event.target.value); setVisible(pageSize); }}><option value="">{t('allGroups')}</option>
          {groups.map(value => <option key={value}>{value}</option>)}</select></label>}
        {destinations && countryOptions.size > 0 && <label className="select-control"><select aria-label={t('country_or_region')} value={country}
          onChange={event => { setCountry(event.target.value); setVisible(pageSize); }}><option value="">{t('allCountries')}</option>
          {[...countryOptions].sort((a, b) => a[1].localeCompare(b[1])).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
        {destinations && continentOptions.length > 0 && <label className="select-control"><select aria-label={t('continent')} value={continent}
          onChange={event => { setContinent(event.target.value); setVisible(pageSize); }}><option value="">{t('allContinents')}</option>
          {continentOptions.sort((a, b) => t(a).localeCompare(t(b))).map(value => <option key={value} value={value}>{t(value)}</option>)}</select></label>}
      </div>
    </div>
    {map && destinations ? <DestinationMap entries={filtered} t={t} lang={lang} mapStyle={mapStyle} open={open} /> : filtered.length === 0 ?
      <div className="empty-state"><Images size={30} strokeWidth={1.3} /><p>{categoryItems.length ? t('noMatch') : t('empty')}</p>
        {categoryItems.length === 0 && <Button type="button" variant="secondary" onClick={() => create(currentKind)}><Plus size={16} />{t('add')}</Button>}
      </div> : <div className={`entry-grid ${currentKind}-catalog${list || personalWriting ? ' entry-grid-list' : ''}`}>
        {presentation.slice(0, visible).map((entry, index) => <EntryCard key={entry.id} {...{ entry, t, lang, open, index, reduced, onEdit }}
          imageFrom={vision ? sources.find(source => entry.related.includes(source.id) && (source.data.cover_image ||
            source.kind === 'indonesia' && /\bbromo\b/i.test(source.data.title))) : undefined}
          locked={entry.kind === 'letters' && Boolean(entry.data.target_date && today < entry.data.target_date)}
          visionMove={vision && !query && !group ? {
            earlier: index > 0 ? () => reorder(entry.id, filtered[index - 1].id) : undefined,
            later: index < filtered.length - 1 ? () => reorder(entry.id, filtered[index + 1].id) : undefined,
          } : undefined} />)}
      </div>}
    {(!map || !destinations) && filtered.length > visible && <div className="more-row"><Button variant="secondary" type="button"
      onClick={() => setVisible(visible + pageSize)}>{t('showMore')} · {filtered.length - visible}<ChevronDown size={16} /></Button></div>}
  </>;
}
