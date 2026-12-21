// Rules of the Plan screen's day: which day to show when the app comes back,
// which of the day's three slots fill themselves, what the evening card says,
// and the fresh start for tasks left behind. Pure functions, tested in
// day.test.ts.

import { shiftDays } from './dates';
import { alive, isDone } from './plan';
import type { DayPlan, Elephant, ISODate, Task, Timestamp } from './types';

export type SlotField = 'mainTaskId' | 'frogId' | 'mainSteakId';

// When the app comes back (or a minute passes), the real today may have
// changed. Someone who was looking at the old today wants the new today; a
// person who went to another date on purpose stays there.
export function followToday(viewed: ISODate, lastToday: ISODate, nowToday: ISODate): ISODate {
  return viewed === lastToday && nowToday !== lastToday ? nowToday : viewed;
}

// After this hour the evening card moves to the top of today's plan.
export const EVENING_HOUR = 18;

export function isEvening(now: Date): boolean {
  return now.getHours() >= EVENING_HOUR;
}

export function byId(tasks: Task[]): Map<string, Task> {
  const m = new Map<string, Task>();
  for (const t of tasks) if (alive(t)) m.set(t.id, t);
  return m;
}

// A slot is empty when nothing is chosen, or what was chosen has been deleted
// (Plan then asks to choose again, so filling it is right).
export function slotIsEmpty(plan: DayPlan | undefined, field: SlotField, tasks: Map<string, Task>): boolean {
  const id = plan && alive(plan) ? plan[field] : undefined;
  return !id || !tasks.has(id);
}

// Which slots a saved task should fill on its own: a frog fills the day's
// frog slot, a steak the steak slot, but only when that slot is empty and the
// task isn't already one of the day's other choices. Never replaces a choice.
export function slotsToFill(task: Pick<Task, 'id' | 'tag' | 'date' | 'doneAt'>, plan: DayPlan | undefined, tasks: Map<string, Task>, alsoMain = false): SlotField[] {
  if (!task.date || task.doneAt || !task.tag) return [];
  const field: SlotField = task.tag === 'frog' ? 'frogId' : 'mainSteakId';
  if (!slotIsEmpty(plan, field, tasks)) return [];
  const live = plan && alive(plan) ? plan : undefined;
  const elsewhere = alsoMain || (['mainTaskId', 'frogId', 'mainSteakId'] as const).some((f) => f !== field && live?.[f] === task.id);
  return elsewhere ? [] : [field];
}

// The same rule when several tasks land on a day at once (left-behind tasks
// moved to today): the first frog among them fills an empty frog slot and the
// first steak an empty steak slot. One task per slot, in the order given.
export function slotsForMoved(moved: Task[], day: ISODate, plan: DayPlan | undefined, tasks: Map<string, Task>): Partial<Record<SlotField, string>> {
  const fill: Partial<Record<SlotField, string>> = {};
  for (const t of moved) {
    for (const field of slotsToFill({ id: t.id, tag: t.tag, date: day, doneAt: t.doneAt }, plan, tasks)) fill[field] ??= t.id;
  }
  return fill;
}

// The ids shown in the top card, left out of the rigid and flexible lists so
// each shows once.
export function chosenIds(hl: { main?: Task; frog?: Task; steak?: Task }): Set<string> {
  return new Set([hl.main?.id, hl.frog?.id, hl.steak?.id].filter((x): x is string => Boolean(x)));
}

// What got done on a day, for the evening card: tasks ticked that day,
// whatever day they were planned for.
export function doneOn(tasks: Task[], day: ISODate, hl: { main?: Task; frog?: Task; steak?: Task }) {
  // The day's start and end as timestamps, so each task is a text comparison
  // instead of a date conversion (thousands of done tasks after a few years).
  const from = new Date(`${day}T00:00:00`).toISOString();
  const to = new Date(`${shiftDays(day, 1)}T00:00:00`).toISOString();
  let count = 0;
  for (const t of tasks) if (t.doneAt && t.doneAt >= from && t.doneAt < to && alive(t)) count++;
  return {
    count,
    main: Boolean(hl.main && isDone(hl.main)),
    frog: Boolean(hl.frog && isDone(hl.frog)),
    steak: Boolean(hl.steak && isDone(hl.steak)),
  };
}

// The fresh start: up to three left-behind tasks are taken for today.
export const TAKE_AT_MOST = 3;
// The sheet draws this many rows until the person asks for all.
export const FIRST_ROWS = 50;

// Newest first: what was meant for yesterday is likelier still to matter.
export function newestFirst(behind: Task[]): Task[] {
  return [...behind].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.createdAt.localeCompare(a.createdAt));
}

export function toggleTake(picked: ReadonlySet<string>, id: string, max = TAKE_AT_MOST): Set<string> {
  const next = new Set(picked);
  if (next.has(id)) next.delete(id);
  else if (next.size < max) next.add(id);
  return next;
}

// Tasks sent back to wait without a day: flexible ones then show in the inbox,
// frogs in Frogs, steaks under their goal.
export function toInbox(tasks: Task[], now: Timestamp): Task[] {
  return tasks.map((t) => {
    const copy: Task = { ...t, updatedAt: now };
    delete copy.date;
    return copy;
  });
}

// Choices for the steak of the day without going over all tasks once per
// goal: the next undone steak of each active goal, then loose steaks.
export function steakChoices(elephants: Elephant[], tasks: Task[]): Task[] {
  const next = new Map<string, Task>();
  const loose: Task[] = [];
  for (const t of tasks) {
    if (!alive(t) || isDone(t)) continue;
    if (t.elephantId) {
      const cur = next.get(t.elephantId);
      if (!cur || (t.order ?? 0) - (cur.order ?? 0) < 0 || ((t.order ?? 0) === (cur.order ?? 0) && t.createdAt < cur.createdAt)) next.set(t.elephantId, t);
    } else if (t.tag === 'steak') loose.push(t);
  }
  const fromGoals = elephants
    .filter((e) => alive(e) && e.status === 'active')
    .map((e) => next.get(e.id))
    .filter((t): t is Task => Boolean(t));
  return [...fromGoals, ...loose];
}

// What the task form refuses to save: a task with no name, and a timed task
// with no start time. A timed task saved with time '' was hidden as damaged
// on the next read, so it vanished; it must never be written.
export type FormProblem = 'title' | 'time';

export function formProblem(f: { title: string; kind: Task['kind']; time: string }): FormProblem | undefined {
  if (!f.title.trim()) return 'title';
  if (f.kind === 'rigid' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time)) return 'time';
  return undefined;
}
