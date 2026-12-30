import assert from 'node:assert/strict';
import test from 'node:test';
import { ageTargets, monthsUntil, savingsPlan } from '../lib/planning.ts';
import type { Entry } from '../lib/model.ts';

test('monthly savings rounds up whole rupiah and treats missing or invalid inputs separately', () => {
  assert.deepEqual(savingsPlan(100, 20, 3), { remaining: 80, monthly: 27 });
  assert.deepEqual(savingsPlan(100, 150, 3), { remaining: 0, monthly: 0 });
  assert.equal(savingsPlan(100, 0, 0), null);
  assert.equal(savingsPlan(100, 0.1, 10), null);
  assert.equal(savingsPlan(Number.MAX_SAFE_INTEGER + 1, 0, 12), null);
  assert.equal(monthsUntil('2026-12-12', '2027-03-12'), 3);
  assert.equal(monthsUntil('2026-12-12', '2027-03-13'), 4);
  assert.equal(monthsUntil('2026-12-12', '2026-12-11'), null);
  assert.equal(monthsUntil('2026-12-12'), null);
});

test('the age view includes only declared targets or existing timeline chapters', () => {
  const item = (id: string, kind: Entry['kind'], data: Partial<Entry['data']>): Entry =>
    ({ id, kind, data: { title: id, status: 'unconfirmed', ...data }, related: [] });
  const entries = [
    item('chapter-a', 'chapter', { age: 32 }),
    item('target-a', 'timeline', { chapter_id: 'chapter-a' }),
    item('target-b', 'timeline', { chapter_id: 'chapter-a', target_age: 34 }),
    item('wish-a', 'wishlist', { target_age: 29 }),
    item('goal-a', 'goals', {}),
  ];
  assert.deepEqual(ageTargets(entries).map(({ age, entry }) => [entry.id, age]), [['target-a', 32], ['target-b', 34], ['wish-a', 29]]);
});
