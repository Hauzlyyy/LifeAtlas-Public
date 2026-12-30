'use client';

import { useState } from 'react';
import { entryTitle, priorities, type Entry } from '@/lib/model';
import { inRange, isPlanEntry, taskProgress, type DateRange } from '@/lib/life-planner';
import { taskKinds, type ActivityKind, type PlannerTask } from '@/lib/planner-schema';
import {
  AddButton, changeList, Empty, EntryJump, EntryOptions, Notes, optional, PlannerDate, PlannerForm, PlannerPage, PlannerPanel,
  RecordActions, value, type PlannerProps,
} from './planner-ui';

export function TaskList({ tasks, props, toggle, edit, remove }: {
  tasks: PlannerTask[]; props: PlannerProps; toggle: (task: PlannerTask) => void; edit: (task: PlannerTask) => void; remove: (task: PlannerTask) => void;
}) {
  const { t, p, lang, entries, busy, open } = props;
  return tasks.length ? <ul className="planner-records">{tasks.map(task => <li key={task.id} data-subtask={Boolean(task.parentId)}>
    <label className="planner-check"><input type="checkbox" checked={!!task.completedOn} disabled={busy} onChange={() => toggle(task)} />
      <strong>{task.title}</strong></label>
    <p className="planner-meta">{p(task.kind)} · {t(task.priority)} {task.due && <>· <PlannerDate date={task.due} lang={lang} /></>}
      {task.parentId && <> · {props.state.tasks.find(parent => parent.id === task.parentId)?.title}</>}</p>
    {task.notes && <p className="preserved">{task.notes}</p>}
    <EntryJump entry={entries.find(entry => entry.id === task.entryId)} {...{ lang, open }} />
    <RecordActions {...{ t, p, busy }} edit={() => edit(task)} remove={() => remove(task)} />
  </li>)}</ul> : <Empty p={p} />;
}

const careerKinds = taskKinds.filter(kind => ['milestone', 'project', 'portfolio', 'certificate', 'interview', 'job', 'task'].includes(kind));

export function PlannerTasks({ props, range, anchor, breakdown = false, linked, domain = 'task', initialKind }: {
  props: PlannerProps; range?: DateRange; anchor?: string; breakdown?: boolean; linked?: Entry;
  domain?: ActivityKind; initialKind?: PlannerTask['kind'];
}) {
  const { entries, state, busy, today, lang, t, p, commit } = props;
  const [entryId, setEntry] = useState('');
  const [draft, setDraft] = useState<PlannerTask>();
  const [viewLink, setViewLink] = useState<string | null>(null);
  const taskGoal = linked?.id ?? entryId;
  const candidates = linked ? [linked] : entries.filter(isPlanEntry);
  const allowedKinds = domain === 'career' ? careerKinds : domain === 'learning' ? ['practice'] as const : taskKinds.slice(0, 3);
  const kinds = new Set<PlannerTask['kind']>(allowedKinds);
  const selected = state.tasks.filter(item => kinds.has(item.kind) && (!taskGoal || item.entryId === taskGoal) &&
    (linked || breakdown || !range || inRange(item.due, range) || !item.due && !item.completedOn));
  const sorted = [...selected].sort((a, b) => Number(Boolean(a.completedOn)) - Number(Boolean(b.completedOn)) ||
    (a.due ?? '9999').localeCompare(b.due ?? '9999') || priorities.indexOf(b.priority) - priorities.indexOf(a.priority));
  const progress = taskProgress(selected);
  const descendants = new Set<string>();
  if (draft) {
    const remaining = [draft.id];
    for (const id of remaining) {
      for (const child of state.tasks.filter(item => item.parentId === id)) {
        descendants.add(child.id);
        remaining.push(child.id);
      }
    }
  }
  const setEditing = (task: PlannerTask) => { setDraft(task); setViewLink(task.entryId); };
  const close = () => setDraft(undefined);
  const write = (task: PlannerTask, action: 'created' | 'updated' | 'recorded') =>
    commit({ tasks: changeList(state.tasks, task) }, domain, action);
  return <PlannerPanel title={linked ? p('checklist') : p(breakdown ? 'breakdown' : 'agenda')}
    action={<AddButton name={p('newTask')} disabled={busy} onClick={() => setEditing({
      id: crypto.randomUUID(), title: '', notes: '', kind: initialKind ?? 'task', priority: 'medium',
      due: anchor ?? null, completedOn: null, entryId: taskGoal || null, parentId: null,
    })} />}>
    {breakdown && !linked && <label className="planner-label">{p('matching')}<select aria-label={p('matching')} value={entryId} onChange={event => setEntry(event.target.value)}>
      <EntryOptions entries={candidates} {...{ lang, p }} />
    </select></label>}
    {breakdown && taskGoal && <EntryJump entry={entries.find(item => item.id === taskGoal)} {...{ lang }} open={props.open} />}
    {progress.percent != null && <div className="planner-progress">
      <progress value={progress.done} max={progress.total} aria-label={t('progressLabel')} />
      <span>{progress.done} / {progress.total} · {progress.percent}%</span>
    </div>}
    <PlannerPage key={taskGoal + (range?.start ?? '')} rows={sorted} p={p}>{page => <TaskList tasks={page} {...{ props }} edit={setEditing}
      toggle={task => void write({ ...task, completedOn: task.completedOn ? null : today }, 'recorded')}
      remove={task => void commit({ tasks: state.tasks.filter(item => item.id !== task.id).map(item =>
        item.parentId === task.id ? { ...item, parentId: task.parentId } : item) }, domain, 'removed')} />}</PlannerPage>
    {draft && <PlannerForm key={draft.id} title={draft.title ? t('edit') : p('newTask')} {...{ close, busy, t }} submit={data => {
      const parentId = optional(data, 'parent');
      const task = { ...draft, title: value(data, 'title'), notes: value(data, 'notes'),
        due: optional(data, 'due'), priority: value(data, 'priority') as PlannerTask['priority'],
        kind: value(data, 'kind') as PlannerTask['kind'], entryId: viewLink, parentId,
      };
      const rows = state.tasks.map(item => descendants.has(item.id) ? { ...item, entryId: viewLink } : item);
      void commit({ tasks: changeList(rows, task) }, domain, draft.title ? 'updated' : 'created').then(ok => { if (ok) close(); });
    }}>
      <label>{t('title')}<input name="title" defaultValue={draft.title} required maxLength={160} /></label>
      <div className="planner-fields">
        <label>{p('due')}<input name="due" type="date" defaultValue={draft.due ?? ''} /></label>
        <label>{t('priority')}<select name="priority" defaultValue={draft.priority}>{priorities.map(item => <option key={item} value={item}>{t(item)}</option>)}</select></label>
        <label>{t('category')}<select name="kind" defaultValue={draft.kind}>{allowedKinds.map(item => <option key={item} value={item}>{p(item)}</option>)}</select></label>
      </div>
      {!linked && <label>{p('matching')}<select value={viewLink ?? ''} onChange={event => setViewLink(event.target.value || null)}>
        <EntryOptions entries={candidates} {...{ lang, p }} /></select></label>}
      <label>{p('parent')}<select key={viewLink ?? ''} name="parent" defaultValue={draft.entryId === viewLink ? draft.parentId ?? '' : ''}>
        <option value="">{p('noLink')}</option>
        {state.tasks.filter(item => item.id !== draft.id && !descendants.has(item.id) && item.entryId === viewLink).map(item =>
          <option key={item.id} value={item.id}>{item.title}{item.entryId && <> · {entryTitle(entries.find(entry => entry.id === item.entryId)?.data ?? { title: '', status: 'unconfirmed' }, lang)}</>}</option>)}
      </select></label>
      <Notes label={t('notes')} initial={draft.notes} />
    </PlannerForm>}
  </PlannerPanel>;
}
