// Rules of the Plan screen's day: which day to show when the app comes back,
// which of the day's three slots fill themselves, what the evening card says,
// and the fresh start for tasks left behind. Pure functions, tested in
// day.test.ts.

import { shiftDays, toISODate } from './dates';
import { canSchedule } from './goals';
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

// ---- Moving tasks between days, and the slots that go with them ----

export const SLOT_FIELDS: readonly SlotField[] = ['mainTaskId', 'frogId', 'mainSteakId'];

// The live plan of each day, looked up by date (one pass over the plans).
export function plansByDate(plans: DayPlan[]): Map<ISODate, DayPlan> {
  const m = new Map<ISODate, DayPlan>();
  for (const p of plans) if (alive(p)) m.set(p.date, p);
  return m;
}

// One slot of one day changing from one task id to another (or to nothing).
// Kept with what it was, so the change can be undone.
export interface SlotChange {
  date: ISODate;
  field: SlotField;
  from?: string;
  to?: string;
}

export interface Move {
  task: Task;
  to: ISODate | undefined; // undefined: back to wait without a day
  keepRole?: boolean; // the main task, frog or steak of its old day stays one on the new day, if that slot is free
}

// What moving tasks writes: the tasks with their new day, and the slots that
// change. A task leaves every slot of its old day, so no day shows a task
// that is no longer on it. With keepRole, it takes the same slot on the new
// day (the main task first, then by its frog or steak tag) if nothing else
// holds it. One task never fills two slots, and a choice is never replaced.
export function planMoves(moves: Move[], plans: Map<ISODate, DayPlan>, tasks: Map<string, Task>, now: Timestamp) {
  const changes = new Map<string, SlotChange>();
  const current = (date: ISODate, field: SlotField) => {
    const c = changes.get(`${date}|${field}`);
    return c ? c.to : plans.get(date)?.[field];
  };
  const set = (date: ISODate, field: SlotField, to: string | undefined) => {
    const key = `${date}|${field}`;
    const before = changes.has(key) ? changes.get(key)!.from : plans.get(date)?.[field];
    changes.set(key, { date, field, from: before, to });
  };
  const out: Task[] = [];
  for (const { task, to, keepRole } of moves) {
    if (task.date === to) continue;
    out.push(to ? { ...task, date: to, updatedAt: now } : toInbox([task], now)[0]);
    const roles: SlotField[] = [];
    if (task.date) {
      for (const f of SLOT_FIELDS) {
        if (current(task.date, f) === task.id) {
          roles.push(f);
          set(task.date, f, undefined);
        }
      }
    }
    if (!to || !keepRole || isDone(task)) continue;
    if (task.tag) roles.push(task.tag === 'frog' ? 'frogId' : 'mainSteakId');
    if (SLOT_FIELDS.some((f) => current(to, f) === task.id)) continue;
    for (const f of roles) {
      const held = current(to, f);
      if (!held || !tasks.has(held)) {
        set(to, f, task.id);
        break;
      }
    }
  }
  return { tasks: out, slots: [...changes.values()].filter((c) => c.from !== c.to) };
}

// Choosing a task for one slot of a day takes it out of that day's other two
// slots: a task is the main task or the frog or the steak, never two at once.
export function chooseSlot(plan: DayPlan | undefined, date: ISODate, field: SlotField, id: string | undefined): SlotChange[] {
  const live = plan && alive(plan) ? plan : undefined;
  const out: SlotChange[] = [];
  if (live?.[field] !== id) out.push({ date, field, from: live?.[field], to: id });
  if (id) for (const f of SLOT_FIELDS) if (f !== field && live?.[f] === id) out.push({ date, field: f, from: id, to: undefined });
  return out;
}

// The slots a task holds on a day.
export function slotsHolding(plan: DayPlan | undefined, id: string): SlotField[] {
  return plan && alive(plan) ? SLOT_FIELDS.filter((f) => plan[f] === id) : [];
}

// The changes undone: each slot goes back to what it was.
export function reverseSlots(changes: SlotChange[]): SlotChange[] {
  return [...changes].reverse().map((c) => ({ ...c, from: c.to, to: c.from }));
}

// The changes of an undo that still apply: a slot is put back only while it
// still holds what the move put there. A choice made since is kept.
export function stillHolding(changes: SlotChange[], plans: Map<ISODate, DayPlan>): SlotChange[] {
  return changes.filter((c) => {
    const p = plans.get(c.date);
    const now = p && alive(p) ? p[c.field] : undefined;
    return now === c.from;
  });
}

// Day plans with the changes written in, one record per day, ready for one
// bulk write. A day with no plan yet gets one.
export function plansWith(changes: SlotChange[], plans: Map<ISODate, DayPlan>, now: Timestamp): DayPlan[] {
  const out = new Map<ISODate, DayPlan>();
  for (const c of changes) {
    const base = out.get(c.date) ?? plans.get(c.date) ?? { id: c.date, date: c.date, createdAt: now, updatedAt: now };
    out.set(c.date, { ...base, [c.field]: c.to, updatedAt: now, deletedAt: undefined });
  }
  return [...out.values()];
}

// Undo of a move: each task goes back to the day it had before (`before` are
// the tasks as they were), with a fresh updatedAt so the undo also wins on
// other devices. Anything else changed in the meantime (a tick, a new title)
// is kept. A task ticked since the move stays where it is: it was done on
// that day, and the undo must not rewrite that.
export function restoreDates(current: Task[], before: Task[], now: Timestamp): Task[] {
  const was = new Map(before.map((t) => [t.id, t]));
  const out: Task[] = [];
  for (const t of current) {
    const old = was.get(t.id);
    if (!old || (isDone(t) && !isDone(old))) continue;
    const copy: Task = { ...t, updatedAt: now };
    if (old.date) copy.date = old.date;
    else delete copy.date;
    out.push(copy);
  }
  return out;
}

// The slot changes of an undo without those of tasks that stay where they
// are, so a task ticked since the move keeps its main, frog or steak slot.
export function slotsOfOthers(changes: SlotChange[], staying: ReadonlySet<string>): SlotChange[] {
  if (!staying.size) return changes;
  return changes.filter((c) => !(c.from && staying.has(c.from)) && !(c.to && staying.has(c.to)));
}

// Where tasks sent "to the inbox" actually wait: flexible ones in Lists >
// Inbox, frogs in Lists > Frogs, goal steps under their goal.
export function whereTheyWait(tasks: Task[]) {
  let inboxN = 0;
  let frogsN = 0;
  let stepsN = 0;
  for (const t of tasks) {
    if (t.elephantId) stepsN++;
    else if (t.tag === 'frog') frogsN++;
    else inboxN++;
  }
  return { inbox: inboxN, frogs: frogsN, steps: stepsN };
}

// ---- The evening ----

// Until this hour the evening card still belongs to the day before.
export const NIGHT_ENDS_HOUR = 4;

// The day the evening card is about: today after 6 PM, yesterday until 4 AM
// (a line written at 00:30 is about the day that just ended), else none.
export function eveningDayOf(now: Date): ISODate | undefined {
  const h = now.getHours();
  if (h >= EVENING_HOUR) return toISODate(now);
  if (h < NIGHT_ENDS_HOUR) return shiftDays(toISODate(now), -1);
  return undefined;
}

// Close the day: what is still open on it. Flexible tasks not done, and timed
// tasks not done whose time has passed (their end before `nowMinutes` on that
// day; pass 24 * 60 once the day is over). A timed task that would end after
// midnight (23:00 for 90 minutes) counts once it has started, since the day
// ends while it runs. One pass over all tasks.
export function closeTheDay(tasks: Task[], day: ISODate, nowMinutes: number) {
  const open: Task[] = [];
  const passed: Task[] = [];
  for (const t of tasks) {
    if (t.date !== day || isDone(t) || !alive(t)) continue;
    if (t.kind === 'flexible') open.push(t);
    else if (t.time) {
      const [h, m] = t.time.split(':').map(Number);
      const start = h * 60 + m;
      const end = start + (t.durationMin ?? 0);
      if (end > 24 * 60 ? start < nowMinutes : end <= nowMinutes) passed.push(t);
    }
  }
  open.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  passed.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  return { open, passed };
}

// Choices for tomorrow's main task: the day's tasks not done yet, timed ones
// first by time, then flexible ones.
export function mainChoices(tasks: Task[], day: ISODate): Task[] {
  const rigid: Task[] = [];
  const flexible: Task[] = [];
  for (const t of tasks) {
    if (t.date !== day || isDone(t) || !alive(t)) continue;
    (t.kind === 'rigid' ? rigid : flexible).push(t);
  }
  rigid.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  flexible.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return [...rigid, ...flexible];
}

// The evening line not saved yet, kept on the device by date so it survives
// closing the app and midnight. Read back only for the same day.
export const EVENING_DRAFT_KEY = 'timedrive.eveningDraft';

export function draftFor(raw: string | null, day: ISODate): string {
  if (!raw) return '';
  try {
    const d = JSON.parse(raw) as { date?: unknown; text?: unknown };
    return d.date === day && typeof d.text === 'string' ? d.text : '';
  } catch {
    return '';
  }
}

export function draftRecord(day: ISODate, text: string): string | null {
  return text.trim() ? JSON.stringify({ date: day, text }) : null;
}

// The steak of the day is chosen from the day's steak-tagged tasks and the
// next step of each current goal. A step whose goal was reached or dropped
// (or deleted) is not offered: only a current goal hands the day its steak.
export function steaksForDay(onDay: Task[], fromGoals: Task[], goals: Map<string, Elephant>): Task[] {
  const seen = new Set<string>();
  const out: Task[] = [];
  for (const t of [...onDay.filter((x) => x.tag === 'steak'), ...fromGoals]) {
    if (seen.has(t.id)) continue;
    if (t.elephantId && !canSchedule(goals.get(t.elephantId))) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out;
}
