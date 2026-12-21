// The rules of the method, as pure functions over plain records. No storage,
// no React: everything here is tested in plan.test.ts.

import { daysBetween, timestampToDate, weekdayOf } from './dates';
import type {
  DailyCheck,
  DailyItem,
  DayPlan,
  Elephant,
  ISODate,
  MemoirEntry,
  Task,
  Timestamp,
} from './types';

export const alive = <T extends { deletedAt?: string }>(r: T) => !r.deletedAt;
export const isDone = (t: Task) => Boolean(t.doneAt);

function byTime(a: Task, b: Task) {
  return (a.time ?? '99:99').localeCompare(b.time ?? '99:99') || a.createdAt.localeCompare(b.createdAt);
}

function byDateThenTime(a: Task, b: Task) {
  return (a.date ?? '').localeCompare(b.date ?? '') || byTime(a, b);
}

// What the Plan screen shows for a set of days (one day or a week): rigid
// tasks in time order, then flexible ones. Done tasks stay, ticked, at the end
// of their group's undone part so the list doesn't jump while you tick.
export function tasksForDays(tasks: Task[], days: ISODate[]) {
  const set = new Set(days);
  const inRange = tasks.filter((t) => alive(t) && t.date && set.has(t.date));
  const rigid = inRange.filter((t) => t.kind === 'rigid').sort(byDateThenTime);
  const flexible = inRange
    .filter((t) => t.kind === 'flexible')
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.createdAt.localeCompare(b.createdAt));
  return { rigid, flexible };
}

// Flexible tasks with no day yet: the inbox on the Lists screen.
export function inbox(tasks: Task[]) {
  return tasks
    .filter((t) => alive(t) && !t.date && !isDone(t) && t.tag !== 'frog' && !t.elephantId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// Frogs that aren't eaten yet, longest-waiting first.
export function frogs(tasks: Task[]) {
  return tasks
    .filter((t) => alive(t) && t.tag === 'frog' && !isDone(t))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function frogAgeDays(frog: Task, day: ISODate): number {
  return Math.max(0, daysBetween(timestampToDate(frog.createdAt), day));
}

// Unfinished flexible tasks from days before `day`. Rigid tasks are left
// alone: a missed 3 pm meeting doesn't move to tomorrow at 3 pm.
export function leftBehind(tasks: Task[], day: ISODate) {
  return tasks
    .filter((t) => alive(t) && t.kind === 'flexible' && !isDone(t) && t.date && t.date < day)
    .sort(byDateThenTime);
}

export function moveToDay(tasks: Task[], day: ISODate, now: Timestamp): Task[] {
  return tasks.map((t) => ({ ...t, date: day, updatedAt: now }));
}

// Daily items due on a day, with whether each is checked. A day keeps the
// list it had: an item shows from the day it was made until the day it was
// deleted (that day and later it's gone), and a paused one drops off, except
// on days it was ticked. A tick is proof it was there, so a ticked day keeps
// its item even if the weekdays changed since.
export function dailyFor(items: DailyItem[], checks: DailyCheck[], day: ISODate) {
  const wd = weekdayOf(day);
  const checked = new Set(checks.filter((c) => alive(c) && c.date === day).map((c) => c.dailyItemId));
  return items
    .filter((i) => {
      if (i.deletedAt && timestampToDate(i.deletedAt) <= day) return false;
      if (checked.has(i.id)) return true;
      return i.active && i.weekdays.includes(wd) && timestampToDate(i.createdAt) <= day;
    })
    .sort((a, b) => a.order - b.order)
    .map((item) => ({ item, done: checked.has(item.id) }));
}

export function dailyCheckId(itemId: string, day: ISODate) {
  return `${itemId}_${day}`;
}

// Steaks of an elephant in their order.
export function steaksOf(elephantId: string, tasks: Task[]) {
  return tasks
    .filter((t) => alive(t) && t.elephantId === elephantId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt));
}

export function progress(elephantId: string, tasks: Task[]) {
  const steaks = steaksOf(elephantId, tasks);
  return { done: steaks.filter(isDone).length, total: steaks.length };
}

export function nextSteak(elephantId: string, tasks: Task[]): Task | undefined {
  return steaksOf(elephantId, tasks).find((t) => !isDone(t));
}

// Move one steak from position `from` to `to` and renumber the rest 0..n-1.
// Returns only the steaks whose order changed.
export function reorder(steaks: Task[], from: number, to: number, now: Timestamp): Task[] {
  if (from === to || from < 0 || to < 0 || from >= steaks.length || to >= steaks.length) return [];
  const list = [...steaks];
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  return list
    .map((t, i) => ({ t, i }))
    .filter(({ t, i }) => t.order !== i)
    .map(({ t, i }) => ({ ...t, order: i, updatedAt: now }));
}

// Candidates for the steak of the day: the next undone steak of each active
// elephant, plus loose steak-tagged tasks.
export function steakCandidates(elephants: Elephant[], tasks: Task[]) {
  const fromElephants = elephants
    .filter((e) => alive(e) && e.status === 'active')
    .map((e) => nextSteak(e.id, tasks))
    .filter((t): t is Task => Boolean(t));
  const loose = tasks.filter((t) => alive(t) && t.tag === 'steak' && !t.elephantId && !isDone(t));
  return [...fromElephants, ...loose];
}

// The three highlighted things of a day, resolved to tasks. An id that points
// at a deleted task resolves to nothing, so the slot asks to be chosen again.
export function highlights(plan: DayPlan | undefined, tasks: Task[]) {
  const find = (id?: string) => (id ? tasks.find((t) => t.id === id && alive(t)) : undefined);
  return {
    main: find(plan?.mainTaskId),
    frog: find(plan?.frogId),
    steak: find(plan?.mainSteakId),
  };
}

export type MemoirGrouping = 'day' | 'week' | 'year';

export function groupMemoir(entries: MemoirEntry[], by: MemoirGrouping, weekKey: (d: ISODate) => string) {
  const key = (d: ISODate) => (by === 'day' ? d : by === 'week' ? weekKey(d) : d.slice(0, 4));
  const groups = new Map<string, MemoirEntry[]>();
  for (const e of entries.filter(alive).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))) {
    const k = key(e.date);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(e);
  }
  return [...groups.entries()].map(([k, list]) => ({ key: k, entries: list }));
}

// The same tip all day, a different one the next day.
export function tipIndexFor(day: ISODate, count: number): number {
  if (count === 0) return 0;
  const n = Math.floor(Date.parse(day + 'T00:00:00Z') / 86_400_000);
  return ((n % count) + count) % count;
}
