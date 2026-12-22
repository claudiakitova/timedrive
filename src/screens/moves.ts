// Writing a move of tasks between days (worked out by planMoves in
// domain/day.ts) and undoing it. Tasks and day plans change in one
// transaction, so a day never shows a task that has already left it.

import { db } from '../data/db';
import { plansByDate, plansWith, restoreDates, reverseSlots, slotsOfOthers, stillHolding, type SlotChange } from '../domain/day';
import { alive } from '../domain/plan';
import type { DayPlan, ISODate, Task } from '../domain/types';

export interface Written {
  tasks: Task[];
  slots: SlotChange[];
}

export async function writeMove(move: Written, plans: Map<ISODate, DayPlan>) {
  const stamp = new Date().toISOString();
  await db.transaction('rw', db.tasks, db.dayPlans, async () => {
    if (move.tasks.length) await db.tasks.bulkPut(move.tasks);
    if (move.slots.length) await db.dayPlans.bulkPut(plansWith(move.slots, plans, stamp));
  });
}

export async function writeSlots(slots: SlotChange[]) {
  if (!slots.length) return;
  const stamp = new Date().toISOString();
  await db.transaction('rw', db.dayPlans, async () => {
    const plans = plansByDate((await db.dayPlans.bulkGet([...new Set(slots.map((c) => c.date))])).filter((p): p is DayPlan => Boolean(p)));
    await db.dayPlans.bulkPut(plansWith(slots, plans, stamp));
  });
}

// The undo of a move: each task back on the day it had before (`before` are
// the tasks as they were), each slot back as it was. Reads the tasks again,
// so a tick or a rename made in the seconds since is kept, and a task ticked
// since stays on its new day with its slot.
export function undoMove(before: Task[], move: Written) {
  return async () => {
    const stamp = new Date().toISOString();
    let staying = new Set<string>();
    await db.transaction('rw', db.tasks, db.dayPlans, async () => {
      const current = (await db.tasks.bulkGet(before.map((t) => t.id))).filter((t): t is Task => Boolean(t));
      const back = restoreDates(current, before, stamp);
      const goingBack = new Set(back.map((t) => t.id));
      staying = new Set(before.map((t) => t.id).filter((id) => !goingBack.has(id)));
      await db.tasks.bulkPut(back);
    });
    const plans = plansByDate((await db.dayPlans.toArray()).filter((p) => alive(p)));
    await writeSlots(stillHolding(slotsOfOthers(reverseSlots(move.slots), staying), plans));
  };
}
