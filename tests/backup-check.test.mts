import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectBackup } from '../lib/backup-check.ts';
import { emptyPlanner } from '../lib/planner-schema.ts';
import { plannerJsonCharacters, settingsCapacity, standardJsonCharacters } from '../lib/planner-limits.ts';

const data = { title: 'Demo', status: 'unconfirmed' };
const note = { id: 'note', kind: 'journal', data };
const chapter = (id: string, start: string, end: string) => ({
  id, kind: 'chapter', data: { ...data, age: 21, start_date: start, end_date_exclusive: end },
});

test('inspection supports local files and summarizes a versioned export without counting shared photos twice', () => {
  assert.deepEqual(inspectBackup({ entries: [note] }), { count: 1, tasks: 0, media: 0, exportedAt: undefined });
  const photo = { id: '01234567-89ab-4def-8123-0123456789ab', alt: 'Demo' };
  const exportedAt = '2026-10-21T03:30:00.000Z';
  const planner = { ...emptyPlanner, tasks: [{
    id: photo.id, title: 'Walk', notes: '', kind: 'task', priority: 'medium',
    due: null, completedOn: null, entryId: null, parentId: null,
  }] };
  const entries = [
    { ...note, data: { ...data, cover_image: photo }, related: ['other'] },
    { ...note, id: 'other', data: { ...data, gallery: [photo] } },
    { id: 'settings', kind: 'settings', data: { ...data, planner } },
  ];
  assert.deepEqual(inspectBackup({ schema_version: 1, exported_at: exportedAt, entries }),
    { count: 3, tasks: 1, media: 1, exportedAt });
});

test('inspection rejects unsupported versions, malformed data and excessive entry counts', () => {
  for (const input of [null, {}, { entries: [null] }, { entries: [{ ...note, data: {} }] },
    { entries: [], exported_at: 'yesterday' }]) {
    assert.deepEqual(inspectBackup(input), { error: 'invalidBackup' });
  }
  assert.deepEqual(inspectBackup({ schema_version: 2, entries: [] }), { error: 'backupVersion' });
  assert.deepEqual(inspectBackup({ entries: Array(10_001).fill(note) }), { error: 'backupCount' });
});

test('inspection rejects broken revisions and reserved IDs while accepting older local entries', () => {
  for (const entry of [{ ...note, updatedAt: 'yesterday' }, { ...note, id: 'profile' }, { ...note, id: 'settings' }]) {
    assert.deepEqual(inspectBackup({ entries: [entry] }), { error: 'invalidBackup' });
  }
  assert.ok('count' in inspectBackup({ entries: [note, { ...note, id: 'later', updatedAt: '2026-01-01T00:00:00.123456+00:00' }] }));
});

test('inspection detects duplicate IDs and incomplete links including incorrect chapter targets', () => {
  assert.deepEqual(inspectBackup({ entries: [note, note] }), { error: 'backupDuplicate' });
  assert.deepEqual(inspectBackup({ entries: [{ ...note, related: ['gone'] }] }), { error: 'backupLinks' });
  assert.deepEqual(inspectBackup({ entries: [note, {
    id: 'event', kind: 'timeline', data: { ...data, chapter_id: note.id },
  }] }), { error: 'backupLinks' });
});

test('chapter ranges may touch but must not overlap, regardless of file order', () => {
  const a = chapter('a', '2025-01-01', '2026-01-01');
  const b = chapter('b', '2026-01-01', '2027-01-01');
  const c = chapter('c', '2025-12-31', '2026-02-01');
  assert.ok('count' in inspectBackup({ entries: [b, a] }));
  assert.deepEqual(inspectBackup({ entries: [c, a] }), { error: 'backupOverlap' });
});

test('settings capacity uses the API limits, including Unicode and exact boundaries', () => {
  assert.equal(settingsCapacity().used, 0);
  for (const planner of [undefined, emptyPlanner]) {
    const limit = planner ? plannerJsonCharacters : standardJsonCharacters;
    const sample = { data: { planner, notes: '🗺️' } };
    const size = JSON.stringify(sample).length;
    const measure = (length: number) => settingsCapacity({ data: { ...sample.data, notes: sample.data.notes + 'x'.repeat(length - size) } });
    assert.equal(measure(limit * 0.9 - 1).nearLimit, false);
    assert.equal(measure(limit * 0.9).nearLimit, true);
    assert.deepEqual(measure(limit), { used: limit, limit, nearLimit: true, overLimit: false });
    assert.equal(measure(limit + 1).overLimit, true);
  }
});
