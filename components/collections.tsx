'use client';

import { useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'motion/react';
import { ArrowUpRight, CalendarDays, CheckCircle2, ChevronDown, Download, Eye, EyeOff, FileCheck2, FileUp, LockKeyhole, LogOut, Pencil, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { activeChapter, budgetTotals, currentAge, globeQualities, motionPreferences, statuses,
  type Entry, type GlobeQuality, type Language, type MotionPreference, type Theme } from '@/lib/model';
import { backupByteLimit, inspectBackup, type BackupReport } from '@/lib/backup-check';
import { settingsCapacity } from '@/lib/planner-limits';
import { labels, type Translate } from '@/lib/i18n';
import { entrance } from '@/lib/motion';
import { displayDate, groupOf, money } from './atlas-data';
import { Photo, StatusChip } from './catalog';
import { Button } from './ui';

const BudgetChart = dynamic(() => import('./budget-chart'), { ssr: false });

export function Timeline({ entries, t, lang, today, reduced, open, addChapter, addTarget }: {
  entries: Entry[]; t: Translate; lang: Language; today: string; reduced: boolean; open: (item: Entry) => void;
  addChapter: () => void; addTarget: (chapter: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [year, setYear] = useState('');
  const [status, setStatus] = useState('');
  const chapters = entries.filter(entry => entry.kind === 'chapter').sort((a, b) => (a.data.start_date ?? '').localeCompare(b.data.start_date ?? ''));
  const active = activeChapter(entries, today);
  const age = currentAge(entries.find(entry => entry.kind === 'profile')?.data.birth_date, today);
  const needle = query.trim().toLocaleLowerCase();
  const filtered = chapters.filter(chapter => !year || chapter.id === year).flatMap(chapter => {
    const items = entries.filter(entry => entry.kind === 'timeline' && entry.data.chapter_id === chapter.id);
    const visible = items.filter(entry => (!status || entry.data.status === status) &&
      (!needle || [entry.data.title, entry.data.notes, chapter.data.title].some(value => value?.toLocaleLowerCase().includes(needle))));
    return visible.length || (!status && (!needle || chapter.data.title.toLocaleLowerCase().includes(needle))) ? [{ chapter, items, visible }] : [];
  });
  return <>
    <section className="timeline-overview" aria-label={t('chapterNavigation')}>
      {age != null && <div><p className="eyebrow">{t('ageNow')}</p><strong>{age}</strong></div>}
      <div><p className="eyebrow">{t('active')}</p><h2>{active?.data.title ?? t('noChapter')}</h2></div>
      <div className="timeline-chapter-links">
        {chapters.map(chapter => <button type="button" key={chapter.id} aria-pressed={year === chapter.id}
          aria-label={chapter.data.title} className="button button-secondary" onClick={() => setYear(year === chapter.id ? '' : chapter.id)}>{chapter.data.age}</button>)}
      </div>
    </section>
    {!active && <div className="notice"><CalendarDays size={18} />{t('noChapter')}<Button variant="secondary" type="button" onClick={addChapter}>{t('addChapter')}</Button></div>}
    <div className="filter-bar">
      <label className="search-control"><Search size={17} /><input type="search" aria-label={t('search')} placeholder={t('search')} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="filter-controls">
        <label className="select-control"><select aria-label={t('chapter')} value={year} onChange={event => setYear(event.target.value)}>
          <option value="">{t('all')} · {t('chapter')}</option>{chapters.map(chapter => <option key={chapter.id} value={chapter.id}>{chapter.data.age}</option>)}
        </select></label>
        <label className="select-control"><select aria-label={t('status')} value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">{t('allStatuses')}</option>{statuses.filter(value => value !== 'reported').map(value => <option key={value} value={value}>{t(value)}</option>)}
        </select></label>
      </div>
    </div>
    {filtered.length === 0 && <div className="empty-state"><CalendarDays size={27} /><p>{chapters.length ? t('noMatch') : t('empty')}</p></div>}
    <ol className="timeline-list">{filtered.map(({ chapter, items, visible }, index) => {
      const phase = active?.id === chapter.id ? 'active' : today >= chapter.data.end_date_exclusive! ? 'previous' : 'upcoming';
      return <motion.li className={`chapter-row phase-${phase}`} key={chapter.id}
        {...entrance(index, reduced, true)}>
        <div className="timeline-age"><span>{t('age')}</span><strong>{chapter.data.age}</strong></div>
        <details className="chapter-panel" open={phase === 'active' || Boolean(needle || status || year)}>
          <summary><div><span className="eyebrow">{t(phase)}</span><h2>{chapter.data.title}</h2>
            <p>{displayDate(chapter.data.start_date!, lang)} — {displayDate(chapter.data.end_date_exclusive!, lang)}</p></div>
            <div className="chapter-summary-end"><span>{items.length}</span><ChevronDown size={18} /></div></summary>
          <div className="chapter-body">
            <div className="chapter-actions"><Button variant="secondary" type="button" onClick={() => addTarget(chapter.id)}><Plus size={15} />{t('addTarget')}</Button>
              <Button variant="ghost" type="button" onClick={() => open(chapter)}><Pencil size={15} />{t('chapter')}</Button></div>
            {items.length > 0 && <progress className="chapter-progress" max={items.length} value={items.filter(item => item.data.status === 'completed').length} aria-label={t('progressLabel')} />}
            {visible.length ? <ul className="timeline-targets">{visible.map(entry => <li key={entry.id}><button type="button" onClick={() => open(entry)}>
              <span>{entry.data.title}</span><StatusChip status={entry.data.status} t={t} /><ArrowUpRight size={15} />
            </button></li>)}</ul> : <p>{t('empty')}</p>}
          </div>
        </details>
      </motion.li>;
    })}</ol>
  </>;
}

export function Profile({ entry, entries, t, lang, show, edit }: {
  entry?: Entry; entries: Entry[]; t: Translate; lang: Language; show: (item: Entry) => void; edit: () => void;
}) {
  return <div className="profile-grid">
    <section className="panel-section profile-info">
      {entry?.data.cover_image && <Photo entry={entry} lang={lang} t={t} full />}
      <h2>{entry?.data.full_name ?? t('profile')}</h2>
      {entry && <dl className="detail-fields">
        {(['nickname', 'birth_date', 'origin', 'education', 'university', 'motto'] as const).map(key => <div key={key}>
          <dt>{t(key)}</dt><dd>{entry.data[key] ? key === 'birth_date' ? displayDate(entry.data[key], lang) : entry.data[key] : t('unknown')}</dd>
        </div>)}
      </dl>}
      <Button type="button" onClick={edit}><Pencil size={16} />{t('edit')}</Button>
    </section>
    <section className="panel-section"><h2>{t('careers')}</h2>
      <ul className="target-list">{entries.filter(item => item.kind === 'careers').map(item => <li key={item.id}>
        <button type="button" className="text-link" onClick={() => show(item)}>{item.data.title} <ArrowUpRight size={14} /></button>
      </li>)}</ul>
    </section>
  </div>;
}

export function Settings({ t, theme, lang, prefs, mode, demo, storageLabel, lastImportedAt, account, syntheticImport, motionPreference, globeQuality, change, logout }: {
  t: Translate; theme: Theme; lang: Language; prefs?: Entry; demo: boolean; storageLabel: string; mode: 'local' | 'cloud'; lastImportedAt: string | null;
  account: { id: string; email: string | null } | null; syntheticImport: boolean;
  motionPreference: MotionPreference; globeQuality: GlobeQuality;
  change: (key: 'theme' | 'language' | 'motion_preference' | 'globe_quality', value: Theme | Language | MotionPreference | GlobeQuality) => void; logout: () => void;
}) {
  const [inspection, setInspection] = useState<BackupReport | 'checking' | null>(null);
  const inspectionId = useRef(0);
  const [showAccount, setShowAccount] = useState(false);
  const capacity = settingsCapacity(prefs);
  const numbers = new Intl.NumberFormat(lang);
  const usageLabel = t(prefs?.data.planner ? 'plannerUsage' : 'settingsUsage');
  const qualityLabels = { auto: 'qualityAuto', performance: 'qualityPerformance', balanced: 'qualityBalanced', high: 'qualityHigh' } as const;
  const motionLabels = { system: 'motionSystem', reduced: 'motionReduced' } as const;
  async function inspect(file?: File) {
    const id = ++inspectionId.current;
    if (!file) return setInspection(null);
    if (file.size > backupByteLimit) return setInspection({ error: 'backupSize' });
    setInspection('checking');
    try {
      const source = await file.text();
      if (inspectionId.current === id) setInspection(inspectBackup(JSON.parse(source)));
    } catch {
      if (inspectionId.current === id) setInspection({ error: 'invalidBackup' });
    }
  }
  return <div className="settings-grid">
    <section className="panel-section form-stack">
      <h2><SlidersHorizontal size={18} /> {t('appearance')}</h2>
      <label>{t('theme')}<select value={theme} onChange={event => change('theme', event.target.value as Theme)}>
        {(['dark', 'light', 'system'] as const).map(value => <option key={value} value={value}>{t(value)}</option>)}
      </select></label>
      <label>{t('language')}<select value={lang} onChange={event => change('language', event.target.value as Language)}>
        {(Object.keys(labels) as Language[]).map(value => <option key={value} value={value}>{labels[value]}</option>)}
      </select></label>
      <label>{t('motionPreference')}<select aria-label={t('motionPreference')} value={motionPreference} onChange={event => change('motion_preference', event.target.value as MotionPreference)}>
        {motionPreferences.map(value => <option key={value} value={value}>{t(motionLabels[value])}</option>)}</select></label>
      <label>{t('globeQuality')}<select aria-label={t('globeQuality')} value={globeQuality} onChange={event => change('globe_quality', event.target.value as GlobeQuality)}>
        {globeQualities.map(value => <option key={value} value={value}>{t(qualityLabels[value])}</option>)}</select></label>
    </section>
    <section className="panel-section form-stack privacy-panel">
      <h2><LockKeyhole size={18} /> {t('privacy')}</h2>
      <span className="privacy-badge"><LockKeyhole size={14} />{storageLabel}</span>
      <p>{t(demo ? 'demoInfo' : mode === 'local' ? 'localPrivacyHint' : 'cloudPrivacyHint')}</p>
      {account && <>
        <Button variant="secondary" type="button" aria-expanded={showAccount} onClick={() => setShowAccount(value => !value)}>
          {showAccount ? <EyeOff size={16} /> : <Eye size={16} />}{t(showAccount ? 'hideAccount' : 'showAccount')}
        </Button>
        {showAccount && <dl className="detail-fields"><div>
          <dt>{t('activeAccount')}</dt>
          <dd>{account.email}{account.email && <br />}<code>{account.id}</code></dd>
        </div></dl>}
      </>}
      {mode === 'cloud' && <p>{t('syncLast')} · {lastImportedAt ? new Intl.DateTimeFormat(lang, {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
      }).format(new Date(lastImportedAt)) : t('syncNone')}</p>}
      {syntheticImport && <p>{t('syntheticImport')}</p>}
      {mode === 'cloud' && <Button variant="secondary" type="button" onClick={logout}><LogOut size={16} />{t('logout')}</Button>}
    </section>
    <section className="panel-section form-stack backup-panel">
      <h2><FileCheck2 size={18} /> {t('backup')}</h2>
      <p>{t('backupHint')}</p>
      <Button asChild><a href="/api/atlas?export=1" download><Download size={16} />{t('export')}</a></Button>
      <div className="settings-usage">
        <strong>{usageLabel}</strong>
        <progress aria-label={usageLabel} value={capacity.used} max={capacity.limit} />
        <span>{numbers.format(capacity.used)} / {numbers.format(capacity.limit)} {t('settingsUnits')}</span>
        {capacity.nearLimit && <p role="status">{t(capacity.overLimit ? 'settingsFull' : 'settingsNear')}</p>}
      </div>
      {mode === 'local' && <>
        <label className="backup-picker">
          <FileUp size={20} aria-hidden="true" />
          <span>{t('inspectBackup')}</span>
          <input type="file" accept=".json,application/json" aria-describedby="inspection-hint" onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            void inspect(file);
          }} />
        </label>
        <small className="muted" id="inspection-hint">{t('backupLocal')}</small>
        {inspection === 'checking' ? <p role="status">{t('backupChecking')}</p> : inspection &&
          ('error' in inspection ? <p className="backup-error" role="alert">{t(inspection.error)}</p> :
            <div className="backup-report" role="status">
              <strong><CheckCircle2 size={16} aria-hidden="true" />{t('backupReady')}</strong>
              {inspection.exportedAt && <time dateTime={inspection.exportedAt}>{new Intl.DateTimeFormat(lang, {
                dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
              }).format(new Date(inspection.exportedAt))} WIB</time>}
              <dl>
                <div><dt>{t('backupEntries')}</dt><dd>{numbers.format(inspection.count)}</dd></div>
                <div><dt>{t('backupTasks')}</dt><dd>{numbers.format(inspection.tasks)}</dd></div>
                <div><dt>{t('backupMedia')}</dt><dd>{numbers.format(inspection.media)}</dd></div>
              </dl>
            </div>)}
        {inspection && <Button type="button" variant="secondary" onClick={() => void inspect()}>{t('clearInspection')}</Button>}
        <details className="backup-guide">
          <summary>{t('restoreTitle')}</summary>
          <p>{t('restoreGuide')}</p>
        </details>
      </>}
    </section>
  </div>;
}

export function Budget({ entries, t, lang, open }: { entries: Entry[]; t: Translate; lang: Language; open: (item: Entry) => void }) {
  const groups = (['wishlist', 'international', 'indonesia'] as const).map(kind => ({ kind, ...budgetTotals(entries, kind) }));
  const rows = entries.filter(entry => groups.some(row => row.kind === entry.kind) &&
    (entry.data.price_idr != null || entry.data.budget_idr != null || entry.data.saved_idr != null));
  const summary = groups.reduce((total, group) => ({
    cost: total.cost + (group.cost ?? 0n), saved: total.saved + (group.saved ?? 0n), costs: total.costs + group.costs, savings: total.savings + group.savings,
  }), { cost: 0n, saved: 0n, costs: 0, savings: 0 });
  const balance = rows.flatMap(({ kind, data }) => {
    const target = kind === 'wishlist' ? data.price_idr : data.budget_idr;
    if (target == null || data.saved_idr == null) return [];
    return [BigInt(Math.max(0, target - data.saved_idr))];
  });
  const categories = new Map<string, { target: bigint | null; saved: bigint | null }>();
  for (const entry of rows) {
    const label = groupOf(entry) ?? t(entry.kind);
    const group = categories.get(label) ?? { target: null, saved: null };
    const cost = entry.kind === 'wishlist' ? entry.data.price_idr : entry.data.budget_idr;
    if (cost != null) group.target = (group.target ?? 0n) + BigInt(cost);
    if (entry.data.saved_idr != null) group.saved = (group.saved ?? 0n) + BigInt(entry.data.saved_idr);
    categories.set(label, group);
  }
  return <>
    <p className="page-intro">{t('budgetRule')}</p>
    <section className="panel-section budget-overview">
      <h2>{t('budgetSummary')}</h2><dl className="detail-fields">
        <div><dt>{t('budget_idr')}</dt><dd>{money(summary.costs ? summary.cost : null, lang, t)}</dd></div>
        <div><dt>{t('saved_idr')}</dt><dd>{money(summary.savings ? summary.saved : null, lang, t)}</dd></div>
        <div><dt>{t('budgetRemaining')}</dt><dd>{money(balance.length ? balance.reduce((sum, value) => sum + value, 0n) : null, lang, t)}</dd></div>
      </dl>
    </section>
    <div className="budget-grid">{groups.map(({ kind, cost, saved, costs, savings }) => <section key={kind} className="panel-section">
      <h2>{t(kind)}</h2><dl className="detail-fields">
        <div><dt>{t(kind === 'wishlist' ? 'price_idr' : 'budget_idr')}</dt>
          <dd>{money(costs ? cost : null, lang, t)}<small>{costs} {t('withValues')}</small></dd></div>
        <div><dt>{t(kind === 'wishlist' ? 'wishSaving' : 'saved_idr')}</dt>
          <dd>{money(savings ? saved : null, lang, t)}<small>{savings} {t('withValues')}</small></dd></div>
      </dl>
      {cost != null && cost > 0n && saved != null &&
        <progress aria-label={t('progressLabel')} max={100} value={saved >= cost ? 100 : Number((saved * 100n + cost / 2n) / cost)} />}
    </section>)}</div>
    {rows.length > 0 && <section className="panel-section budget-chart"><h2>{t('budget')}</h2>
      <BudgetChart groups={groups.map(({ kind, cost, saved }) => ({ label: t(kind), cost, saved }))} t={t} lang={lang} />
      <h3>{t('budgetCategories')}</h3>
      <dl className="budget-categories">{[...categories].map(([label, values]) => <div key={label}>
        <dt>{label}</dt><dd><span>{t('budget_idr')} · {money(values.target, lang, t)}</span>
          <span>{t('saved_idr')} · {money(values.saved, lang, t)}</span></dd>
      </div>)}</dl>
      <ul className="target-list">{rows.map(item => <li key={item.id}><button className="text-link" type="button" onClick={() => open(item)}>
        {item.data.title} <ArrowUpRight size={14} /></button><span>{money(item.data.price_idr ?? item.data.budget_idr, lang, t)}</span></li>)}</ul>
    </section>}
  </>;
}
