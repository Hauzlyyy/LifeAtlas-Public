'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { periodRange, periods, stepPeriod, validDate, type Period } from '@/lib/life-planner';
import { plannerCopy, plannerTabs, type PlannerTab } from '@/lib/planner-copy';
import { plannerSchema } from '@/lib/planner-schema';
import { settingsCapacity } from '@/lib/planner-limits';
import { PlannerTasks } from './planner-tasks';
import { PlannerDate, PlannerError, type PlannerProps } from './planner-ui';

function Loading() {
  return <div className="planner-skeleton" aria-busy="true" />;
}

const AgendaCalendar = dynamic(() => import('./planner-review').then(module => module.AgendaCalendar), { ssr: false, loading: Loading });
const LifeCalendar = dynamic(() => import('./planner-review').then(module => module.LifeCalendar), { ssr: false, loading: Loading });
const Reflection = dynamic(() => import('./planner-review').then(module => module.ReflectionPanel), { ssr: false, loading: Loading });
const Memories = dynamic(() => import('./planner-review').then(module => module.Memories), { ssr: false, loading: Loading });
const Finance = dynamic(() => import('./planner-finance'), { ssr: false, loading: Loading });
const Habits = dynamic(() => import('./planner-tracking').then(module => module.Habits), { ssr: false, loading: Loading });
const Learning = dynamic(() => import('./planner-tracking').then(module => module.Learning), { ssr: false, loading: Loading });
const Careers = dynamic(() => import('./planner-tracking').then(module => module.Careers), { ssr: false, loading: Loading });

export default function PlannerWorkspace({ save, tab, navigate, ...input }: Omit<PlannerProps, 'p' | 'commit'> & {
  save: (state: PlannerProps['state']) => Promise<boolean>; tab: PlannerTab; navigate: (tab: PlannerTab) => void;
}) {
  const { t, lang, state, today } = input;
  const p = plannerCopy(lang);
  const [chosen, setChosen] = useState<string>();
  const [period, setPeriod] = useState<Period>(tab === 'agenda' ? 'day' : 'month');
  const [calendar, showCalendar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const anchor = chosen ?? today;
  const visiblePeriod = tab === 'reflection' ? 'year' : tab === 'life' && period === 'day' ? 'month' : period;
  const range = periodRange(anchor, visiblePeriod);
  const commit: PlannerProps['commit'] = async (patch, kind, action) => {
    setError(null);
    const result = plannerSchema.safeParse({ ...state, ...patch,
      activity: [{ date: today, id: crypto.randomUUID(), kind, action }, ...state.activity].slice(0, 100),
    });
    if (!result.success) { setError(p('invalid')); return false; }
    const preferences = input.entries.find(entry => entry.kind === 'settings');
    const entry = { ...(preferences ?? { id: 'settings', kind: 'settings', related: [] }),
      data: { title: 'Settings', status: 'unconfirmed', ...preferences?.data, planner: result.data } };
    if (settingsCapacity(entry).overLimit) { setError(p('storageLimit')); return false; }
    const ok = await save(result.data);
    if (!ok) setError(p('writeFailed'));
    return ok;
  };
  const props = { ...input, p, commit };
  const showPeriod = ['agenda', 'learning', 'life', 'reflection'].includes(tab);
  const step = (direction: -1 | 1) => {
    const next = stepPeriod(anchor, visiblePeriod, direction);
    if (next >= '0002-01-01' && next <= '9998-12-31') setChosen(next);
  };
  return <div className="planner-workspace" onClickCapture={() => { if (error) setError(null); }}>
    <header className="planner-heading">
      <p className="eyebrow"><LockKeyhole size={14} aria-hidden="true" />{p('privateLabel')}</p>
      <h1>{t('planner')}</h1>
      <p className="planner-meta">{p('timeZone')} · <PlannerDate date={today} lang={lang} /></p>
    </header>
    <nav className="planner-tabs" aria-label={t('planner')}>
      {plannerTabs.map(item => <button key={item} type="button" aria-pressed={tab === item} onClick={() => navigate(item)}>{p(item)}</button>)}
    </nav>
    {showPeriod && <div className="planner-toolbar">
      <label>{p('date')}<input type="date" value={anchor} min="0002-01-01" max="9998-12-31" onChange={event => {
        if (validDate(event.target.value) && event.target.validity.valid) setChosen(event.target.value);
      }} /></label>
      {tab !== 'reflection' && <label>{p('period')}<select value={visiblePeriod} onChange={event => setPeriod(event.target.value as Period)}>
        {periods.filter(item => item !== 'day' || tab !== 'life').map(item => <option key={item} value={item}>{p(item)}</option>)}</select></label>}
      <div className="planner-actions">
        <button type="button" className="text-link" onClick={() => step(-1)}>{p('earlier')}</button>
        <button type="button" className="text-link" onClick={() => setChosen(undefined)}>{p('today')}</button>
        <button type="button" className="text-link" onClick={() => step(1)}>{p('later')}</button>
        {tab === 'agenda' && <button type="button" className="text-link" aria-pressed={calendar} onClick={() => showCalendar(!calendar)}>{p('calendar')}</button>}
      </div>
    </div>}
    {error && <p className="planner-error" role="alert">{error}</p>}
    <PlannerError value={error}>
      {tab === 'agenda' && <>{calendar && <AgendaCalendar {...{ props, anchor, period }} />}<PlannerTasks {...{ props, range, anchor }} /></>}
      {tab === 'breakdown' && <PlannerTasks key={tab} props={props} breakdown />}
      {tab === 'habits' && <Habits props={props} />}
      {tab === 'learning' && <Learning {...{ props, range }} />}
      {tab === 'career' && <Careers props={props} />}
      {tab === 'finance' && <Finance props={props} />}
      {tab === 'life' && <LifeCalendar {...{ props, anchor }} period={visiblePeriod} />}
      {tab === 'reflection' && <Reflection {...{ props, anchor }} />}
      {tab === 'memories' && <Memories props={props} />}
    </PlannerError>
  </div>;
}
