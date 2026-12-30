import { currentAge, type Entry } from './model.ts';
import type { PlannerHabit, PlannerState, PlannerTask } from './planner-schema.ts';

export const periods = ['day', 'week', 'month', 'year'] as const;
export type Period = typeof periods[number];
export type DateRange = { start: string; end: string };
const dayMs = 86400000;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (date: string) => new Date(date + 'T00:00:00Z');

export function validDate(date: string) {
  const time = utc(date);
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(time.valueOf()) && iso(time) === date;
}

export function addDays(date: string, count: number) {
  return iso(new Date(utc(date).valueOf() + count * dayMs));
}

export function differenceDays(from: string, to: string) {
  return (utc(to).valueOf() - utc(from).valueOf()) / dayMs;
}

export function weekday(date: string) {
  return utc(date).getUTCDay() || 7;
}

function nextMonth(start: string, count: number) {
  const date = utc(start);
  date.setUTCMonth(date.getUTCMonth() + count, 1);
  return iso(date);
}

export function periodRange(anchor: string, period: Period): DateRange {
  if (period === 'day') return { start: anchor, end: addDays(anchor, 1) };
  if (period === 'week') {
    const start = addDays(anchor, 1 - weekday(anchor));
    return { start, end: addDays(start, 7) };
  }
  const start = period === 'month' ? anchor.slice(0, 7) + '-01' : anchor.slice(0, 4) + '-01-01';
  return { start, end: nextMonth(start, period === 'month' ? 1 : 12) };
}

export function stepPeriod(anchor: string, period: Period, direction: -1 | 1) {
  const { start, end } = periodRange(anchor, period);
  return direction > 0 ? end : periodRange(addDays(start, -1), period).start;
}

export function inRange(date: string | null | undefined, range: DateRange) {
  return !!date && date >= range.start && date < range.end;
}

export function datesIn(range: DateRange) {
  return Array.from({ length: Math.max(0, differenceDays(range.start, range.end)) }, (_, i) => addDays(range.start, i));
}

export function calendarGroups(anchor: string, period: Period): DateRange[] {
  const range = periodRange(anchor, period);
  return period === 'year' ? Array.from({ length: 12 }, (_, i) => periodRange(nextMonth(range.start, i), 'month'))
    : datesIn(range).map(date => periodRange(date, 'day'));
}

export function percentage(done: number, total: number): number | null {
  return total > 0 ? Math.round(done * 100 / total) : null;
}

export function taskProgress(tasks: PlannerTask[]) {
  const parents = new Set(tasks.map(task => task.parentId));
  const leaves = tasks.filter(task => !parents.has(task.id));
  const done = leaves.filter(task => task.completedOn).length;
  return { done, total: leaves.length, percent: percentage(done, leaves.length) };
}

export function habitDue(habit: PlannerHabit, date: string) {
  const schedule = habit.schedules.findLast(value => value.from <= date);
  return !!schedule && (schedule.rate === 'daily' || schedule.weekdays.includes(weekday(date)));
}

export function habitStats(habit: PlannerHabit, today: string, period?: DateRange) {
  const countScheduled = ({ start, end }: DateRange) => habit.schedules.reduce((count, schedule, index) => {
    const lower = schedule.from > start ? schedule.from : start;
    const following = habit.schedules[index + 1]?.from;
    const upper = following && following < end ? following : end;
    const size = Math.max(0, differenceDays(lower, upper));
    if (schedule.rate === 'daily') return count + size;
    const remainder = size % 7, first = weekday(lower);
    return count + Math.floor(size / 7) * schedule.weekdays.length +
      schedule.weekdays.filter(day => (day - first + 7) % 7 < remainder).length;
  }, 0);
  const end = addDays(today, 1);
  const horizon = { start: habit.schedules[0].from, end };
  const range = period ? { ...period, end: period.end < end ? period.end : end } : horizon;
  const dates = [...new Set(habit.completions)].filter(date => date <= today && habitDue(habit, date)).sort();
  const due = countScheduled(range), done = dates.filter(date => inRange(date, range)).length;
  let longest = 0, current = 0, previous: string | undefined;
  for (const date of dates) {
    if (previous && countScheduled({ start: addDays(previous, 1), end: date })) current = 0;
    longest = Math.max(longest, ++current);
    previous = date;
  }
  if (previous && countScheduled({ start: addDays(previous, 1), end: today })) current = 0;
  return { due, done, rate: percentage(done, due), longest, current, scheduled: countScheduled(horizon), completed: dates.length };
}

export function learningStats(sessions: PlannerState['sessions'], range?: DateRange) {
  const rows = range ? sessions.filter(item => inRange(item.date, range)) : sessions;
  return { sessions: rows.length, minutes: rows.reduce((sum, row) => sum + row.minutes, 0), days: new Set(rows.map(row => row.date)).size };
}

export function savingsLedger(deposits: PlannerState['deposits']) {
  const allocations = new Map<string, bigint>();
  let total = 0n, allocated = 0n;
  for (const row of deposits) {
    total += BigInt(row.amount);
    for (const value of row.allocations) {
      const amount = BigInt(value.amount);
      allocated += amount;
      allocations.set(value.entryId, (allocations.get(value.entryId) ?? 0n) + amount);
    }
  }
  return { total, allocated, available: total - allocated, allocations };
}

export function savingProjection(target: bigint | null, saved: bigint | null, today: string, deadline: string | null) {
  const remaining = target === 0n ? 0n : target == null || saved == null ? null : target > saved ? target - saved : 0n;
  const progress = remaining === 0n ? 100 : target == null || saved == null ? null
    : Math.min(99, Number((100n * saved + target / 2n) / target));
  const months = deadline && validDate(today) && validDate(deadline) && deadline >= today ?
    (Number(deadline.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(deadline.slice(5, 7)) - Number(today.slice(5, 7)) + 1 : null;
  return { remaining, progress, monthly: remaining != null && months != null ? (remaining + BigInt(months - 1)) / BigInt(months) : null };
}

export function countdown(entry: Entry, today: string, birth?: string | null, chapterAge?: number) {
  const data = entry.data;
  if (data.target_date && validDate(data.target_date)) return { unit: 'day', value: differenceDays(today, data.target_date) } as const;
  if (data.target_year != null) return { unit: 'year', value: data.target_year - Number(today.slice(0, 4)) } as const;
  const age = currentAge(birth, today);
  const targetAge = data.target_age ?? chapterAge;
  return targetAge != null && age != null ? { unit: 'age', value: targetAge - age } as const : null;
}

const dreamKinds = new Set(['goals', 'wishlist', 'experiences', 'international', 'indonesia', 'skills', 'timeline']);
export const isPlanEntry = (entry: Entry) => dreamKinds.has(entry.kind);
export const isSavingEntry = (entry: Entry) => ['goals', 'wishlist', 'experiences', 'international', 'indonesia'].includes(entry.kind);
