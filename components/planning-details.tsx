'use client';

import { useState } from 'react';
import { ArrowUpRight, CalendarDays, Plus } from 'lucide-react';
import type { Translate } from '@/lib/i18n';
import { currentAge, entryTitle, type Entry, type Language } from '@/lib/model';
import { ageTargets, monthsUntil, savingsPlan } from '@/lib/planning';
import { money } from './atlas-data';
import { Modal } from './editor';
import { Button } from './ui';

export function SavingsCalculator({ entry, today, t, lang }: { entry: Entry; today: string; t: Translate; lang: Language }) {
  const [price, setPrice] = useState(String(entry.data.price_idr ?? ''));
  const [saved, setSaved] = useState(String(entry.data.saved_idr ?? ''));
  const [months, setMonths] = useState(String(monthsUntil(today, entry.data.target_date) ?? ''));
  const filled = [price, saved, months].every(value => value !== '');
  const plan = filled ? savingsPlan(Number(price), Number(saved), Number(months)) : null;
  return <section className="savings-calculator">
    <h3>{t('savingsSimulator')}</h3>
    <p>{t('savingsInputs')}</p>
    <div className="form-stack form-grid">
      <label>{t('price_idr')}<input type="number" min={1} max={Number.MAX_SAFE_INTEGER} step={1} value={price} onChange={event => setPrice(event.target.value)} /></label>
      <label>{t('saved_idr')}<input type="number" min={0} max={Number.MAX_SAFE_INTEGER} step={1} value={saved} onChange={event => setSaved(event.target.value)} /></label>
      <label>{t('savingsMonths')}<input type="number" min={1} max={1200} step={1} value={months} onChange={event => setMonths(event.target.value)} /></label>
    </div>
    {filled && !plan && <p role="status">{t('savingsInvalid')}</p>}
    {plan && <dl aria-live="polite" className="savings-result">
      <div><dt>{t('savingsRemaining')}</dt><dd>{money(plan.remaining, lang, t)}</dd></div>
      <div><dt>{t('savingsMonthly')}</dt><dd>{money(plan.monthly, lang, t)}</dd></div>
    </dl>}
  </section>;
}

export function BeforeITurn({ entries, today, t, lang, open, edit, editProfile }: {
  entries: Entry[]; today: string; t: Translate; lang: Language;
  open: (entry: Entry) => void; edit: (entry: Entry) => void; editProfile: () => void;
}) {
  const age = currentAge(entries.find(entry => entry.kind === 'profile')?.data.birth_date, today);
  const targets = ageTargets(entries);
  const ages = [...new Set(targets.map(target => target.age))].sort((a, b) => a - b);
  const [chosen, setChosen] = useState('');
  const [kind, setKind] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState('');
  const shownAge = chosen && ages.includes(Number(chosen)) ? Number(chosen) : ages.find(value => value >= (age ?? 0)) ?? ages.at(-1);
  const rows = targets.filter(target => target.age === shownAge && (!kind || target.entry.kind === kind));
  const options = [...new Set(targets.map(target => target.entry.kind))];
  const candidates = entries.filter(entry => ['international', 'indonesia', 'goals', 'wishlist', 'experiences', 'timeline'].includes(entry.kind) &&
    entryTitle(entry.data, lang).toLocaleLowerCase().includes(query.toLocaleLowerCase().trim())).slice(0, 12);
  return <section className="before-panel">
    <div className="before-heading">
      <div><CalendarDays size={21} aria-hidden="true" /><h2>{t('beforeITurn')}</h2></div>
      {age != null && <p>{t('currentAge')} <strong>{age}</strong></p>}
      <Button type="button" variant="secondary" onClick={() => { setQuery(''); setChoosing(true); }}><Plus size={16} />{t('planAgeTarget')}</Button>
    </div>
    {age == null && <div className="before-profile"><p>{t('birthDateNeeded')}</p><Button variant="secondary" type="button" onClick={editProfile}>{t('profile')}</Button></div>}
    {ages.length > 0 && <div className="destination-filter-options">
      <select aria-label={t('target_age')} value={shownAge ?? ''} onChange={event => setChosen(event.target.value)}>
        {ages.map(value => <option key={value} value={value}>{t('age')} {value}</option>)}
      </select>
      <select aria-label={t('category')} value={kind} onChange={event => setKind(event.target.value)}>
        <option value="">{t('allGroups')}</option>{options.map(value => <option key={value} value={value}>{t(value)}</option>)}
      </select>
    </div>}
    {rows.length ? <ul className="before-targets">{rows.map(({ entry }) => <li key={entry.id}>
      <button type="button" onClick={() => open(entry)}><span><small>{t(entry.kind)}</small>{entryTitle(entry.data, lang)}</span><ArrowUpRight size={17} /></button>
    </li>)}</ul> : <p>{t(ages.length ? 'noMatch' : 'ageTargetsEmpty')}</p>}
    {choosing && <Modal title={t('planAgeTarget')} t={t} close={() => setChoosing(false)} className="compact-dialog">
      <div className="picker form-stack"><input type="search" aria-label={t('search')} placeholder={t('search')} value={query}
        onChange={event => setQuery(event.target.value)} />
        {candidates.length ? <ul className="target-list">{candidates.map(entry => <li key={entry.id}>
          <button type="button" className="text-link" onClick={() => { setChoosing(false); edit(entry); }}>{entryTitle(entry.data, lang)}</button>
          <span>{t(entry.kind)}</span>
        </li>)}</ul> : <p>{t('noMatch')}</p>}
      </div>
    </Modal>}
  </section>;
}
