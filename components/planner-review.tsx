'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { activeChapter, currentAge, entryTitle, type Entry } from '@/lib/model';
import { locales } from '@/lib/i18n';
import { countdown, differenceDays, habitStats, inRange, isPlanEntry, learningStats, percentage, periodRange, savingsLedger, validDate, type Period } from '@/lib/life-planner';
import type { PlannerState } from '@/lib/planner-schema';
import { ageTargets } from '@/lib/planning';
import type { CalendarMarker } from './planner-calendar';
import { AddButton, changeList, Empty, EntryJump, EntryOptions, integer, Notes, optional, PlannerDate, PlannerForm, PlannerPanel, RecordActions, value, type PlannerProps } from './planner-ui';

const Calendar = dynamic(() => import('./planner-calendar'), { ssr: false, loading: () => <div className="planner-skeleton" aria-busy="true" /> });
const achieved = (entry: Entry) => entry.kind === 'achievements' || entry.data.status === 'completed' || entry.data.visit_status === 'visited';

function entryMarkers(props: PlannerProps, includeMemories: boolean): CalendarMarker[] {
  const out: CalendarMarker[] = [];
  for (const entry of props.entries) {
    const achievement = entry.kind === 'achievements';
    const date = achievement ? entry.data.achieved_date : isPlanEntry(entry) ? entry.data.target_date : null;
    if (date) out.push({ id: entry.id, date, title: entryTitle(entry.data, props.lang), kind: achievement ? 'achievement' : 'goal', action: () => props.open(entry) });
  }
  for (const item of props.state.tasks) if (item.due) out.push({ id: 'task-' + item.id, date: item.due, title: item.title, kind: 'task' });
  if (includeMemories) for (const item of props.state.memories) out.push({ id: 'memory-' + item.id, date: item.date, title: item.title, kind: 'memory' });
  return out;
}

export function AgendaCalendar({ props, anchor, period }: { props: PlannerProps; anchor: string; period: Period }) {
  return <PlannerPanel title={props.p('calendar')}>
    <Calendar anchor={anchor} period={period} today={props.today} lang={props.lang} markers={entryMarkers(props, false)} countLabel={props.p('calendarItems')} />
  </PlannerPanel>;
}

export function LifeCalendar({ props, anchor, period }: { props: PlannerProps; anchor: string; period: Period }) {
  const { state, t, p, lang, today, entries, busy, open, edit, commit } = props;
  const [horizon, setHorizon] = useState(false);
  const [showWidgets, setShowWidgets] = useState(false);
  const birth = entries.find(entry => entry.kind === 'profile')?.data.birth_date;
  const age = currentAge(birth, today);
  const chapter = activeChapter(entries, today);
  const ages = new Map(ageTargets(entries).map(item => [item.entry.id, item.age]));
  const targets = entries.filter(entry => isPlanEntry(entry) && !achieved(entry)).flatMap(entry => {
    const targetAge = entry.data.target_age ?? ages.get(entry.id);
    const result = countdown(entry, today, birth, targetAge);
    return result ? [{ entry, targetAge, ...result }] : [];
  });
  const chapters = state.horizon == null ? [] : entries.filter(entry =>
    entry.kind === 'chapter' && entry.data.age != null && entry.data.age >= (age ?? 0) && entry.data.age <= state.horizon!);
  return <>
    <PlannerPanel title={p('life')} action={<AddButton name={p('plannerOptions')} onClick={() => {
      setShowWidgets(state.showWidgets !== false); setHorizon(true);
    }} disabled={busy} />}>
      <dl className="planner-stats">
        <div><dt>{t('age')}</dt><dd>{age ?? '—'}</dd></div>
        <div><dt>{t('chapter')}</dt><dd>{chapter ? <EntryJump entry={chapter} {...{ lang, open }} /> : '—'}</dd></div>
        <div><dt>{p('horizon')}</dt><dd>{state.horizon ?? '—'}</dd></div>
      </dl>
      {!birth && <p className="planner-meta">{t('birthDateNeeded')}</p>}
      {state.horizon != null && <details><summary>{p('horizon')}</summary>
        {chapters.length ? <ul className="planner-inline-list">{chapters.map(item => <li key={item.id}><EntryJump entry={item} {...{ lang, open }} /></li>)}</ul> : <Empty p={p} />}
      </details>}
      <Calendar anchor={anchor} period={period === 'day' ? 'week' : period} today={today} lang={lang}
        markers={entryMarkers(props, true)} countLabel={p('calendarItems')} />
    </PlannerPanel>
    <PlannerPanel title={p('countdown')}>
      {targets.length ? <ul className="planner-records">{targets.map(({ entry, targetAge, unit, value }) => <li key={entry.id}>
        <strong><EntryJump {...{ entry, lang, open }} /></strong>
        <p className="planner-meta">
          {unit === 'day' ? <PlannerDate date={entry.data.target_date} lang={lang} /> : unit === 'year' ? entry.data.target_year : targetAge}
          {' · '}{p(unit === 'day' ? 'daysLeft' : unit === 'year' ? 'yearDistance' : 'ageDistance')} {value}
          {value < 0 && <> · {p('overdue')}</>}
        </p>
        <button className="text-link" type="button" onClick={() => edit(entry)}>{p('reschedule')}</button>
      </li>)}</ul> : <Empty p={p} />}
    </PlannerPanel>
    {horizon && <PlannerForm title={p('plannerOptions')} {...{ busy, t }} close={() => setHorizon(false)} submit={data => {
      void commit({ horizon: integer(data, 'horizon') ?? undefined, showWidgets }, 'countdown', 'updated').then(ok => { if (ok) setHorizon(false); });
    }}>
      <label>{p('horizon')}<input name="horizon" type="number" min={1} max={150} step={1} defaultValue={state.horizon} /></label>
      <p className="planner-meta">{p('horizonNote')}</p>
      <label className="planner-check"><input type="checkbox" checked={showWidgets} onChange={event => setShowWidgets(event.target.checked)} />{p('showWidgets')}</label>
    </PlannerForm>}
  </>;
}

type Reflection = PlannerState['reflections'][number];

export function ReflectionPanel({ props, anchor }: { props: PlannerProps; anchor: string }) {
  const { state, entries, t, p, lang, today, busy, commit } = props;
  const [period, setPeriod] = useState<Reflection['period']>('week');
  const [editing, setEditing] = useState(false);
  const { start } = periodRange(anchor, period);
  const existing = state.reflections.find(row => row.period === period && row.date === start);
  const range = periodRange(anchor, 'year');
  const year = range.start.slice(0, 4);
  const sessions = learningStats(state.sessions, range);
  const habits = state.habits.map(habit => habitStats(habit, today, range));
  const consistency = percentage(habits.reduce((sum, row) => sum + row.done, 0), habits.reduce((sum, row) => sum + row.due, 0));
  const deposits = state.deposits.filter(row => inRange(row.date, range));
  const ledger = savingsLedger(deposits);
  const done = entries.filter(entry => achieved(entry) && inRange(entry.data.achieved_date, range));
  const summary = (kind: Entry['kind']) => {
    const group = entries.filter(entry => entry.kind === kind);
    return group.length ? `${group.filter(achieved).length} / ${group.length}` : '—';
  };
  const reflected = state.reflections.filter(item => inRange(item.date, range)).sort((a, b) => b.date.localeCompare(a.date));
  return <>
    <PlannerPanel title={p('reflection')} action={<AddButton name={existing ? t('edit') : p('reflection')} disabled={busy} onClick={() => setEditing(true)} />}>
      <label className="planner-label">{p('reportPeriod')}<select value={period} onChange={event => setPeriod(event.target.value as Reflection['period'])}>
        <option value="week">{p('week')}</option><option value="month">{p('month')}</option><option value="year">{p('year')}</option>
      </select></label>
      <p className="planner-meta"><PlannerDate date={start} lang={lang} /></p>
      {existing ? <><p className="preserved">{existing.notes}</p>
        <RecordActions {...{ t, p, busy }} edit={() => setEditing(true)} remove={() => void commit({
          reflections: state.reflections.filter(row => row.id !== existing.id),
        }, 'reflection', 'removed')} />
      </> : <Empty p={p} />}
    </PlannerPanel>
    <PlannerPanel title={p('review')}>
      <p className="planner-meta">{p('selectedYear')} · {year}</p>
      <dl className="planner-stats">
        <div><dt>{t('goals')}</dt><dd>{done.filter(entry => entry.kind === 'goals').length}</dd></div>
        <div><dt>{t('achievements')}</dt><dd>{done.filter(entry => entry.kind === 'achievements').length}</dd></div>
        <div><dt>{p('habits')} · {p('rate')}</dt><dd>{consistency == null ? '—' : `${consistency}%`}</dd></div>
        <div><dt>{p('learning')} · {p('minutes')}</dt><dd>{sessions.minutes}</dd></div>
        <div><dt>{p('sessions')}</dt><dd>{sessions.sessions}</dd></div>
        <div><dt>{p('deposit')}</dt><dd>{deposits.length ? new Intl.NumberFormat(locales[lang], { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(ledger.total) : '—'}</dd></div>
      </dl>
      {reflected.length ? <ul className="planner-records">{reflected.map(item => <li key={item.id}><strong>{p(item.period)}</strong>
        <p className="planner-meta"><PlannerDate date={item.date} lang={lang} /></p><p className="preserved">{item.notes}</p></li>)}</ul> : <Empty p={p} />}
    </PlannerPanel>
    <PlannerPanel title={p('analytics')}>
      <p className="planner-meta">{p('overall')}</p>
      <dl className="planner-stats">
        {(['goals', 'international', 'indonesia', 'wishlist', 'experiences'] as const).map(kind => <div key={kind}><dt>{t(kind)}</dt><dd>{summary(kind)}</dd></div>)}
      </dl>
    </PlannerPanel>
    {editing && <PlannerForm title={p('reflection')} {...{ busy, t }} close={() => setEditing(false)} submit={data => {
      const next: Reflection = { id: existing?.id ?? crypto.randomUUID(), period, date: start, notes: value(data, 'notes') };
      void commit({ reflections: changeList(state.reflections, next) }, 'reflection', existing ? 'updated' : 'created').then(ok => { if (ok) setEditing(false); });
    }}><Notes label={p('reflectPrompt')} required initial={existing?.notes} /></PlannerForm>}
  </>;
}

type Memory = PlannerState['memories'][number];

export function Memories({ props }: { props: PlannerProps }) {
  const { entries, state, t, p, lang, today, busy, open, commit } = props;
  const [draft, setDraft] = useState<Memory>();
  const [selected, select] = useState('');
  const options = entries.filter(entry => entry.kind !== 'settings' && entry.kind !== 'profile');
  const entry = options.find(item => item.id === selected);
  const related = !entry ? [] : options.filter(item => entry.related.includes(item.id) || item.related.includes(entry.id));
  const letters = entries.filter(item => item.kind === 'letters' && item.data.target_date && validDate(item.data.target_date));
  const locked = !!draft?.unlock && draft.unlock > today;
  return <>
    <PlannerPanel title={p('memory')} action={<AddButton name={p('newMemory')} disabled={busy} onClick={() => setDraft({
      id: crypto.randomUUID(), title: '', date: today, unlock: null, notes: '', entryId: null,
    })} />}>
      <p className="planner-meta">{p('privateLabel')} · {p('capsulePrivate')}</p>
      {state.memories.length ? <ul className="planner-records">{[...state.memories].sort((a, b) => b.date.localeCompare(a.date)).map(item => <li key={item.id}>
        <strong>{item.title}</strong><p className="planner-meta"><PlannerDate date={item.date} lang={lang} /></p>
        <EntryJump entry={options.find(row => row.id === item.entryId)} {...{ lang, open }} />
        {item.unlock && item.unlock > today ? <p>{t('locked')} · <PlannerDate date={item.unlock} lang={lang} /></p> : <p className="preserved">{item.notes}</p>}
        <RecordActions {...{ t, p, busy }} edit={() => setDraft(item)} remove={() => void commit({ memories: state.memories.filter(row => row.id !== item.id) }, 'memory', 'removed')} />
      </li>)}</ul> : <Empty p={p} />}
    </PlannerPanel>
    <PlannerPanel title={p('futureCountdown')}>
      <p className="planner-meta">{p('capsulePrivate')}</p>
      {letters.length ? <ul className="planner-records">{letters.map(item => {
        const days = differenceDays(today, item.data.target_date!);
        return <li key={item.id}><strong><EntryJump entry={item} {...{ lang, open }} /></strong>
          <p className="planner-meta"><PlannerDate date={item.data.target_date} lang={lang} /> · {days > 0 ? `${p('daysLeft')} ${days}` : t('unlock')}</p></li>;
      })}</ul> : <Empty p={p} />}
    </PlannerPanel>
    <PlannerPanel title={p('connections')}>
      <label className="planner-label">{p('matching')}<select value={selected} onChange={event => select(event.target.value)}>
        <EntryOptions entries={options} {...{ lang, p }} /></select></label>
      {entry && <ul className="planner-connections">
        {related.map(item => <li key={item.id}><EntryJump entry={item} {...{ lang, open }} /></li>)}
        {state.tasks.filter(item => item.entryId === entry.id).map(item => <li key={item.id}>{item.title} · {p(item.kind)}</li>)}
        {state.memories.filter(item => item.entryId === entry.id).map(item => <li key={item.id}>{item.title} · {p('memory')}</li>)}
      </ul>}
      {(!entry || !related.length && !state.tasks.some(item => item.entryId === entry.id) && !state.memories.some(item => item.entryId === entry.id)) && <Empty p={p} />}
    </PlannerPanel>
    <PlannerPanel title={p('activity')}>
      {state.activity.length ? <ul className="planner-activity">{state.activity.map(item => <li key={item.id}>
        <span>{p(item.kind)} · {p(item.action)}</span><PlannerDate date={item.date} lang={lang} /></li>)}</ul> : <Empty p={p} />}
    </PlannerPanel>
    {draft && <PlannerForm title={draft.title ? t('edit') : p('newMemory')} {...{ busy, t }} close={() => setDraft(undefined)} submit={data => {
      const item = { ...draft, title: value(data, 'title'), date: value(data, 'date'), unlock: locked ? draft.unlock : optional(data, 'unlock'),
        notes: locked ? draft.notes : value(data, 'notes'), entryId: optional(data, 'entry') };
      void commit({ memories: changeList(state.memories, item) }, 'memory', draft.title ? 'updated' : 'created').then(ok => { if (ok) setDraft(undefined); });
    }}>
      <label>{t('title')}<input name="title" maxLength={160} defaultValue={draft.title} required /></label>
      <div className="planner-fields"><label>{p('date')}<input name="date" type="date" defaultValue={draft.date} required /></label>
        <label>{p('capsuleDate')}<input name="unlock" type="date" defaultValue={draft.unlock ?? ''} disabled={locked} /></label></div>
      <label>{p('matching')}<select name="entry" defaultValue={draft.entryId ?? ''}><EntryOptions entries={options} {...{ lang, p }} /></select></label>
      {locked ? <p>{t('locked')}</p> : <Notes label={t('notes')} initial={draft.notes} />}
    </PlannerForm>}
  </>;
}
