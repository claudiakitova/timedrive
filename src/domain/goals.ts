// Rules for the Goals screen: what each elephant's next step is, whether the
// day's steak slot may be filled, and which goals sit in which list. Pure
// functions, tested in goals.test.ts.

import { alive, isDone } from './plan';
import type { DayPlan, Elephant, ElephantStatus, ISODate, Task } from './types';

// Every elephant's steaks, in their order, built in one pass over all tasks.
// The Goals screen draws one row per elephant, so asking steaksOf() per row
// would walk every task once per elephant (60 x 15,000).
export function steaksByElephant(tasks: Task[]): Map<string, Task[]> {
  const map = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!t.elephantId || !alive(t)) continue;
    let list = map.get(t.elephantId);
    if (!list) map.set(t.elephantId, (list = []));
    list.push(t);
  }
  for (const list of map.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt));
  }
  return map;
}

export type NextStep =
  | { kind: 'steakOfDay'; steak: Task } // already today's steak
  | { kind: 'today'; steak: Task } // planned for today
  | { kind: 'next'; steak: Task } // the first undone steak, not on today
  | { kind: 'allDone' } // every steak is done: offer to finish the goal
  | { kind: 'none' }; // no steaks yet: ask for the next step

export interface GoalSummary {
  done: number;
  total: number;
  next: NextStep;
}

// What a goal row says about where the goal stands. If the person already put
// some steak of this goal on today (even one further down the list), that is
// the step to show: telling them "Next: lesson 3, do today" while lesson 4 is
// on today's plan would ask them to do two.
export function summarize(steaks: Task[], day: ISODate, plan?: DayPlan): GoalSummary {
  let done = 0;
  let first: Task | undefined;
  let onToday: Task | undefined;
  let ofDay: Task | undefined;
  for (const s of steaks) {
    if (isDone(s)) {
      done++;
      continue;
    }
    first ??= s;
    if (plan?.mainSteakId === s.id && alive(plan)) ofDay ??= s;
    if (s.date === day) onToday ??= s;
  }
  const total = steaks.length;
  let next: NextStep;
  if (ofDay) next = { kind: 'steakOfDay', steak: ofDay };
  else if (onToday) next = { kind: 'today', steak: onToday };
  else if (first) next = { kind: 'next', steak: first };
  else next = total > 0 ? { kind: 'allDone' } : { kind: 'none' };
  return { done, total, next };
}

// The day's steak slot may be filled only when nothing is chosen there. A slot
// that points at a deleted task counts as empty (Plan asks to choose again
// then too); one that points at a steak already done does not: that was the
// day's choice and it was eaten.
export function steakSlotIsEmpty(plan: DayPlan | undefined, tasks: Task[]): boolean {
  if (!plan || !alive(plan) || !plan.mainSteakId) return true;
  const id = plan.mainSteakId;
  return !tasks.some((t) => t.id === id && alive(t));
}

// The day plan for a day, if there is one: found by its date, as Plan, Lists
// and the task form find it. (Its id is the date too; a plan with any other id
// is kept out as damaged, see KEYED in backup.ts.)
export function dayPlanFor(plans: DayPlan[], day: ISODate): DayPlan | undefined {
  return plans.find((p) => p.date === day && alive(p));
}

// Every steak is done and the goal is still current: time to ask whether it
// is reached.
export function readyToFinish(elephant: Elephant, steaks: Task[]): boolean {
  return elephant.status === 'active' && steaks.length > 0 && steaks.every(isDone);
}

function byTarget(a: Elephant, b: Elephant) {
  return (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999') || a.createdAt.localeCompare(b.createdAt);
}

// Goals by status: current ones by target date (nearest first), reached and
// dropped ones most recently changed first.
export function goalsByStatus(elephants: Elephant[]): Record<ElephantStatus, Elephant[]> {
  const out: Record<ElephantStatus, Elephant[]> = { active: [], done: [], dropped: [] };
  for (const e of elephants) if (alive(e)) out[e.status]?.push(e);
  out.active.sort(byTarget);
  out.done.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byTarget(a, b));
  out.dropped.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byTarget(a, b));
  return out;
}
