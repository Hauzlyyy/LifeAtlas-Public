import { z } from './schema-zod.ts';
import { plannerLimits } from './planner-limits.ts';

const id = z.uuid();
const date = z.iso.date();
const entry = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,119}$/i);
const title = z.string().trim().min(1).max(160);
const notes = z.string().max(4000);
const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const link = z.url({ protocol: /^https?$/ }).max(1000);
const set = <T>(values: T[]) => new Set(values).size === values.length;
export const taskKinds = ['task', 'milestone', 'practice', 'project', 'portfolio', 'certificate', 'interview', 'job'] as const;
export const activityKinds = ['task', 'habit', 'learning', 'career', 'finance', 'reflection', 'memory', 'countdown'] as const;
export const reflectionPeriods = ['week', 'month', 'year'] as const;
const weekdays = z.array(z.number().int().min(1).max(7)).min(1).max(7).refine(set);
const task = z.object({
  id, title, notes, kind: z.enum(taskKinds), priority: z.enum(['low', 'medium', 'high']),
  due: date.nullable(), completedOn: date.nullable(), entryId: entry.nullable(), parentId: id.nullable(),
});
const schedule = z.object({ from: date, rate: z.enum(['daily', 'weekly', 'custom']), weekdays }).refine(item =>
  item.rate !== 'weekly' || item.weekdays.length === 1);
const habit = z.object({
  id, title, notes, schedules: z.array(schedule).min(1).max(100).refine(items => items.every((item, i) => i === 0 || item.from > items[i - 1].from)),
  completions: z.array(date).max(10000).refine(set),
});
const session = z.object({ id, title, date, minutes: z.number().int().min(1).max(1440), notes, skillId: entry.nullable(), resource: link.nullable() });
const career = z.object({ entryId: entry, pathway: notes, skillIds: z.array(entry).max(250).refine(set), resource: link.nullable() });
const savingGoal = z.object({ entryId: entry, amount: money.nullable(), date: date.nullable(), category: z.string().trim().max(100) });
const deposit = z.object({
  id, date, amount: money.positive(), note: z.string().max(300),
  allocations: z.array(z.object({ entryId: entry, amount: money.positive() })).max(200),
}).refine(value => set(value.allocations.map(item => item.entryId)) &&
  value.allocations.reduce((sum, item) => sum + BigInt(item.amount), 0n) <= BigInt(value.amount), { path: ['allocations'] });
const reflection = z.object({ id, period: z.enum(reflectionPeriods), date, notes: notes.trim().min(1) });
const memory = z.object({ id, title, date, unlock: date.nullable(), notes, entryId: entry.nullable() });
const activity = z.object({ id, date, kind: z.enum(activityKinds), action: z.enum(['created', 'updated', 'removed', 'recorded']) }).strict();

function records<T extends z.ZodType<{ id: string }>>(schema: T, max: number) {
  return z.array(schema).max(max).refine(items => set(items.map(item => item.id)));
}

export const plannerSchema = z.object({
  version: z.literal(1),
  tasks: records(task, plannerLimits.tasks),
  habits: records(habit, 100),
  sessions: records(session, plannerLimits.sessions),
  careers: z.array(career).max(100).refine(items => set(items.map(item => item.entryId))),
  savingGoals: z.array(savingGoal).max(500).refine(items => set(items.map(item => item.entryId))),
  deposits: records(deposit, plannerLimits.deposits),
  reflections: records(reflection, 500).refine(items => set(items.map(item => item.period + item.date))),
  memories: records(memory, 500),
  activity: records(activity, 100),
  horizon: z.number().int().min(1).max(150).optional(),
  showWidgets: z.boolean().optional(),
}).superRefine((state, ctx) => {
  const tasks = new Map(state.tasks.map(item => [item.id, item]));
  const visited = new Set<string>();
  for (const task of state.tasks) {
    if (visited.has(task.id)) continue;
    const path = new Set<string>();
    let next: typeof task | undefined = task;
    while (next && !visited.has(next.id)) {
      if (path.has(next.id)) {
        ctx.addIssue({ code: 'custom', path: ['tasks'], message: 'Task cycle' });
        return;
      }
      path.add(next.id);
      const parent: typeof task | undefined = next.parentId ? tasks.get(next.parentId) : undefined;
      if (next.parentId && (!parent || parent.entryId !== next.entryId)) {
        ctx.addIssue({ code: 'custom', path: ['tasks'], message: 'Invalid parent' });
        return;
      }
      next = parent;
    }
    for (const id of path) visited.add(id);
  }
});

export type PlannerState = z.infer<typeof plannerSchema>;
export type PlannerTask = PlannerState['tasks'][number];
export type PlannerHabit = PlannerState['habits'][number];
export type ActivityKind = PlannerState['activity'][number]['kind'];
export type ActivityAction = PlannerState['activity'][number]['action'];
export const emptyPlanner: PlannerState = {
  version: 1, tasks: [], habits: [], sessions: [], careers: [], savingGoals: [], deposits: [], reflections: [], memories: [], activity: [],
};
