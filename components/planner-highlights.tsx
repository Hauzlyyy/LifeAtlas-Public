'use client';

import { ArrowUpRight, CalendarDays, CheckSquare, Timer, BookOpen, BriefcaseBusiness, Flag, Hourglass, Wallet, History } from 'lucide-react';
import type { Translate } from '@/lib/i18n';
import { countdown, habitDue, inRange, isPlanEntry, learningStats, periodRange, savingsLedger, taskProgress } from '@/lib/life-planner';
import { type Entry, type Language } from '@/lib/model';
import { plannerCopy, type PlannerTab } from '@/lib/planner-copy';
import { emptyPlanner } from '@/lib/planner-schema';
import { ageTargets } from '@/lib/planning';

export function PlannerHighlights({ entries, today, lang, t, navigate }: {
  entries: Entry[]; today: string; lang: Language; t: Translate; navigate: (tab: PlannerTab) => void;
}) {
  const state = entries.find(entry => entry.kind === 'settings')?.data.planner ?? emptyPlanner;
  if (state.showWidgets === false) return null;
  const p = plannerCopy(lang);
  const month = periodRange(today, 'month');
  const openTasks = state.tasks.filter(item => !item.completedOn);
  const monthGoals = entries.filter(entry => entry.kind === 'goals' && entry.data.status !== 'completed' && inRange(entry.data.target_date, month));
  const learning = learningStats(state.sessions, month);
  const careers = new Set(entries.filter(entry => entry.kind === 'careers').map(entry => entry.id));
  const career = taskProgress(state.tasks.filter(item => item.entryId && careers.has(item.entryId)));
  const birth = entries.find(entry => entry.kind === 'profile')?.data.birth_date;
  const ages = new Map(ageTargets(entries).map(item => [item.entry.id, item.age]));
  const countdowns = entries.filter(entry => isPlanEntry(entry) && entry.data.status !== 'completed' && entry.data.visit_status !== 'visited')
    .map(entry => countdown(entry, today, birth, ages.get(entry.id))).filter(item => item && item.value >= 0);
  const latest = state.activity[0];
  const savings = savingsLedger(state.deposits);
  const allocated = savings.total ? Number(savings.allocated * 100n / savings.total) : null;
  const widgets = [
    { title: p('focus'), value: openTasks.filter(item => item.due === today).length, tab: 'agenda', icon: CheckSquare },
    { title: p('upcoming'), value: openTasks.filter(item => item.due && item.due > today).length, tab: 'agenda', icon: CalendarDays },
    { title: p('habits'), value: state.habits.length ? state.habits.filter(item => habitDue(item, today) && !item.completions.includes(today)).length : '—', tab: 'habits', icon: Timer },
    { title: p('monthlyGoals'), value: monthGoals.length, tab: 'breakdown', icon: Flag },
    { title: p('learning'), value: learning.sessions ? `${learning.minutes} ${p('minutes')}` : '—', tab: 'learning', icon: BookOpen },
    { title: p('career'), value: career.percent == null ? '—' : `${career.percent}%`, tab: 'career', icon: BriefcaseBusiness },
    { title: p('countdown'), value: countdowns.length, tab: 'life', icon: Hourglass },
    { title: p('savingProgress'), value: allocated == null ? '—' : `${allocated}%`, tab: 'finance', icon: Wallet },
    { title: p('activity'), value: latest ? `${p(latest.kind)} · ${p(latest.action)}` : '—', tab: 'memories', icon: History },
  ] as const;
  return <section className="planner-highlights" aria-label={t('planner')}>
    <div className="section-heading"><h2>{t('planner')}</h2></div>
    <div className="planner-widget-grid">
      {widgets.map(({ title, value, tab, icon: Icon }) => <button type="button" className="panel-section planner-widget" key={title} onClick={() => navigate(tab)}>
        <Icon size={17} strokeWidth={1.6} aria-hidden="true" /><span>{title}</span><strong>{value}</strong><ArrowUpRight size={14} aria-hidden="true" />
      </button>)}
    </div>
  </section>;
}
