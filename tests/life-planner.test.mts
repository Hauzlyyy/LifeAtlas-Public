import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { addDays, calendarGroups, countdown, datesIn, habitDue, habitStats, learningStats, periodRange, savingProjection, savingsLedger, stepPeriod, taskProgress, validDate } from '../lib/life-planner.ts';
import { currentAge, entrySchema, jakartaDate, type Entry } from '../lib/model.ts';
import { emptyPlanner, plannerSchema, type PlannerHabit, type PlannerTask } from '../lib/planner-schema.ts';

test('planner civil periods follow Jakarta time, leap days, Monday and exclusive end boundaries', () => {
  assert.equal(jakartaDate(new Date('2026-12-31T16:59:59Z')), '2026-12-31');
  assert.equal(jakartaDate(new Date('2026-12-31T17:00:00Z')), '2027-01-01');
  assert.equal(validDate('2024-02-29'), true);
  assert.equal(validDate('2025-02-29'), false);
  assert.equal(addDays('2024-02-29', 1), '2024-03-01');
  assert.deepEqual(periodRange('2027-01-01', 'week'), { start: '2026-12-28', end: '2027-01-04' });
  assert.equal(stepPeriod('2024-03-31', 'month', -1), '2024-02-01');
  assert.equal(datesIn(periodRange('2024-02-15', 'month')).length, 29);
  assert.equal(calendarGroups('2026-12-30', 'year').at(-1)?.end, '2027-01-01');
});

test('habit schedules count recorded occurrences across a leap month and preserve historical recurrence', () => {
  const habit: PlannerHabit = { id: randomUUID(), title: 'Fixture habit', notes: '', schedules: [
    { from: '2024-02-26', rate: 'daily', weekdays: [1, 2, 3, 4, 5, 6, 7] },
    { from: '2024-03-01', rate: 'custom', weekdays: [1, 5] },
    { from: '2024-03-09', rate: 'weekly', weekdays: [7] },
  ], completions: ['2024-02-26', '2024-02-27', '2024-02-29', '2024-03-01', '2024-03-03', '2024-03-04', '2024-03-17'] };
  const feb = habitStats(habit, '2024-03-08', periodRange('2024-02-01', 'month'));
  assert.deepEqual({ done: feb.done, due: feb.due, rate: feb.rate, longest: feb.longest, current: feb.current },
    { done: 3, due: 4, rate: 75, longest: 3, current: 3 });
  assert.equal(habitStats(habit, '2024-03-09').current, 0);
  assert.equal(habitDue(habit, '2024-03-10'), true);
  assert.equal(habitDue(habit, '2024-03-11'), false);
  assert.equal(habitStats(habit, '2024-03-17').current, 1);
  assert.equal(habitStats(habit, '2024-01-01').rate, null);
});

test('study totals count distinct dates in the requested period', () => {
  const sessions = [['2026-12-31', 25], ['2027-01-01', 30], ['2027-01-01', 45], ['2027-01-04', 60]].map(([date, minutes]) => ({
    id: randomUUID(), title: 'Fixture study', date: String(date), minutes: Number(minutes), notes: '', skillId: 'demo-skill', resource: null,
  }));
  assert.deepEqual(learningStats(sessions, periodRange('2027-01-01', 'week')), { sessions: 3, minutes: 100, days: 2 });
  assert.deepEqual(learningStats(sessions, periodRange('2027-01-01', 'month')), { sessions: 3, minutes: 135, days: 2 });
});

test('goal progress counts leaf tasks, and planner schema rejects cycles, cross-target parents and public entry data', () => {
  const root: PlannerTask = { id: randomUUID(), title: 'Fixture milestone', notes: '', kind: 'milestone', priority: 'high',
    due: null, completedOn: '2026-12-01', entryId: 'demo-goal', parentId: null };
  const child = { ...root, id: randomUUID(), kind: 'task' as const, parentId: root.id, completedOn: null };
  assert.deepEqual(taskProgress([root, child]), { done: 0, total: 1, percent: 0 });
  assert.equal(taskProgress([]).percent, null);
  assert.ok(plannerSchema.safeParse({ ...emptyPlanner, tasks: [root, child] }).success);
  assert.equal(plannerSchema.safeParse({ ...emptyPlanner, tasks: [{ ...root, parentId: child.id }, child] }).success, false);
  assert.equal(plannerSchema.safeParse({ ...emptyPlanner, tasks: [root, { ...child, entryId: 'demo-other' }] }).success, false);
  assert.equal(entrySchema.safeParse({ ...root, id: 'demo-goal', kind: 'goals', data: { title: 'Goal', status: 'planned', planner: emptyPlanner } }).success, false);
});

test('saving ledger counts deposits once and performs exact currency totals and projections', () => {
  const row = { id: randomUUID(), date: '2026-12-02', amount: Number.MAX_SAFE_INTEGER, note: '',
    allocations: [{ entryId: 'demo-goal', amount: 100 }, { entryId: 'demo-wishlist', amount: 200 }] };
  const ledger = savingsLedger([row, { ...row, id: randomUUID() }]);
  assert.equal(ledger.total, 18_014_398_509_481_982n);
  assert.equal(ledger.available, ledger.total - 600n);
  assert.equal(ledger.allocations.get('demo-goal'), 200n);
  assert.deepEqual(savingProjection(300n, 99n, '2026-12-31', '2027-01-01'), { remaining: 201n, progress: 33, monthly: 101n });
  assert.deepEqual(savingProjection(0n, null, '2026-12-31', '2027-01-01'), { remaining: 0n, progress: 100, monthly: 0n });
  assert.equal(savingProjection(null, 0n, '2026-12-31', '2027-01-01').remaining, null);
  assert.equal(savingProjection(300n, 100n, '2026-12-31', '2026-02-29').monthly, null);
  assert.equal(savingProjection(300n, 100n, '2026-12-31', '2026-12-30').monthly, null);
  assert.equal(savingProjection(1000n, 999n, '2026-12-31', null).progress, 99);
  const valid = (deposit: typeof row) => plannerSchema.safeParse({ ...emptyPlanner, deposits: [deposit] }).success;
  assert.equal(valid(row), true);
  for (const amount of [299, -1, 0, 300.5]) assert.equal(valid({ ...row, amount }), false);
  assert.equal(valid({ ...row, allocations: [row.allocations[0], row.allocations[0]] }), false);
});

test('countdowns retain the target precision and handle leap birthdays', () => {
  const dream: Entry = { id: 'demo-goal', kind: 'goals', related: [], data: { title: 'Fixture goal', status: 'planned' } };
  const today = '2027-02-28', birth = '2000-02-29';
  assert.equal(currentAge(birth, today), 26);
  assert.equal(currentAge(birth, '2027-03-01'), 27);
  assert.equal(countdown(dream, today, birth), null);
  assert.deepEqual(countdown({ ...dream, data: { ...dream.data, target_age: 28 } }, today, birth), { unit: 'age', value: 2 });
  assert.deepEqual(countdown({ ...dream, kind: 'timeline' }, today, birth, 29), { unit: 'age', value: 3 });
  assert.deepEqual(countdown({ ...dream, data: { ...dream.data, target_age: 28, target_year: 2026 } }, today, birth), { unit: 'year', value: -1 });
  assert.deepEqual(countdown({ ...dream, data: { ...dream.data, target_date: '2027-03-01', target_year: 2028 } }, today, birth), { unit: 'day', value: 1 });
});
