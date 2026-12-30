'use client';

import { useDeferredValue, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronRight, LockKeyhole, Search, SearchX, X } from 'lucide-react';
import { entryTitle, letterLocked, searchAtlas, type Entry, type Language } from '@/lib/model';
import type { Translate } from '@/lib/i18n';
import { icons, sections, type Section } from './atlas-data';
import { Modal } from './editor';

const pageSize = 12;
const shortcuts: Section[] = ['destinations', 'explorer', 'planner', 'journal', 'vision', 'settings'];

export function AtlasSearch({ entries, today, lang, t, open, navigate, close }: {
  entries: Entry[]; today: string; lang: Language; t: Translate;
  open: (entry: Entry) => void; navigate: (section: Section) => void; close: () => void;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const input = useRef<HTMLInputElement>(null);
  const needle = query.trim().toLowerCase();
  const deferred = useDeferredValue(needle);
  const pending = needle !== deferred;
  const matches = useMemo(() => searchAtlas(entries, deferred, today), [entries, deferred, today]);
  const pages = needle ? sections.filter(section => t(section).toLowerCase().includes(needle)) : shortcuts;

  function change(text: string) {
    setLimit(pageSize);
    setQuery(text);
  }

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const inSearch = event.target === input.current;
    if (!inSearch && !(event.target instanceof Element && event.target.closest('[data-command]'))) return;
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    const actions = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-command]'));
    if (event.key === 'Enter') {
      if (inSearch) {
        event.preventDefault();
        if (needle && !pending) actions[0]?.click();
      }
      return;
    }
    if (pending || !actions.length) return;
    event.preventDefault();
    const current = actions.indexOf(document.activeElement as HTMLButtonElement);
    const next = inSearch ? (event.key === 'ArrowDown' ? 0 : actions.length - 1)
      : current + (event.key === 'ArrowDown' ? 1 : -1);
    (actions[next] ?? input.current)?.focus();
  }

  return <Modal title={t('searchAll')} t={t} close={close} className="command-palette" onKeyDown={keys}>
    <div className="command-field">
      <Search size={19} aria-hidden="true" />
      <input ref={input} autoFocus type="search" aria-label={t('findInAtlas')} placeholder={t('findInAtlas')}
        value={query} autoComplete="off" onChange={event => change(event.target.value)} />
      {query && <button type="button" aria-label={t('searchClear')} onClick={() => { change(''); input.current?.focus(); }}>
        <X size={17} aria-hidden="true" /></button>}
    </div>
    <div className="command-scroll" key={needle} aria-busy={pending}>
      {!pending && matches.length > 0 && <>
        <p className="command-heading" role="status">{t('searchMatches')} <span>{matches.length.toLocaleString(lang)}</span></p>
        <ul aria-label={t('searchMatches')}>
          {matches.slice(0, limit).map(item => {
            const Icon = letterLocked(item, today) ? LockKeyhole : icons[item.kind];
            return <li key={item.id}><button type="button" data-command onClick={() => open(item)}>
              <span className="command-icon"><Icon size={17} aria-hidden="true" /></span>
              <span className="command-title">{entryTitle(item.data, lang)}</span>
              <small>{t(item.kind)}</small><ChevronRight size={15} aria-hidden="true" />
            </button></li>;
          })}
        </ul>
        {matches.length > limit && <button type="button" className="command-more" data-command onClick={event => {
          const list = event.currentTarget.previousElementSibling;
          setLimit(limit + pageSize);
          requestAnimationFrame(() => list?.querySelectorAll('button')[limit]?.focus({ preventScroll: false }));
        }}>{t('showMore')} · {limit} / {matches.length}</button>}
      </>}
      {pages.length > 0 && <>
        <p className="command-heading">{t('navigation')}</p>
        <ul aria-label={t('navigation')} className={needle ? undefined : 'command-shortcuts'}>
          {pages.map(section => {
            const Icon = icons[section];
            return <li key={section}><button data-command type="button" onClick={() => { close(); navigate(section); }}>
              <span className="command-icon"><Icon size={17} aria-hidden="true" /></span>
              <span className="command-title">{t(section)}</span>
              <ArrowUpRight size={15} aria-hidden="true" />
            </button></li>;
          })}
        </ul>
      </>}
      {!pending && !pages.length && !matches.length && <div className="command-empty" role="status">
        <SearchX size={28} aria-hidden="true" /><strong>{t('searchEmpty')}</strong><span>{t('searchTry')}</span>
      </div>}
    </div>
    <div className="command-keys" aria-hidden="true">
      <kbd><ArrowUp size={13} /></kbd><kbd><ArrowDown size={13} /></kbd>{t('searchMove')}
      <kbd>Enter</kbd>{t('searchOpen')}<kbd>Esc</kbd>{t('close')}
    </div>
  </Modal>;
}
