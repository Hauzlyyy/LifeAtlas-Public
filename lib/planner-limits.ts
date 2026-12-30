// The API measures JSON in UTF-16 code units. Only settings containing a planner get the larger limit.
export function settingsCapacity(entry?: { data: { planner?: unknown } }) {
  const limit = entry?.data.planner ? plannerJsonCharacters : standardJsonCharacters;
  const used = entry ? JSON.stringify(entry).length : 0;
  return { used, limit, nearLimit: used >= limit * 0.9, overLimit: used > limit };
}

export const standardJsonCharacters = 200_000;
export const plannerJsonCharacters = 1_200_000;
export const plannerLimits = { tasks: 3_000, sessions: 5_000, deposits: 3_000 } as const;
