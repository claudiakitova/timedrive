import { describe, expect, it } from 'vitest';
import { dayPlanFor, goalsByStatus, readyToFinish, steakSlotIsEmpty, steaksByElephant, summarize } from './goals';
import { progress, steaksOf } from './plan';
import type { DayPlan, Elephant, Task } from './types';

const T0 = '2026-12-01T09:00:00.000Z';
const DAY = '2026-12-14';
let n = 0;
function task(fields: Partial<Task>): Task {
  n++;
  return { id: `t${n}`, title: `Task ${n}`, kind: 'flexible', createdAt: T0, updatedAt: T0, ...fields };
}
function goal(fields: Partial<Elephant>): Elephant {
  n++;
  return { id: `e${n}`, title: `Goal ${n}`, status: 'active', createdAt: T0, updatedAt: T0, ...fields };
}
function plan(fields: Partial<DayPlan>): DayPlan {
  return { id: DAY, date: DAY, createdAt: T0, updatedAt: T0, ...fields };
}

describe('steaksByElephant', () => {
  it('groups steaks by goal in their order and skips deleted ones and loose tasks', () => {
    const tasks = [
      task({ id: 'b', elephantId: 'e', order: 1 }),
      task({ id: 'a', elephantId: 'e', order: 0 }),
      task({ id: 'gone', elephantId: 'e', order: 2, deletedAt: T0 }),
      task({ id: 'other', elephantId: 'f' }),
      task({ id: 'loose' }),
    ];
    const map = steaksByElephant(tasks);
    expect(map.get('e')!.map((t) => t.id)).toEqual(['a', 'b']);
    expect(map.get('f')!.map((t) => t.id)).toEqual(['other']);
    expect(map.size).toBe(2);
  });

  it('agrees with steaksOf and progress for every goal', () => {
    const tasks = [
      task({ elephantId: 'e', order: 2, doneAt: T0 }),
      task({ elephantId: 'e', order: 0 }),
      task({ elephantId: 'e', order: 1, doneAt: T0 }),
    ];
    const list = steaksByElephant(tasks).get('e')!;
    expect(list).toEqual(steaksOf('e', tasks));
    const s = summarize(list, DAY);
    expect({ done: s.done, total: s.total }).toEqual(progress('e', tasks));
  });

  it('handles five years of use (60 goals of 30 steaks among 15,000 tasks) in one pass', () => {
    const tasks: Task[] = [];
    for (let e = 0; e < 60; e++) for (let s = 0; s < 30; s++) tasks.push(task({ elephantId: `g${e}`, order: s, doneAt: s < 10 ? T0 : undefined }));
    while (tasks.length < 15_000) tasks.push(task({ date: '2025-01-01' }));
    const start = performance.now();
    const map = steaksByElephant(tasks);
    const rows = [...map.values()].map((list) => summarize(list, DAY));
    const ms = performance.now() - start;
    expect(rows).toHaveLength(60);
    expect(rows.every((r) => r.done === 10 && r.total === 30)).toBe(true);
    expect(ms).toBeLessThan(15);
  });
});

describe('summarize', () => {
  it('names the first undone steak as the next step', () => {
    const steaks = [task({ doneAt: T0, order: 0 }), task({ id: 'l3', title: 'Finish lesson 3', order: 1 }), task({ order: 2 })];
    const s = summarize(steaks, DAY);
    expect(s.next).toEqual({ kind: 'next', steak: steaks[1] });
    expect(s.done).toBe(1);
    expect(s.total).toBe(3);
  });

  it('says a steak is on today when it is planned for today', () => {
    const steaks = [task({ order: 0, date: DAY })];
    expect(summarize(steaks, DAY).next.kind).toBe('today');
  });

  it('shows a later steak that is on today rather than asking for a second one', () => {
    const steaks = [task({ id: 'first', order: 0 }), task({ id: 'later', order: 1, date: DAY })];
    const next = summarize(steaks, DAY).next;
    expect(next.kind).toBe('today');
    expect(next.kind !== 'none' && next.kind !== 'allDone' && next.steak.id).toBe('later');
  });

  it('says when a steak of this goal is the steak of the day', () => {
    const steaks = [task({ id: 'x', order: 0, date: DAY })];
    expect(summarize(steaks, DAY, plan({ mainSteakId: 'x' })).next.kind).toBe('steakOfDay');
  });

  it('ignores a deleted day plan', () => {
    const steaks = [task({ id: 'x', order: 0 })];
    expect(summarize(steaks, DAY, plan({ mainSteakId: 'x', deletedAt: T0 })).next.kind).toBe('next');
  });

  it('a steak planned for another day is still just the next step', () => {
    const steaks = [task({ order: 0, date: '2026-12-20' })];
    expect(summarize(steaks, DAY).next.kind).toBe('next');
  });

  it('asks for a next step when there are no steaks', () => {
    expect(summarize([], DAY)).toEqual({ done: 0, total: 0, next: { kind: 'none' } });
  });

  it('says all done when every steak is eaten', () => {
    expect(summarize([task({ doneAt: T0 })], DAY).next.kind).toBe('allDone');
  });
});

describe('steakSlotIsEmpty', () => {
  const tasks = [task({ id: 'alive' }), task({ id: 'eaten', doneAt: T0 }), task({ id: 'gone', deletedAt: T0 })];
  it('is empty with no plan, no steak, or a deleted plan', () => {
    expect(steakSlotIsEmpty(undefined, tasks)).toBe(true);
    expect(steakSlotIsEmpty(plan({ frogId: 'alive' }), tasks)).toBe(true);
    expect(steakSlotIsEmpty(plan({ mainSteakId: 'alive', deletedAt: T0 }), tasks)).toBe(true);
  });
  it('is empty when the chosen steak was deleted', () => {
    expect(steakSlotIsEmpty(plan({ mainSteakId: 'gone' }), tasks)).toBe(true);
    expect(steakSlotIsEmpty(plan({ mainSteakId: 'never-existed' }), tasks)).toBe(true);
  });
  it('never replaces a chosen steak, even one already done', () => {
    expect(steakSlotIsEmpty(plan({ mainSteakId: 'alive' }), tasks)).toBe(false);
    expect(steakSlotIsEmpty(plan({ mainSteakId: 'eaten' }), tasks)).toBe(false);
  });
});

describe('dayPlanFor', () => {
  it('finds the live plan of the day', () => {
    const p = plan({});
    expect(dayPlanFor([plan({ id: '2026-12-13', date: '2026-12-13' }), p], DAY)).toBe(p);
    expect(dayPlanFor([plan({ deletedAt: T0 })], DAY)).toBeUndefined();
  });
});

describe('readyToFinish', () => {
  it('offers to finish a current goal once its last steak is done', () => {
    expect(readyToFinish(goal({}), [task({ doneAt: T0 }), task({ doneAt: T0 })])).toBe(true);
    expect(readyToFinish(goal({}), [task({ doneAt: T0 }), task({})])).toBe(false);
    expect(readyToFinish(goal({}), [])).toBe(false);
    expect(readyToFinish(goal({ status: 'done' }), [task({ doneAt: T0 })])).toBe(false);
  });
});

describe('goalsByStatus', () => {
  it('keeps dropped goals findable and sorts each list', () => {
    const list = goalsByStatus([
      goal({ id: 'late', targetDate: '2027-06-01' }),
      goal({ id: 'soon', targetDate: '2027-01-01' }),
      goal({ id: 'open' }),
      goal({ id: 'old-drop', status: 'dropped', updatedAt: '2026-01-01T00:00:00.000Z' }),
      goal({ id: 'new-drop', status: 'dropped', updatedAt: '2026-12-01T00:00:00.000Z' }),
      goal({ id: 'won', status: 'done' }),
      goal({ id: 'deleted', status: 'dropped', deletedAt: T0 }),
    ]);
    expect(list.active.map((e) => e.id)).toEqual(['soon', 'late', 'open']);
    expect(list.done.map((e) => e.id)).toEqual(['won']);
    expect(list.dropped.map((e) => e.id)).toEqual(['new-drop', 'old-drop']);
  });
});
