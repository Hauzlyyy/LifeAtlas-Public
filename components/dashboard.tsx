'use client';

import { animate, motion } from 'motion/react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, Camera, Heart, LockKeyhole, Plus, Quote } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { activeChapter, currentAge, entryDescription, entryProgress, entryTitle, travelTotals, type Entry, type Language } from '@/lib/model';
import { locales, type Translate } from '@/lib/i18n';
import type { DestinationMedia } from '@/lib/destination-media';
import { entrance } from '@/lib/motion';
import { displayDate, icons, type Section } from './atlas-data';
import { Landscape } from './landscape';
import { DestinationFeatureCredit, DestinationPicture, destinationPhotos } from './destination-photos';
import { Button } from './ui';
import { PlannerHighlights } from './planner-highlights';
import type { PlannerTab } from '@/lib/planner-copy';

function Count({ value, motionAllowed }: { value: number; motionAllowed: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !motionAllowed || value === 0) return;
    const movement = animate(0, value, { duration: 0.65, ease: 'easeOut', onUpdate: count => { node.textContent = String(Math.round(count)); } });
    return () => { movement.stop(); node.textContent = String(value); };
  }, [value, motionAllowed]);
  return <span aria-label={String(value)} ref={ref}>{value}</span>;
}

const summary = [
  { key: 'international', section: 'destinations', kind: 'international', accent: 'sage' },
  { key: 'indonesia', section: 'destinations', kind: 'indonesia', accent: 'gold' },
  { key: 'goals', section: 'goals', kind: 'goals', accent: 'sage' },
  { key: 'experiences', section: 'experiences', kind: 'experiences', accent: 'gold' },
  { key: 'skills', section: 'skills', kind: 'skills', accent: 'sage' },
  { key: 'wishlist', section: 'wishlist', kind: 'wishlist', accent: 'gold' },
] as const;

export function Dashboard({ entries, t, lang, today, mode, syntheticImport, media, reduced, navigate, open, quickAdd, favoriteIds, planner }: {
  entries: Entry[]; t: Translate; lang: Language; today: string; mode: 'local' | 'cloud'; reduced: boolean;
  media: DestinationMedia; syntheticImport: boolean; favoriteIds: string[];
  navigate: (section: Section, kind?: 'international' | 'indonesia') => void; open: (item: Entry) => void; quickAdd: () => void;
  planner: (tab: PlannerTab) => void;
}) {
  const person = entries.find(entry => entry.kind === 'profile');
  const name = person?.data.nickname ?? person?.data.full_name;
  const chapter = activeChapter(entries, today);
  const age = currentAge(person?.data.birth_date, today);
  const selectedQuote = entries.find(entry => entry.kind === 'quotes');
  const plan = entries.filter(entry => ['goals', 'timeline', 'wishlist', 'experiences', 'skills', 'international', 'indonesia', 'wishes'].includes(entry.kind));
  const completed = plan.filter(entry => entry.data.status === 'completed').length;
  const history = entries.filter(entry => entry.kind === 'achievements' && entry.data.status === 'reported').length;
  const travel = travelTotals(entries);
  const featured = entries.find(entry => entry.kind === 'international' && entry.data.reference_images?.length)
    ?? entries.find(entry => entry.kind === 'international' && destinationPhotos(entry, lang, media).length);
  const featuredPhoto = featured && destinationPhotos(featured, lang, media)[0];
  const dreams = entries.filter(entry => entry.kind === 'goals');
  const dream = dreams.find(entry => entry.data.status === 'in_progress') ?? dreams[0];
  const dreamPhoto = dream && destinationPhotos(dream, lang, media)[0];
  const favoritePlaces = entries.filter(entry => favoriteIds.includes(entry.id) && (entry.kind === 'international' || entry.kind === 'indonesia')).slice(0, 3);
  const vision = entries.filter(entry => entry.kind === 'vision').slice(0, 3);
  const chapterTargets = chapter ? entries.filter(entry => entry.kind === 'timeline' && entry.data.chapter_id === chapter.id) : [];
  const finishedTargets = chapterTargets.filter(item => item.data.status === 'completed').length;
  const achievements = entries.filter(entry => entry.kind === 'achievements')
    .sort((a, b) => (b.data.achieved_date ?? '').localeCompare(a.data.achieved_date ?? '')).slice(0, 3);
  const skills = entries.filter(entry => entry.kind === 'skills');
  const recorded = skills.flatMap(entry => {
    const value = entryProgress(entry.data, 'skills');
    return value == null ? [] : [{ entry, value }];
  });
  const number = new Intl.NumberFormat(locales[lang]);
  const targets = plan.filter(({ data }) => data.status !== 'completed' && (data.target_date
    ? data.target_date >= today : data.target_year != null ? data.target_year >= Number(today.slice(0, 4)) :
      data.target_age != null && age != null && data.target_age >= age))
    .sort((a, b) => (a.data.target_date ?? '9999').localeCompare(b.data.target_date ?? '9999') || (a.data.target_age ?? 151) - (b.data.target_age ?? 151)).slice(0, 5);

  return <>
    <section className="page-heading overview-heading">
      <div><p className="eyebrow">{new Intl.DateTimeFormat(locales[lang], { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(today + 'T00:00:00Z'))}</p>
        <h1>{t('greeting')}{name && <>, <em>{name}</em></>}.</h1>
      </div>
      <Button onClick={quickAdd}><Plus size={18} /><span>{t('add')}</span></Button>
    </section>
    <div className="dashboard-lead">
      <Landscape lang={lang} explore={() => navigate('destinations')} />
      <section className="chapter-feature">
        <svg className="chapter-contours" viewBox="0 0 300 220" aria-hidden="true">
          {Array.from({ length: 20 }, (_, i) =>
            <path key={i} transform={`translate(${i * 7} ${-i * 5})`}
              d="M-15 -50 C40 5 15 76 97 71 S146 155 221 157 S299 175 340 255" />)}
        </svg>
        <div className="feature-title"><CalendarDays size={17} /><span className="eyebrow">{t('active')}</span></div>
        {age != null && <div className="chapter-age"><strong>{number.format(age)}</strong><span>{t('ageNow')}</span></div>}
        <h2>{chapter?.data.title ?? t('noChapter')}</h2>
        {chapter?.data.start_date && chapter.data.end_date_exclusive && <p>
          {displayDate(chapter.data.start_date, lang)} · {displayDate(chapter.data.end_date_exclusive, lang)}
        </p>}
        {chapterTargets.length > 0 && <div className="chapter-marks">
          <progress max={chapterTargets.length} value={finishedTargets} aria-label={t('progressLabel')} />
          <small>{number.format(finishedTargets)} / {number.format(chapterTargets.length)} {t('completed')}</small>
        </div>}
        <Button variant="secondary" onClick={() => navigate('timeline')}>{t('seeTimeline')} <ArrowRight size={16} /></Button>
      </section>
    </div>
    <section className="summary-section" aria-labelledby="summary-title">
      <div className="section-heading">
        <h2 id="summary-title">{t('collection')}</h2>
        <span className="privacy-badge"><LockKeyhole size={13} />{t(mode === 'local' ? 'privateLocal' : 'privateCloud')}</span>
      </div>
      <div className="summary-grid">
        {summary.map(({ key, section, kind, accent }, index) => {
          const Icon = icons[key];
          return <motion.button key={key} type="button" className={`stat-tile accent-${accent}`}
            onClick={() => navigate(section, kind === 'international' || kind === 'indonesia' ? kind : undefined)}
            {...entrance(index, reduced)}>
            <div className="stat-icons"><span><Icon size={20} strokeWidth={1.6} /></span><ArrowUpRight size={15} /></div>
            <strong><Count value={entries.filter(entry => entry.kind === kind).length} motionAllowed={!reduced} /></strong>
            <span className="stat-label">{t(key)}</span>
          </motion.button>;
        })}
      </div>
      <p className="stats-rule">{t('statsRule')}</p>
      {syntheticImport && <p className="stats-rule">{t('syntheticImport')}</p>}
    </section>
    <PlannerHighlights {...{ entries, today, lang, t }} navigate={planner} />
    <div className="dashboard-bento">
      <div className="panel-section"><h2>{t('travelStats')}</h2>
        <div className="progress-totals travel-totals">
          <div><strong>{travel.total}</strong><span>{t('travelTotal')}</span></div>
          <div><strong>{travel.visited}</strong><span>{t('visited')}</span></div>
          <div><strong>{travel.notVisited}</strong><span>{t('not_visited')}</span></div>
          <div><strong>{travel.unknown}</strong><span>{t('visitUnknown')}</span></div>
        </div>
      </div>
      {featured && <div className="panel-section destination-feature">
        <button type="button" className="destination-feature-link" onClick={() => open(featured)}>
          <DestinationPicture photo={featuredPhoto} t={t} />
          <div><p className="eyebrow">{t('featuredDestination')}</p><h2>{entryTitle(featured.data, lang)} <ArrowUpRight size={17} /></h2>
            <p className="line-clamp-2">{entryDescription(featured.data, lang)}</p></div>
        </button>
        <DestinationFeatureCredit photo={featuredPhoto} t={t} />
      </div>}
      {dream && <section className="panel-section bento-dream">
        <p className="eyebrow">{t('featuredDream')}</p>
        <button type="button" className="destination-feature-link" onClick={() => open(dream)}>
          {dreamPhoto && <DestinationPicture photo={dreamPhoto} t={t} />}
          <div><h2>{entryTitle(dream.data, lang)} <ArrowUpRight size={17} /></h2>
            {dream.data.description && <p className="line-clamp-2">{entryDescription(dream.data, lang)}</p>}</div>
        </button>
        <DestinationFeatureCredit photo={dreamPhoto} t={t} />
      </section>}
      <div className="panel-section"><h2>{t('upcomingTargets')}</h2>
        {targets.length ? <ul className="target-list">{targets.map(item => <li key={item.id}>
          <button className="text-link" type="button" onClick={() => open(item)}>{item.data.title}</button>
          <span>{item.data.target_date ? displayDate(item.data.target_date, lang) : item.data.target_year ?? `${item.data.target_age} ${t('years')}`}</span>
        </li>)}</ul> : <p>{t('noUpcoming')}</p>}
      </div>
      <section className="panel-section"><h2>{t('skillRoadmap')}</h2>
        <p>{number.format(recorded.length)} / {number.format(skills.length)} · {t('skillsWithProgress')}</p>
        {recorded.length ? <ul className="target-list">{recorded.slice(0, 3).map(({ entry, value }) => <li key={entry.id}>
          <button type="button" className="text-link" onClick={() => open(entry)}>{entryTitle(entry.data, lang)}</button>
          <span>{number.format(value)}%</span>
        </li>)}</ul> : <p>{t('noRecordedProgress')}</p>}
        <button type="button" className="text-link" onClick={() => navigate('skills')}>{t('skills')} <ArrowRight size={14} /></button>
      </section>
      <section className="panel-section"><h2>{t('recentAchievements')}</h2>
        {achievements.length > 0 && <ul className="target-list">{achievements.map(item => <li key={item.id}>
          <button type="button" className="text-link" onClick={() => open(item)}>{entryTitle(item.data, lang)}</button>
          {item.data.achieved_date && <span>{displayDate(item.data.achieved_date, lang)}</span>}
        </li>)}</ul>}
        <div className="bento-footnote">{number.format(history)} {t('reported')} · {number.format(completed)} {t('completed')}</div>
      </section>
      <section className="panel-section">
        <Heart className="bento-icon" size={18} aria-hidden="true" /><h2>{t('favorites')}</h2>
        {favoritePlaces.length ? <ul className="target-list">{favoritePlaces.map(item => <li key={item.id}><button type="button" className="text-link" onClick={() => open(item)}>{entryTitle(item.data, lang)}</button></li>)}</ul> : <p>{t('noFavoritesYet')}</p>}
      </section>
      <section className="panel-section">
        <Camera className="bento-icon" size={18} aria-hidden="true" /><h2>{t('vision')}</h2>
        {vision.length ? <ul className="target-list">{vision.map(item => <li key={item.id}><button type="button" className="text-link" onClick={() => open(item)}>{entryTitle(item.data, lang)}</button></li>)}</ul> : <p>{t('noVisionYet')}</p>}
        <button type="button" className="text-link" onClick={() => navigate('vision')}>{t('vision')} <ArrowRight size={14} /></button>
      </section>
      {(person?.data.motto || selectedQuote?.data.body) && <div className="quote-feature">
        <Quote size={22} /><blockquote>{person?.data.motto || selectedQuote?.data.body}</blockquote>
        <button type="button" className="text-link" onClick={() => person?.data.motto ? navigate('profile') : selectedQuote && open(selectedQuote)}>
          {t(person?.data.motto ? 'motto' : 'quotes')} <ArrowDownRight size={15} />
        </button>
      </div>}
    </div>
  </>;
}
