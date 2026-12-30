'use client';

import { useState } from 'react';
import { locales } from '@/lib/i18n';
import { entryTitle } from '@/lib/model';
import { addDays, datesIn, habitDue, habitStats, inRange, learningStats, periodRange, stepPeriod, weekday, type DateRange } from '@/lib/life-planner';
import { type PlannerHabit, type PlannerState } from '@/lib/planner-schema';
import { PlannerTasks } from './planner-tasks';
import { AddButton, changeList, Empty, EntryJump, EntryOptions, Notes, optional, PlannerDate, PlannerForm, PlannerPage, PlannerPanel, RecordActions, value, type PlannerProps } from './planner-ui';

const weekdays = [1, 2, 3, 4, 5, 6, 7];

export function Habits({ props }: { props: PlannerProps }) {
  const { state, p, t, today, busy, lang, commit } = props;
  const [current, select] = useState('');
  const [month, setMonth] = useState(today);
  const [draft, setDraft] = useState<PlannerHabit>();
  const [rate, setRate] = useState<PlannerHabit['schedules'][number]['rate']>('daily');
  const [error, setError] = useState(false);
  const active = state.habits.find(item => item.id === current) ?? state.habits[0];
  const label = new Intl.DateTimeFormat(locales[lang], { weekday: 'short', timeZone: 'UTC' });
  const displayMonth = new Intl.DateTimeFormat(locales[lang], { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const range = periodRange(month, 'month');

  function edit(item: PlannerHabit) {
    setError(false);
    setRate(item.schedules.at(-1)?.rate ?? 'daily');
    setDraft(item);
  }
  function save(data: FormData) {
    if (!draft) return;
    const first = draft.schedules[0];
    const last = draft.schedules.at(-1);
    const revision = active?.id === draft.id && draft.completions.includes(today) ? addDays(today, 1) : today;
    const from = first ? (first.from > revision ? first.from : revision) : value(data, 'date');
    const days = rate === 'daily' ? weekdays : data.getAll('weekdays').map(Number);
    if (!days.length || rate === 'weekly' && days.length !== 1) {
      setError(true);
      return;
    }
    const schedules = last?.rate === rate && last.weekdays.join() === days.join()
      ? draft.schedules : [...draft.schedules.filter(item => item.from < from), { from, rate, weekdays: days }];
    const item = { ...draft, title: value(data, 'title'), notes: value(data, 'notes'), schedules };
    void commit({ habits: changeList(state.habits, item) }, 'habit', first ? 'updated' : 'created').then(ok => {
      if (ok) { select(item.id); setDraft(undefined); }
    });
  }
  function record(date: string) {
    if (!active || date > today || !habitDue(active, date)) return;
    const completions = active.completions.includes(date) ? active.completions.filter(item => item !== date) : [...active.completions, date];
    void commit({ habits: changeList(state.habits, { ...active, completions }) }, 'habit', 'recorded');
  }
  return <PlannerPanel title={p('habits')} action={<AddButton name={p('newHabit')} disabled={busy}
    onClick={() => edit({ id: crypto.randomUUID(), title: '', notes: '', schedules: [], completions: [] })} />}>
    {!active ? <Empty p={p} /> : <>
      <label className="planner-label">{p('habit')}<select value={active.id} onChange={event => select(event.target.value)}>
        {state.habits.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      <dl className="planner-stats">{(() => {
        const stats = habitStats(active, today, range);
        return <><div><dt>{p('current')}</dt><dd>{stats.current}</dd></div><div><dt>{p('longest')}</dt><dd>{stats.longest}</dd></div>
          <div><dt>{p('rate')}</dt><dd>{stats.rate == null ? '—' : `${stats.rate}% · ${stats.done}/${stats.due}`}</dd></div></>;
      })()}</dl>
      {active.notes && <p className="preserved">{active.notes}</p>}
      <div className="planner-pager">
        <button type="button" className="text-link" onClick={() => setMonth(stepPeriod(month, 'month', -1))}>{p('earlier')}</button>
        <strong>{displayMonth.format(new Date(month + 'T00:00:00Z'))}</strong>
        <button type="button" className="text-link" onClick={() => setMonth(stepPeriod(month, 'month', 1))}>{p('later')}</button>
      </div>
      <ol className="habit-calendar" aria-label={p('calendar')} style={{ '--first-day': weekday(range.start) } as React.CSSProperties}>
        {datesIn(range).map(date => {
          const done = active.completions.includes(date);
          const due = habitDue(active, date);
          return <li key={date} data-due={due}><button type="button" disabled={busy || date > today || !due}
            aria-pressed={done} aria-current={date === today ? 'date' : undefined} aria-label={date} onClick={() => record(date)}>{Number(date.slice(-2))}</button></li>;
        })}
      </ol>
      <details><summary>{p('history')}</summary>{active.completions.length ? <PlannerPage key={active.id} rows={[...active.completions].sort().reverse()} p={p}>
        {page => <ul className="planner-inline-list">{page.map(date => <li key={date}><PlannerDate date={date} lang={lang} /></li>)}</ul>}
      </PlannerPage> : <Empty p={p} />}</details>
      <RecordActions {...{ p, t, busy }} edit={() => edit(active)} remove={() => void commit({
        habits: state.habits.filter(item => item.id !== active.id),
      }, 'habit', 'removed')} />
    </>}
    {draft && <PlannerForm title={draft.title ? t('edit') : p('newHabit')} {...{ busy, t }} close={() => setDraft(undefined)} submit={save}>
      <label>{t('title')}<input name="title" required maxLength={160} defaultValue={draft.title} /></label>
      {!draft.schedules.length && <label>{p('date')}<input name="date" type="date" required defaultValue={today} /></label>}
      <label>{p('recurrence')}<select value={rate} onChange={event => { setRate(event.target.value as typeof rate); setError(false); }}>
        <option value="daily">{p('daily')}</option><option value="weekly">{p('weekly')}</option><option value="custom">{p('custom')}</option>
      </select></label>
      {rate !== 'daily' && <div className="planner-choice" key={rate} role="group" aria-label={p('days')}>{weekdays.map(day => <label key={day}>
        <input name="weekdays" value={day} type={rate === 'weekly' ? 'radio' : 'checkbox'}
          defaultChecked={draft.schedules.at(-1)?.rate === rate && draft.schedules.at(-1)?.weekdays.includes(day)} />
        {label.format(new Date(addDays('2026-01-05', day - 1) + 'T00:00:00Z'))}</label>)}</div>}
      {error && <p role="alert">{p('days')}</p>}
      <Notes label={t('notes')} initial={draft.notes} />
    </PlannerForm>}
  </PlannerPanel>;
}

type StudySession = PlannerState['sessions'][number];
type Career = PlannerState['careers'][number];

export function Learning({ props, range }: { props: PlannerProps; range: DateRange }) {
  const { entries, today, state, p, t, lang, open, busy, commit } = props;
  const [skillId, setSkill] = useState('');
  const [draft, setDraft] = useState<StudySession>();
  const skills = entries.filter(entry => entry.kind === 'skills');
  const skill = skills.find(entry => entry.id === skillId);
  const sessions = state.sessions.filter(item => (!skill || item.skillId === skill.id) && inRange(item.date, range)).sort((a, b) => b.date.localeCompare(a.date));
  const stats = learningStats(sessions);
  return <>
    <PlannerPanel title={p('learning')} action={<AddButton name={p('newSession')} disabled={busy} onClick={() => setDraft({
      id: crypto.randomUUID(), title: '', date: today, minutes: 30, notes: '', skillId: skill?.id ?? null, resource: null,
    })} />}>
      <label className="planner-label">{t('skills')}<select value={skillId} onChange={event => setSkill(event.target.value)}>
        <EntryOptions entries={skills} {...{ lang, p }} /></select></label>
      <dl className="planner-stats">
        <div><dt>{p('sessions')}</dt><dd>{stats.sessions}</dd></div>
        <div><dt>{p('minutes')}</dt><dd>{stats.minutes}</dd></div>
        <div><dt>{p('studyDays')}</dt><dd>{stats.days}</dd></div>
      </dl>
      {sessions.length ? <PlannerPage key={skillId + range.start} rows={sessions} p={p}>{page => <ul className="planner-records">{page.map(item => <li key={item.id}>
        <strong>{item.title}</strong><p className="planner-meta"><PlannerDate date={item.date} lang={lang} /> · {item.minutes} {p('minutes')}</p>
        <EntryJump entry={skills.find(entry => entry.id === item.skillId)} {...{ lang, open }} />
        {item.notes && <p className="preserved">{item.notes}</p>}
        {item.resource && <a href={item.resource} className="text-link" rel="noreferrer" target="_blank">{p('resource')}</a>}
        <RecordActions {...{ t, p, busy }} edit={() => setDraft(item)} remove={() => void commit({ sessions: state.sessions.filter(row => row.id !== item.id) }, 'learning', 'removed')} />
      </li>)}</ul>}</PlannerPage> : <Empty p={p} />}
      {draft && <PlannerForm title={draft.title ? t('edit') : p('newSession')} {...{ t, busy }} close={() => setDraft(undefined)} submit={data => {
        const item = { ...draft, title: value(data, 'title'), date: value(data, 'date'), minutes: Number(value(data, 'minutes')),
          skillId: optional(data, 'skill'), resource: optional(data, 'resource'), notes: value(data, 'notes') };
        void commit({ sessions: changeList(state.sessions, item) }, 'learning', draft.title ? 'updated' : 'recorded').then(ok => { if (ok) setDraft(undefined); });
      }}>
        <label>{t('title')}<input name="title" required maxLength={160} defaultValue={draft.title} /></label>
        <div className="planner-fields">
          <label>{p('date')}<input name="date" type="date" required max={today} defaultValue={draft.date} /></label>
          <label>{p('minutes')}<input name="minutes" type="number" min={1} max={1440} step={1} required defaultValue={draft.minutes} /></label>
        </div>
        <label>{t('skills')}<select name="skill" defaultValue={draft.skillId ?? ''}><EntryOptions entries={skills} {...{ lang, p }} /></select></label>
        <label>{p('resource')}<input name="resource" type="url" defaultValue={draft.resource ?? ''} maxLength={1000} /></label>
        <Notes label={t('notes')} initial={draft.notes} />
      </PlannerForm>}
    </PlannerPanel>
    {skill && <PlannerTasks key={skill.id} props={props} linked={skill} domain="learning" initialKind="practice" />}
  </>;
}

export function Careers({ props }: { props: PlannerProps }) {
  const { entries, state, p, t, lang, open, busy, commit } = props;
  const [path, setPath] = useState('');
  const [editing, setEditing] = useState(false);
  const options = entries.filter(entry => entry.kind === 'careers');
  const career = options.find(entry => entry.id === path) ?? options[0];
  const skills = entries.filter(entry => entry.kind === 'skills');
  const configuration = state.careers.find(entry => entry.entryId === career?.id);
  return <>
    <PlannerPanel title={p('career')} action={career && <AddButton name={p('pathway')} disabled={busy} onClick={() => setEditing(true)} />}>
      {!career ? <Empty p={p} /> : <>
        <label className="planner-label">{p('career')}<select value={career.id} onChange={event => setPath(event.target.value)}>
          <EntryOptions entries={options} {...{ lang, p }} required /></select></label>
        <EntryJump entry={career} {...{ lang, open }} />
        {configuration?.pathway && <p className="preserved">{configuration.pathway}</p>}
        {configuration?.resource && <a className="text-link" href={configuration.resource} target="_blank" rel="noreferrer">{p('resource')}</a>}
        {configuration?.skillIds.length ? <section><h3>{p('skillSet')}</h3><ul className="planner-inline-list">
          {skills.filter(skill => configuration.skillIds.includes(skill.id)).map(skill => <li key={skill.id}><EntryJump entry={skill} {...{ lang, open }} /></li>)}
        </ul></section> : null}
      </>}
      {career && editing && <PlannerForm title={p('pathway')} {...{ busy, t }} close={() => setEditing(false)} submit={data => {
        const item: Career = { entryId: career.id, pathway: value(data, 'pathway'), resource: optional(data, 'resource'), skillIds: data.getAll('skills').map(String) };
        void commit({ careers: [...state.careers.filter(row => row.entryId !== career.id), item] }, 'career', configuration ? 'updated' : 'created')
          .then(ok => { if (ok) setEditing(false); });
      }}>
        <Notes name="pathway" label={p('pathway')} initial={configuration?.pathway} />
        <label>{p('resource')}<input name="resource" type="url" maxLength={1000} defaultValue={configuration?.resource ?? ''} /></label>
        <fieldset className="planner-skill-choices"><legend>{p('skillSet')}</legend>
          {skills.map(skill => <label key={skill.id}><input type="checkbox" name="skills" value={skill.id} defaultChecked={configuration?.skillIds.includes(skill.id)} />
            {entryTitle(skill.data, lang)}</label>)}
        </fieldset>
      </PlannerForm>}
    </PlannerPanel>
    {career && <PlannerTasks key={career.id} props={props} linked={career} domain="career" initialKind="milestone" />}
  </>;
}
