'use client';

import { createContext, useContext, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUpRight, CalendarDays, Plus } from 'lucide-react';
import type { Translate } from '@/lib/i18n';
import { entryTitle, type Entry, type Language } from '@/lib/model';
import type { PlannerCopy } from '@/lib/planner-copy';
import type { ActivityAction, ActivityKind, PlannerState } from '@/lib/planner-schema';
import { displayDate } from './atlas-data';
import { Modal, useDraftGuard } from './editor';
import { Button } from './ui';

export type PlannerProps = {
  state: PlannerState; entries: Entry[]; today: string; t: Translate; p: PlannerCopy; lang: Language; busy: boolean;
  commit: (patch: Partial<PlannerState>, kind: ActivityKind, action: ActivityAction) => Promise<boolean>;
  open: (entry: Entry) => void; edit: (entry: Entry) => void;
};
export const PlannerError = createContext<string | null>(null);

export function PlannerPage<T>({ rows, p, children }: { rows: T[]; p: PlannerCopy; children: (page: T[]) => ReactNode }) {
  const [requested, setRequested] = useState(0);
  const pageSize = 40;
  const last = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const index = Math.min(requested, last);
  return <>
    {children(rows.slice(index * pageSize, (index + 1) * pageSize))}
    {last > 0 && <div className="planner-pager">
      <button type="button" className="text-link" disabled={index === 0} onClick={() => setRequested(index - 1)}>{p('previousPage')}</button>
      <output>{index + 1} / {last + 1}</output>
      <button type="button" className="text-link" disabled={index === last} onClick={() => setRequested(index + 1)}>{p('nextPage')}</button>
    </div>}
  </>;
}

export function changeList<T extends { id: string }>(rows: T[], item: T) {
  return rows.some(row => row.id === item.id) ? rows.map(row => row.id === item.id ? item : row) : [...rows, item];
}

export const value = (data: FormData, key: string) => String(data.get(key) ?? '').trim();
export const optional = (data: FormData, key: string) => value(data, key) || null;
export const integer = (data: FormData, key: string) => optional(data, key) == null ? null : Number(value(data, key));

export function PlannerPanel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <section className="panel-section planner-panel">
    <header><h2>{title}</h2>{action}</header>{children}
  </section>;
}

export function AddButton({ name, onClick, disabled = false }: { name: string; onClick: () => void; disabled?: boolean }) {
  return <Button type="button" variant="secondary" onClick={onClick} disabled={disabled}><Plus size={15} />{name}</Button>;
}

export function Empty({ p }: { p: PlannerCopy }) {
  return <div className="planner-empty"><CalendarDays size={23} strokeWidth={1.4} aria-hidden="true" /><p>{p('noRecords')}</p></div>;
}

export function EntryOptions({ entries, lang, p, required = false }: {
  entries: Entry[]; lang: Language; p: PlannerCopy; required?: boolean;
}) {
  return <><option value="">{required ? '—' : p('noLink')}</option>
    {entries.map(entry => <option key={entry.id} value={entry.id}>{entryTitle(entry.data, lang)}</option>)}</>;
}

export function EntryJump({ entry, lang, open }: { entry?: Entry; lang: Language; open: (entry: Entry) => void }) {
  return entry ? <button type="button" className="text-link" onClick={() => open(entry)}>
    {entryTitle(entry.data, lang)} <ArrowUpRight size={13} aria-hidden="true" />
  </button> : null;
}

export function PlannerDate({ date, lang }: { date?: string | null; lang: Language }) {
  return date ? <time dateTime={date}>{displayDate(date, lang)}</time> : null;
}

export function PlannerForm({ title, children, close, submit, busy, t, changed = false }: {
  changed?: boolean;
  title: string; children: ReactNode; close: () => void; submit: (data: FormData) => void; busy: boolean; t: Translate;
}) {
  const error = useContext(PlannerError);
  const [edited, setEdited] = useState(false);
  const requestClose = useDraftGuard(edited || changed, busy, close, t);
  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy) submit(new FormData(event.currentTarget));
  }
  return <Modal title={title} close={requestClose} t={t} className="planner-dialog">
    <form className="form-stack planner-form" onChange={() => setEdited(true)} onSubmit={submitForm}>
      <fieldset disabled={busy} className="form-stack">{children}</fieldset>
      {error && <p className="planner-error" role="alert">{error}</p>}
      <div className="planner-actions"><Button variant="secondary" type="button" disabled={busy} onClick={requestClose}>{t('cancel')}</Button>
        <Button type="submit" disabled={busy}>{t(busy ? 'savingNow' : 'save')}</Button></div>
    </form>
  </Modal>;
}

export function Notes({ label, name = 'notes', initial = '', required = false, maxLength = 4000 }: {
  label: string; name?: string; initial?: string; required?: boolean; maxLength?: number;
}) {
  return <label>{label}<textarea name={name} rows={4} maxLength={maxLength} defaultValue={initial} required={required} /></label>;
}

export function RecordActions({ t, p, edit, remove, busy }: {
  t: Translate; p: PlannerCopy; edit: () => void; remove: () => void; busy: boolean;
}) {
  return <div className="planner-actions">
    <button className="text-link" type="button" onClick={edit} disabled={busy}>{t('edit')}</button>
    <button className="text-link" type="button" disabled={busy} onClick={() => { if (window.confirm(p('removeConfirm'))) remove(); }}>{t('remove')}</button>
  </div>;
}
