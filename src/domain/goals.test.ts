import { describe, expect, it } from 'vitest';
import { canSchedule, dayPlanFor, goalsByStatus, nextStepOrder, putOnDay, reachedOn, readyToFinish, slotsToClear, steakSlotIsEmpty, steaksByElephant, summarize } from './goals';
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

describe('nextStepOrder', () => {
  it('puts a new step after every stored step of the goal, deleted ones left out', () => {
    expect(nextStepOrder([])).toBe(0);
    const a = task({ id: 'a', elephantId: 'g', order: 0 });
    const b = task({ id: 'b', elephantId: 'g', order: 1 });
    const gone = task({ id: 'c', elephantId: 'g', order: 5, deletedAt: T0 });
    expect(nextStepOrder([a])).toBe(1);
    expect(nextStepOrder([a, b, gone])).toBe(2);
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

describe('canSchedule', () => {
  it('lets only a current goal put its steps on a day', () => {
    expect(canSchedule(goal({}))).toBe(true);
    expect(canSchedule(goal({ status: 'done' }))).toBe(false);
    expect(canSchedule(goal({ status: 'dropped' }))).toBe(false);
    expect(canSchedule(goal({ deletedAt: T0 }))).toBe(false);
    expect(canSchedule(undefined)).toBe(false);
  });
});

describe('putOnDay', () => {
  const TOMORROW = '2026-12-15';
  const step = task({ id: 'step', elephantId: 'e' });
  const other = task({ id: 'other', elephantId: 'e' });
  const tasks = [step, other];
  const on = (date: string, mainSteakId?: string) => plan({ id: date, date, mainSteakId });

  it('fills tomorrow\'s steak slot when it is empty', () => {
    expect(putOnDay(step, TOMORROW, DAY, [], tasks)).toEqual({ fill: true, clear: [] });
    expect(putOnDay(step, TOMORROW, DAY, [on(TOMORROW)], tasks)).toEqual({ fill: true, clear: [] });
  });

  it('never replaces a steak already chosen for that day', () => {
    expect(putOnDay(step, TOMORROW, DAY, [on(TOMORROW, 'other')], tasks).fill).toBe(false);
  });

  it('moving today\'s steak to tomorrow empties today\'s slot, but not a past day\'s', () => {
    const plans = [on('2026-12-10', 'step'), on(DAY, 'step'), on(TOMORROW)];
    expect(putOnDay(step, TOMORROW, DAY, plans, tasks)).toEqual({ fill: true, clear: [DAY] });
  });

  it('leaves the target day alone when the step already is its steak', () => {
    expect(putOnDay(step, DAY, DAY, [on(DAY, 'step')], tasks)).toEqual({ fill: false, clear: [] });
  });
});

describe('slotsToClear', () => {
  const at = (date: string, mainSteakId?: string, deletedAt?: string) => plan({ id: date, date, mainSteakId, deletedAt });
  it('frees today\'s and later steak slots held by the goal\'s undone steps', () => {
    const steps = [task({ id: 'a', elephantId: 'e' }), task({ id: 'b', elephantId: 'e' }), task({ id: 'eaten', elephantId: 'e', doneAt: T0 })];
    const plans = [
      at('2026-12-10', 'a'), // a past day keeps what it was
      at(DAY, 'a'),
      at('2026-12-15', 'b'),
      at('2026-12-16', 'someone-else'),
      at('2026-12-17', 'eaten'), // eaten stays eaten
      at('2026-12-18', 'b', T0), // a deleted plan is not touched
    ];
    expect(slotsToClear(steps, plans, DAY)).toEqual([DAY, '2026-12-15']);
  });
  it('finds nothing for a goal whose steps are all done', () => {
    expect(slotsToClear([task({ id: 'x', doneAt: T0 })], [at(DAY, 'x')], DAY)).toEqual([]);
  });
});

describe('reachedOn', () => {
  it('is the day the last step was done, in local time', () => {
    const last = new Date(2026, 10, 15, 21, 30).toISOString(); // Nov 15, 2026, 9:30 PM here
    const steps = [task({ doneAt: new Date(2026, 9, 1, 12).toISOString() }), task({ doneAt: last }), task({})];
    expect(reachedOn(steps)).toBe('2026-11-15');
  });
  it('says nothing when no step was ever done', () => {
    expect(reachedOn([task({})])).toBeUndefined();
    expect(reachedOn([])).toBeUndefined();
  });
});
