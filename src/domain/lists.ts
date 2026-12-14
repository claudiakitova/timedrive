// What the Lists screen shows, as pure functions. The whole database is read
// again after every change, so these run on every tick of a checkbox: each
// one walks the tasks once, never once per row.

import { fromISODate, shiftDays } from './dates';
import { alive } from './plan';
import type { ISODate, Reward, Task } from './types';

// How many rows a list draws before "Show all".
export const LIST_PAGE = 30;

// Small joys enjoyed more than this many days ago fold into "Earlier".
export const JOYS_RECENT_DAYS = 30;

export function taskIndex(tasks: Task[]): Map<string, Task> {
  const byId = new Map<string, Task>();
  for (const t of tasks) byId.set(t.id, t);
  return byId;
}

export interface JoyRow {
  reward: Reward;
  // The task that earns it.
  afterTitle?: string;
}

export interface JoysView {
  // Not enjoyed yet, oldest first, then the ones enjoyed in the last 30 days, newest first.
  current: JoyRow[];
  // Enjoyed more than 30 days ago, newest first.
  earlier: JoyRow[];
}

export function joysView(rewards: Reward[], byId: Map<string, Task>, day: ISODate): JoysView {
  const open: JoyRow[] = [];
  const recent: JoyRow[] = [];
  const earlier: JoyRow[] = [];
  // Enjoyed before local midnight of this day, 30 days ago, counts as earlier.
  const cutoff = fromISODate(shiftDays(day, -JOYS_RECENT_DAYS)).getTime();
  for (const r of rewards) {
    if (!alive(r)) continue;
    const after = r.afterTaskId ? byId.get(r.afterTaskId) : undefined;
    const row: JoyRow = { reward: r, afterTitle: after?.title };
    if (!r.claimedAt) open.push(row);
    else if (Date.parse(r.claimedAt) < cutoff) earlier.push(row);
    else recent.push(row);
  }
  open.sort((a, b) => a.reward.createdAt.localeCompare(b.reward.createdAt));
  const newestClaimed = (a: JoyRow, b: JoyRow) => (b.reward.claimedAt ?? '').localeCompare(a.reward.claimedAt ?? '');
  recent.sort(newestClaimed);
  earlier.sort(newestClaimed);
  return { current: [...open, ...recent], earlier };
}

// The first LIST_PAGE rows, or all of them once the person asked to see all.
export function page<T>(rows: T[], showAll: boolean, size = LIST_PAGE): { shown: T[]; hidden: number } {
  if (showAll || rows.length <= size) return { shown: rows, hidden: 0 };
  return { shown: rows.slice(0, size), hidden: rows.length - size };
}
