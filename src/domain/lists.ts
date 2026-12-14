// What the Lists screen shows, as pure functions. The whole database is read
// again after every change, so these run on every tick of a checkbox: each
// one walks the tasks once, never once per row.

import type { Task } from './types';

export function taskIndex(tasks: Task[]): Map<string, Task> {
  const byId = new Map<string, Task>();
  for (const t of tasks) byId.set(t.id, t);
  return byId;
}
