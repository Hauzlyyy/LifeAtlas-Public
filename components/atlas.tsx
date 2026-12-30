'use client';

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronRight, CircleAlert, Compass, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, Search, Sparkles, Sun, X } from 'lucide-react';
import { catalogKinds, entryTitle, jakartaDate, matchesEntry, type CatalogKind, type Entry } from '@/lib/model';
import { translate } from '@/lib/i18n';
import { plannerCopy, plannerTabFrom, type PlannerTab } from '@/lib/planner-copy';
import { settingsCapacity } from '@/lib/planner-limits';
import { emptyPlanner } from '@/lib/planner-schema';
import { reportSessionChange, sessionChannel, sessionDocument, sessionExpired } from '@/lib/session-events';
import type { DestinationMedia } from '@/lib/destination-media';
import {
  accountNav, catalogSection, icons, isPlanningKind, jsonRequest, localizedError, primaryNav, sectionFor, sectionFrom, studioNav, type Section,
} from './atlas-data';
import { Brand } from './brand';
import { DestinationCatalog } from './destination-catalog';
import { Editor, Modal, type Draft } from './editor';
import { Button } from './ui';
import { SessionLock } from './session-lock';
import { PresentationProvider } from './presentation';
import { DestinationPicture, destinationPhotos } from './destination-photos';
import { OfflineNotice, PwaControls } from './pwa';

type AtlasData = {
  entries: Entry[]; mode: 'local' | 'cloud'; today: string; mapStyle: string | null;
  lastImportedAt: string | null; syntheticImport: boolean; account: { id: string; email: string | null } | null;
  destinationMedia?: DestinationMedia;
};
const Planner = dynamic(() => import('./planner-workspace'), { ssr: false, loading: () => <div className="planner-skeleton" aria-busy="true" /> });
const Dashboard = memo(dynamic(() => import('./dashboard').then(module => module.Dashboard)));
const Catalog = dynamic(() => import('./catalog').then(module => module.Catalog));
const PlanningCatalog = dynamic(() => import('./planning-catalog').then(module => module.PlanningCatalog));
const EntryDetail = dynamic(() => import('./detail').then(module => module.EntryDetail));
const BeforeITurn = dynamic(() => import('./planning-details').then(module => module.BeforeITurn));
const Budget = dynamic(() => import('./collections').then(module => module.Budget));
const Profile = dynamic(() => import('./collections').then(module => module.Profile));
const Settings = dynamic(() => import('./collections').then(module => module.Settings));
const Timeline = dynamic(() => import('./collections').then(module => module.Timeline));
const noEntries: Entry[] = [];
const noIds: string[] = [];
const translations = { id: translate('id'), en: translate('en'), zh: translate('zh') };
const quickKinds = [...catalogKinds, 'chapter'] as const;
const navGroups = [
  { label: 'navExplore', items: ['destinations', 'explorer', 'collection'] },
  { label: 'navPlan', items: ['planner', 'goals', 'wishlist', 'experiences', 'skills', 'timeline', 'budget'] },
  { label: 'navReflect', items: ['achievements', 'vision', 'journal', 'letters'] },
] as const satisfies readonly { label: 'navExplore' | 'navPlan' | 'navReflect'; items: readonly Section[] }[];

export function Atlas({ initialView, initialTool }: { initialView?: string; initialTool?: string }) {
  const router = useRouter();
  const [view, setView] = useState(() => sectionFrom(initialView));
  const [plannerTab, setPlannerTab] = useState(() => plannerTabFrom(initialTool));
  const [initialKind, setInitialKind] = useState<CatalogKind>();
  const [atlas, setAtlas] = useState<AtlasData | null>(null);
  const [loadState, setLoadState] = useState<'busy' | 'error' | 'ready'>('busy');
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [locked, setLocked] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [picker, setPicker] = useState<'create' | 'search' | 'vision-photo' | null>(null);
  const [compact, setCompact] = useState(false);
  const [pickedKind, setPickedKind] = useState<typeof quickKinds[number]>('goals');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<{ text: string; celebrating?: boolean; error?: boolean } | null>(null);
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const preferenceLock = useRef(false);
  const systemReduced = useReducedMotion();
  const entries = atlas?.entries ?? noEntries;
  const prefs = entries.find(entry => entry.kind === 'settings');
  const favoriteIds = prefs?.data.favorite_destinations ?? noIds;
  const wishlistFavorites = prefs?.data.favorite_wishlist ?? noIds;
  const lang = prefs?.data.language ?? 'id';
  const theme = prefs?.data.theme ?? 'dark';
  const globeQuality = prefs?.data.globe_quality ?? 'auto';
  const motionPreference = prefs?.data.motion_preference ?? 'system';
  const reduced = Boolean(systemReduced || motionPreference === 'reduced');
  const t = translations[lang];
  const active = entries.find(entry => entry.id === selected);

  const load = useCallback(async () => {
    try {
      setAtlas(await jsonRequest<AtlasData>('/api/atlas'));
      setLoadState('ready');
    } catch (error) {
      if (error instanceof Error && error.message === 'unauthenticated') { router.replace('/login'); return; }
      setLoadError(error); setLoadState('error');
    }
  }, [router]);
  useEffect(() => {
    if (initialView === 'explorer') void import('./destination-map').catch(() => {});
    if (!initialView || initialView === 'dashboard') void import('./dashboard').catch(() => {});
    const handle = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(handle);
  }, [initialView, load]);
  useEffect(() => {
    if (atlas?.mode !== 'cloud') return;
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel(sessionChannel) : null;
    const refresh = () => { setAtlas(null); setLoadState('busy'); window.location.reload(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    channel?.addEventListener('message', event => {
      if (event.data?.changed === true && event.data.document !== sessionDocument()) refresh();
    });
    const lock = () => setLocked(true);
    window.addEventListener(sessionExpired, lock);
    window.addEventListener('pageshow', restore);
    return () => {
      channel?.close();
      window.removeEventListener(sessionExpired, lock);
      window.removeEventListener('pageshow', restore);
    };
  }, [atlas?.mode]);
  useEffect(() => {
    const updateDate = () => {
      const today = jakartaDate();
      setAtlas(current => current && current.today !== today ? { ...current, today } : current);
    };
    const timer = window.setInterval(updateDate, 30_000);
    window.addEventListener('focus', updateDate);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', updateDate); };
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.motion = reduced ? 'reduced' : 'standard';
    return () => { delete document.documentElement.dataset.theme; delete document.documentElement.dataset.motion; document.documentElement.lang = 'id'; };
  }, [lang, theme, reduced]);
  useEffect(() => {
    if (!toast) return;
    const handle = window.setTimeout(() => setToast(null), 4400);
    return () => window.clearTimeout(handle);
  }, [toast]);
  useEffect(() => {
    const onPop = () => {
      const params = new URL(location.href).searchParams;
      setView(sectionFrom(params.get('view')));
      setPlannerTab(plannerTabFrom(params.get('tool')));
      setInitialKind(undefined); setMobileNav(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.shiftKey || draft || selected || mobileNav || picker) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select'))) return;
      if (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && loadState === 'ready') {
        event.preventDefault(); setSearch(''); setPicker('search');
      }
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey); };
  }, [draft, selected, mobileNav, picker, loadState]);

  const navigate = useCallback((section: Section, kind?: CatalogKind) => {
    setView(section); setInitialKind(kind); setMobileNav(false);
    if (section === 'planner') setPlannerTab('agenda');
    const href = section === 'dashboard' ? '/atlas' : `/atlas?view=${section}`;
    if (location.pathname + location.search !== href) history.pushState(null, '', href);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  const openPlanner = useCallback((tab: PlannerTab) => {
    setView('planner'); setPlannerTab(tab); setMobileNav(false);
    const href = '/atlas?view=planner&tool=' + tab;
    if (location.pathname + location.search !== href) history.pushState(null, '', href);
    if (view !== 'planner') window.scrollTo({ top: 0, behavior: 'instant' });
  }, [view]);

  const open = useCallback((entry: Entry) => { setPicker(null); setSelected(entry.id); }, []);
  const create = useCallback((kind: Draft['kind'], chapter?: string) => { setPicker(null); setDraft({ kind, chapter }); }, []);
  function updateAtlas(saved: Entry) {
    setAtlas(current => {
      if (!current) return current;
      const exists = current.entries.some(item => item.id === saved.id);
      const next = exists ? current.entries.map(item => item.id === saved.id ? saved : item) : [...current.entries, saved];
      return { ...current, entries: next };
    });
  }
  async function persist<T>(write: () => Promise<T>) {
    setSaveState('saving');
    try {
      const value = await write();
      setSaveState('saved');
      return value;
    } catch (error) {
      setSaveState('error');
      throw error;
    }
  }
  async function save(entry: Entry) {
    const previous = entries.find(item => item.id === entry.id);
    const saved = await persist(() => jsonRequest<Entry>('/api/atlas', 'PUT', entry));
    const celebrating = saved.data.status === 'completed' && previous?.data.status !== 'completed';
    updateAtlas(saved);
    setDraft(null);
    setToast({ text: t(celebrating ? 'celebrated' : 'saved'), celebrating });
  }
  async function remove(item: Entry) {
    await persist(() => jsonRequest('/api/atlas', 'DELETE', { id: item.id, updatedAt: item.updatedAt }));
    setSelected(null);
    await load();
    setToast({ text: t('deleted') });
  }
  async function setPreference(patch: Partial<Entry['data']>) {
    if (preferenceLock.current) return false;
    preferenceLock.current = true;
    setPreferenceBusy(true);
    try {
      const target: Entry = { ...(prefs ?? { id: 'settings', kind: 'settings', related: [] }),
        data: { title: 'Settings', status: 'unconfirmed', ...prefs?.data, ...patch } };
      if (settingsCapacity(target).overLimit) {
        setToast({ text: t('settingsFull'), error: true });
        return false;
      }
      updateAtlas(await persist(() => jsonRequest<Entry>('/api/atlas', 'PUT', target)));
      setToast({ text: translations[target.data.language ?? lang]('saved') });
      return true;
    } catch (error) { setToast({ text: localizedError(error, t), error: true }); return false; }
    finally { preferenceLock.current = false; setPreferenceBusy(false); }
  }
  async function logout() {
    try {
      await jsonRequest('/api/auth', 'DELETE');
      setAtlas(null);
      reportSessionChange();
      window.location.replace('/');
    }
    catch (error) { setToast({ text: localizedError(error, t), error: true }); }
  }
  const index = new Map(prefs?.data.vision_order?.map((id, i) => [id, i]));
  const visionItems = entries.filter(item => item.kind === 'vision').sort((a, b) => (index.get(a.id) ?? Infinity) - (index.get(b.id) ?? Infinity));
  function reorder(first: string, second: string) {
    const order = visionItems.map(entry => entry.id);
    const a = order.indexOf(first);
    const b = order.indexOf(second);
    if (a < 0 || b < 0) return;
    order.splice(a, 1);
    order.splice(b, 0, first);
    void setPreference({ vision_order: order });
  }

  function navLink(section: Section) {
    const Icon = icons[section];
    const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault(); navigate(section);
    };
    return <a href={section === 'dashboard' ? '/atlas' : `/atlas?view=${section}`} key={section} className="nav-link"
      title={compact ? t(section) : undefined} aria-current={view === section ? 'page' : undefined} onClick={onClick}><Icon size={18} strokeWidth={1.65} /><span>{t(section)}</span>
      {view === section && <ChevronRight size={14} className="nav-current" />}</a>;
  }
  const addCurrent = useCallback(() => {
    if (view === 'timeline') { create('chapter'); return; }
    const choose = catalogSection[view as keyof typeof catalogSection];
    if (choose?.length === 1) { create(choose[0]); return; }
    setPickedKind(initialKind ?? choose?.[0] ?? 'goals');
    setPicker('create');
  }, [create, initialKind, view]);

  const catalog = catalogSection[view as keyof typeof catalogSection] as CatalogKind[] | undefined;
  const showAdd = Boolean(catalog || view === 'timeline');
  const planning = isPlanningKind(view);
  const profile = entries.find(entry => entry.kind === 'profile');
  const shortName = profile?.data.nickname ?? profile?.data.full_name;
  const needle = search.trim().toLocaleLowerCase();
  const deferredNeedle = useDeferredValue(needle);
  const results = useMemo(() => {
    if (!deferredNeedle || picker !== 'search') return [];
    const matches: Entry[] = [];
    for (const item of entries) {
      if (item.kind !== 'settings' && item.kind !== 'profile' && matchesEntry(item, deferredNeedle, false)) matches.push(item);
      if (matches.length === 20) break;
    }
    return matches;
  }, [deferredNeedle, entries, picker]);
  const shortcuts = (needle ? [...primaryNav, ...studioNav, ...accountNav].filter(section => t(section).toLocaleLowerCase().includes(needle)) : ['destinations', 'explorer', 'vision', 'settings'] as const);
  const photoChoices = picker === 'vision-photo' ? entries.flatMap(entry => {
    if (!['international', 'indonesia', 'goals', 'wishlist', 'experiences'].includes(entry.kind) || (needle && !matchesEntry(entry, needle))) return [];
    const photo = destinationPhotos(entry, lang, atlas?.destinationMedia ?? {})[0];
    return photo ? [{ entry, photo }] : [];
  }).slice(0, 18) : [];

  return <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
    <PresentationProvider {...{ globeQuality, reduced }}>
    <div className="app-shell" data-sidebar={compact ? 'compact' : 'expanded'}>
      <a className="skip-link" href="#main-content">{t('skipContent')}</a>
      <aside className="sidebar" id="atlas-sidebar">
        <div className="sidebar-brand"><Brand destination="/atlas" /></div>
        <nav aria-label={t('workspace')}>
          <div className="nav-block">{navLink('dashboard')}</div>
          {navGroups.map(({ label, items }) => <div className="nav-block nav-division" key={label}>
            <p className="nav-label">{t(label)}</p>{items.map(navLink)}
          </div>)}
        </nav>
        <nav className="sidebar-account" aria-label={t('activeAccount')}>{accountNav.map(navLink)}</nav>
        <div className="sidebar-footer">
          <span className="profile-mark">{shortName?.slice(0, 1).toLocaleUpperCase() ?? <Compass size={16} />}</span>
          <div><span>{shortName ?? 'LifeAtlas'}</span><small>{t(atlas?.mode === 'cloud' ? 'privateCloud' : 'privateLocal')}</small></div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-start">
            <Button variant="icon" type="button" className="mobile-menu-button" onClick={() => setMobileNav(true)} aria-label={t('menu')}><Menu size={21} /></Button>
            <Button variant="icon" type="button" className="sidebar-toggle" onClick={() => setCompact(value => !value)}
              aria-controls="atlas-sidebar" aria-expanded={!compact} aria-label={t(compact ? 'navExpand' : 'navCompact')}>
              {compact ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </Button>
            <span className="breadcrumb-root">LifeAtlas</span><ChevronRight size={14} /><span>{t(view)}</span>
          </div>
          <div className="topbar-actions">
            <span role="status" className={`connection-status ${loadState === 'error' || saveState === 'error' ? 'connection-error' : ''}`}>
              <i aria-hidden="true" /><span>{t(loadState === 'busy' ? 'loading' : loadState === 'error' ? 'connectionLost' :
                saveState === 'saving' ? 'savingNow' : saveState === 'error' ? 'saveFailed' :
                  atlas?.mode === 'cloud' ? 'connectionCloud' : 'connectionLocal')}</span>
            </span>
            <button className="global-search" type="button" aria-label={t('searchAll')} disabled={loadState !== 'ready'} onClick={() => { setSearch(''); setPicker('search'); }}>
              <Search size={17} /><span>{t('searchAll')}</span><kbd>Ctrl K</kbd>
            </button>
            <Button variant="icon" type="button" disabled={loadState !== 'ready' || preferenceBusy} onClick={() => void setPreference({ theme: theme === 'light' ? 'dark' : 'light' })}
              aria-label={t(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</Button>
          </div>
        </header>
        <main id="main-content" className="workspace-main" tabIndex={-1}>
          <OfflineNotice lang={lang} />
          {loadState === 'busy' && (view === 'destinations' || view === 'explorer' || planning
            ? <div className="destination-skeleton" role="status" aria-label={t('loading')}><span /><div><i /><i /><i /></div></div>
            : <div className="loading-state" role="status"><span className="spinner" />{t('loading')}</div>)}
          {loadState === 'error' && <div className="empty-state" role="alert"><CircleAlert size={28} /><p>{localizedError(loadError, t)}</p>
            <Button variant="secondary" type="button" onClick={() => { setLoadState('busy'); void load(); }}>{t('retry')}</Button></div>}
          {loadState === 'ready' && atlas && <div className="workspace-page" key={view}>
            {view !== 'dashboard' && view !== 'destinations' && view !== 'explorer' && view !== 'planner' && !planning && <section className="page-heading"><div>
              <p className="eyebrow"><span className="eyebrow-dot" />{t('workspace')}</p><h1>{t(view)}</h1>
            </div>{showAdd && <Button type="button" onClick={addCurrent}><Plus size={17} />{t(view === 'timeline' ? 'addChapter' : 'add')}</Button>}</section>}
            {view === 'dashboard' && <Dashboard {...{ entries, t, lang, reduced, navigate, open }} today={atlas.today} mode={atlas.mode}
              syntheticImport={atlas.syntheticImport} media={atlas.destinationMedia ?? {}} quickAdd={addCurrent} {...{ favoriteIds }} planner={openPlanner} />}
            {view === 'planner' && <Planner {...{ entries, t, lang, open }} today={atlas.today} state={prefs?.data.planner ?? emptyPlanner}
              busy={preferenceBusy} tab={plannerTab} navigate={openPlanner} save={planner => setPreference({ planner })}
              edit={item => setDraft({ kind: item.kind, item })} />}
            {(view === 'destinations' || view === 'explorer') && <DestinationCatalog key={view + (initialKind ?? '')} {...{ entries, t, lang, reduced, initialKind, open, favoriteIds }}
              explorer={view === 'explorer' ? { routes: prefs?.data.travel_routes ?? [], save: travel_routes => setPreference({ travel_routes }) } : undefined}
              media={atlas.destinationMedia ?? {}} mapStyle={atlas.mapStyle} add={addCurrent} favoriteBusy={preferenceBusy}
              toggleFavorite={id => void setPreference({ favorite_destinations: favoriteIds.includes(id) ? favoriteIds.filter(item => item !== id) : [...favoriteIds, id] })} />}
            {planning && <PlanningCatalog key={view} kind={view} entries={view === 'vision' ? visionItems : entries.filter(entry => entry.kind === view)}
              all={entries} media={atlas.destinationMedia ?? {}} {...{ t, lang, open, reduced, reorder }} busy={preferenceBusy} add={create}
              choosePhoto={() => { setSearch(''); setPicker('vision-photo'); }}
              favorites={wishlistFavorites}
              favorite={id => void setPreference({ favorite_wishlist: wishlistFavorites.includes(id) ? wishlistFavorites.filter(value => value !== id) : [...wishlistFavorites, id] })} />}
            {view === 'collection' && <button type="button" className="text-link" onClick={() => openPlanner('career')}>
              {plannerCopy(lang)('career')} <ArrowUpRight size={14} aria-hidden="true" />
            </button>}
            {view === 'letters' && <p className="planner-meta">{plannerCopy(lang)('capsulePrivate')}</p>}
            {catalog && view !== 'destinations' && !planning && <Catalog key={view + (initialKind ?? '')} items={entries} kinds={catalog} sources={entries}
              {...{ t, lang, open, create, reduced, initialKind, reorder }} today={atlas.today} mapStyle={atlas.mapStyle}
              onEdit={item => setDraft({ kind: item.kind, item })} />}
            {view === 'timeline' && <>
              <BeforeITurn {...{ entries, t, lang, open }} today={atlas.today}
                edit={item => setDraft({ kind: item.kind, item })} editProfile={() => navigate('profile')} />
              <Timeline {...{ entries, t, lang, reduced, open }} today={atlas.today}
                addChapter={() => create('chapter')} addTarget={chapter => create('timeline', chapter)} />
            </>}
            {view === 'budget' && <><button type="button" className="text-link" onClick={() => openPlanner('finance')}>
              {plannerCopy(lang)('finance')} <ArrowUpRight size={14} aria-hidden="true" />
            </button><Budget {...{ entries, t, lang, open }} /></>}
            {view === 'profile' && <Profile entry={profile} {...{ entries, t, lang }} show={open} edit={() => setDraft({ kind: 'profile', item: profile })} />}
            {view === 'settings' && <Settings {...{ t, theme, lang, prefs }} mode={atlas.mode} lastImportedAt={atlas.lastImportedAt}
              account={atlas.account} syntheticImport={atlas.syntheticImport} {...{ globeQuality, motionPreference }}
              change={(key, value) => void setPreference({ [key]: value })} logout={() => void logout()} />}
          </div>}
          <PwaControls lang={lang} busy={saveState === 'saving' || !!draft} />
        </main>
      </div>
      {mobileNav && <Modal title="LifeAtlas" t={t} close={() => setMobileNav(false)} className="mobile-navigation">
        <nav aria-label={t('menu')}>{[...primaryNav, ...studioNav, ...accountNav].map(navLink)}</nav>
        <Link href="/" className="text-link mobile-home">LifeAtlas <ArrowUpRight size={15} /></Link>
      </Modal>}
      {picker === 'create' && <Modal title={t('add')} t={t} close={() => setPicker(null)} className="compact-dialog">
        <form className="form-stack picker" onSubmit={event => { event.preventDefault(); create(pickedKind); }}>
          <label>{t('category')}<select autoFocus value={pickedKind} onChange={event => setPickedKind(event.target.value as typeof pickedKind)}>
            {quickKinds.map(kind => <option key={kind} value={kind}>{t(kind)}</option>)}
          </select></label>
          <Button type="submit"><Plus size={17} />{t('add')}</Button>
        </form>
      </Modal>}
      {picker === 'search' && <Modal title={t('searchAll')} t={t} close={() => setPicker(null)} className="compact-dialog command-palette"
        onKeyDown={event => {
          if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
          const actions = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-command]'));
          if (!actions.length) return;
          const from = actions.indexOf(document.activeElement as HTMLButtonElement);
          if (event.key === 'Enter') {
            if (from === -1 && deferredNeedle !== needle) { event.preventDefault(); return; }
            if (from === -1 && needle) { event.preventDefault(); (results.length ? actions[shortcuts.length] : actions[0])?.click(); }
            return;
          }
          event.preventDefault();
          const offset = event.key === 'ArrowDown' ? 1 : -1;
          const next = from === -1 ? (offset === 1 ? 0 : actions.length - 1) : (from + offset + actions.length) % actions.length;
          actions[next]?.focus();
        }}>
        <div className="picker form-stack"><input autoFocus type="search" aria-label={t('search')} placeholder={t('search')} value={search} onChange={event => setSearch(event.target.value)} />
          {shortcuts.length > 0 && <ul className="target-list" aria-label={t('navigation')}>{shortcuts.map(section => {
            const Icon = icons[section];
            return <li key={section}><button data-command type="button" className="text-link" onClick={() => { navigate(section); setPicker(null); }}>
              <Icon size={16} />{t(section)}</button></li>;
          })}</ul>}
          {needle && (results.length ? <ul className="target-list">{results.map(item => <li key={item.id}>
            <button data-command className="text-link" type="button" onClick={() => open(item)}>{entryTitle(item.data, lang)}</button><span>{t(sectionFor(item.kind))}</span></li>)}</ul> :
            !shortcuts.length && <p>{t('noMatch')}</p>)}
          <p className="command-keys" aria-hidden="true"><ArrowUp size={12} /><ArrowDown size={12} /> Enter</p>
        </div>
      </Modal>}
      {picker === 'vision-photo' && <Modal title={t('chooseCatalogPhoto')} t={t} close={() => setPicker(null)}>
        <div className="form-stack"><input autoFocus type="search" aria-label={t('search')} placeholder={t('search')} value={search} onChange={event => setSearch(event.target.value)} />
          {photoChoices.length ? <div className="vision-photo-picker">{photoChoices.map(({ entry, photo }) =>
            <button key={entry.id} type="button" onClick={() => { setPicker(null); setDraft({ kind: 'vision', linkedPhoto: entry.id }); }}>
              <DestinationPicture photo={photo} t={t} /><span>{entryTitle(entry.data, lang)}</span></button>)}</div> : <p>{t('noMatch')}</p>}
        </div>
      </Modal>}
      {active && !draft && atlas && <EntryDetail key={active.id} item={active} {...{ entries, t, lang, open, save }} today={atlas.today} mode={atlas.mode}
        media={atlas.destinationMedia ?? {}} mapStyle={atlas.mapStyle}
        celebrate={() => setToast({ text: t('celebrated'), celebrating: true })}
        close={() => setSelected(null)} edit={() => setDraft({ kind: active.kind, item: active })} remove={() => remove(active)} />}
      {draft && <Editor cloud={atlas?.mode === 'cloud'} key={draft.item?.id ?? draft.kind} {...{ draft, entries, t, save }} close={() => setDraft(null)} />}
      {locked && atlas?.account && <SessionLock owner={atlas.account.id} t={t} resume={() => {
        setLocked(false);
        setSaveState('idle');
        setToast({ text: t('sessionResumed') });
      }} />}
      {toast && <motion.div className={`toast ${toast.error ? 'toast-error' : ''}`} role={toast.error ? 'alert' : 'status'}
        initial={reduced ? false : { y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        {toast.celebrating && <motion.span className="celebration-spark" aria-hidden="true"
          initial={reduced ? false : { rotate: -18, scale: 0.65 }} animate={{ rotate: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 15 }}><Sparkles size={18} /></motion.span>}{toast.text}
        <Button variant="icon" type="button" aria-label={t('close')} onClick={() => setToast(null)}><X size={16} /></Button>
      </motion.div>}
    </div>
    </PresentationProvider>
  </MotionConfig>;
}
