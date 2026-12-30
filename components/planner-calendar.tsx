'use client';

import { calendarGroups, weekday, type Period } from '@/lib/life-planner';
import { locales } from '@/lib/i18n';
import type { Language } from '@/lib/model';

export type CalendarMarker = { id: string; date: string; title: string; kind: 'task' | 'goal' | 'memory' | 'achievement' | 'habit' | 'learning'; action?: () => void };

export default function PlannerCalendar({ anchor, period, today, markers, lang, countLabel }: {
  anchor: string; today: string; period: Period; markers: CalendarMarker[]; lang: Language; countLabel: string;
}) {
  const month = new Intl.DateTimeFormat(locales[lang], { month: 'long', timeZone: 'UTC' });
  const day = new Intl.DateTimeFormat(locales[lang], { day: 'numeric', weekday: 'short', timeZone: 'UTC' });
  const full = new Intl.DateTimeFormat(locales[lang], { dateStyle: 'full', timeZone: 'UTC' });
  const rows = calendarGroups(anchor, period);
  const grouped = new Map<string, CalendarMarker[]>();
  for (const marker of markers) {
    const key = period === 'year' ? marker.date.slice(0, 7) + '-01' : marker.date;
    const group = grouped.get(key) ?? [];
    group.push(marker);
    grouped.set(key, group);
  }
  return <ol className="planner-calendar" data-period={period}
    style={{ '--first-day': weekday(rows[0].start) } as React.CSSProperties}>
    {rows.map(({ start, end }) => {
      const date = new Date(start + 'T00:00:00Z');
      const items = grouped.get(start) ?? [];
      return <li key={start} data-current={today >= start && today < end}>
        <time dateTime={start} aria-current={start === today ? 'date' : undefined} title={full.format(date)}>
          {period === 'year' ? month.format(date) : day.format(date)}
        </time>
        {items.length > 0 && <details>
          <summary>{items.length} {countLabel}</summary>
          <ul>{items.map(item => <li key={item.id} data-marker={item.kind}>
            {item.action ? <button type="button" className="text-link" onClick={item.action}>{item.title}</button> : item.title}
          </li>)}</ul>
        </details>}
      </li>;
    })}
  </ol>;
}
