import { describe, expect, it } from 'vitest';
import {
  byId,
  chosenIds,
  doneOn,
  followToday,
  formProblem,
  isEvening,
  newestFirst,
  slotIsEmpty,
  slotsForMoved,
  slotsToFill,
  steakChoices,
  toggleTake,
  toInbox,
} from './day';
import { highlights, leftBehind, steakCandidates } from './plan';
import type { DayPlan, Elephant, Task } from './types';

const T0 = '2026-12-01T09:00:00.000Z';
let n = 0;
function task(fields: Partial<Task>): Task {
  n++;
  return { id: `t${n}`, title: `Task ${n}`, kind: 'flexible', createdAt: T0, updatedAt: T0, ...fields };
}
function plan(fields: Partial<DayPlan>): DayPlan {
  return { id: '2026-12-01', date: '2026-12-01', createdAt: T0, updatedAt: T0, ...fields };
}
function elephant(fields: Partial<Elephant>): Elephant {
  n++;
  return { id: `e${n}`, title: `Goal ${n}`, status: 'active', createdAt: T0, updatedAt: T0, ...fields };
}

describe('followToday: the day shown when the app comes back', () => {
  it('moves from the old today to the new today', () => {
    expect(followToday('2026-12-13', '2026-12-13', '2026-12-14')).toBe('2026-12-14');
  });
  it('leaves a date the person went to on purpose', () => {
    expect(followToday('2026-12-20', '2026-12-13', '2026-12-14')).toBe('2026-12-20');
    expect(followToday('2026-12-10', '2026-12-13', '2026-12-14')).toBe('2026-12-10');
  });
  it('does nothing when the day has not changed', () => {
    expect(followToday('2026-12-13', '2026-12-13', '2026-12-13')).toBe('2026-12-13');
  });
});

describe('isEvening', () => {
  it('starts at 18:00 local time', () => {
    expect(isEvening(new Date(2026, 11, 14, 17, 59))).toBe(false);
    expect(isEvening(new Date(2026, 11, 14, 18, 0))).toBe(true);
  });
});

describe('slots that fill themselves', () => {
  const frog = task({ id: 'frog', tag: 'frog', date: '2026-12-01' });
  const steak = task({ id: 'steak', tag: 'steak', date: '2026-12-01' });
  const other = task({ id: 'other', tag: 'frog', date: '2026-12-01' });
  const gone = task({ id: 'gone', tag: 'frog', date: '2026-12-01', deletedAt: T0 });
  const map = byId([frog, steak, other, gone]);

  it('a frog for a day with no frog becomes the frog of the day', () => {
    expect(slotsToFill(frog, undefined, map)).toEqual(['frogId']);
    expect(slotsToFill(frog, plan({ mainTaskId: 'other' }), map)).toEqual(['frogId']);
  });
  it('a steak fills the steak slot', () => {
    expect(slotsToFill(steak, plan({}), map)).toEqual(['mainSteakId']);
  });
  it('never replaces a slot already chosen', () => {
    expect(slotsToFill(frog, plan({ frogId: 'other' }), map)).toEqual([]);
  });
  it('fills a slot whose choice was deleted', () => {
    expect(slotIsEmpty(plan({ frogId: 'gone' }), 'frogId', map)).toBe(true);
    expect(slotsToFill(frog, plan({ frogId: 'gone' }), map)).toEqual(['frogId']);
  });
  it('treats a deleted day plan as empty', () => {
    expect(slotsToFill(frog, plan({ frogId: 'other', deletedAt: T0 }), map)).toEqual(['frogId']);
  });
  it('skips tasks with no day, no tag, already done, or already the main task', () => {
    expect(slotsToFill({ ...frog, date: undefined }, undefined, map)).toEqual([]);
    expect(slotsToFill({ ...frog, tag: undefined }, undefined, map)).toEqual([]);
    expect(slotsToFill({ ...frog, doneAt: T0 }, undefined, map)).toEqual([]);
    expect(slotsToFill(frog, plan({ mainTaskId: 'frog' }), map)).toEqual([]);
    expect(slotsToFill(frog, undefined, map, true)).toEqual([]);
  });

  // Left-behind tasks moved to today, by "Move to today" or the fresh start.
  const old = (fields: Partial<Task>) => task({ date: '2026-11-28', ...fields });
  it('several tasks moved to a day fill its empty frog and steak slots, the first of each', () => {
    const moved = [old({ id: 'plain' }), old({ id: 'frog1', tag: 'frog' }), old({ id: 'steak1', tag: 'steak' }), old({ id: 'frog2', tag: 'frog' })];
    expect(slotsForMoved(moved, '2026-12-01', undefined, byId(moved))).toEqual({ frogId: 'frog1', mainSteakId: 'steak1' });
  });
  it('moved tasks never replace a choice, and fill only what is empty', () => {
    const moved = [old({ id: 'frog1', tag: 'frog' }), old({ id: 'steak1', tag: 'steak' })];
    const all = byId([...moved, other]);
    expect(slotsForMoved(moved, '2026-12-01', plan({ frogId: 'other' }), all)).toEqual({ mainSteakId: 'steak1' });
    expect(slotsForMoved(moved, '2026-12-01', plan({ frogId: 'gone' }), all)).toEqual({ frogId: 'frog1', mainSteakId: 'steak1' });
  });
  it('moved tasks with no frog or steak among them fill nothing', () => {
    const moved = [old({ id: 'plain' }), old({ id: 'done', tag: 'frog', doneAt: T0 })];
    expect(slotsForMoved(moved, '2026-12-01', undefined, byId(moved))).toEqual({});
  });
});

describe('the top card and the lists show each task once', () => {
  it('collects the chosen ids', () => {
    const a = task({ id: 'a' });
    const b = task({ id: 'b', tag: 'frog' });
    const hl = highlights(plan({ mainTaskId: 'a', frogId: 'b' }), [a, b]);
    expect([...chosenIds(hl)].sort()).toEqual(['a', 'b']);
  });
});

describe('doneOn: the evening line', () => {
  it('counts tasks ticked that day, wherever they were planned', () => {
    const at = (h: number) => new Date(2026, 11, 14, h).toISOString();
    const frog = task({ tag: 'frog', date: '2026-12-14', doneAt: at(9) });
    const tasks = [
      frog,
      task({ date: '2026-12-10', doneAt: at(12) }),
      task({ date: '2026-12-14' }),
      task({ date: '2026-12-13', doneAt: new Date(2026, 11, 13, 22).toISOString() }),
      task({ date: '2026-12-14', doneAt: at(10), deletedAt: at(11) }),
    ];
    expect(doneOn(tasks, '2026-12-14', { frog })).toEqual({ count: 2, main: false, frog: true, steak: false });
  });
});

describe('fresh start', () => {
  it('lists the newest left-behind tasks first', () => {
    const tasks = [
      task({ id: 'old', date: '2026-11-20' }),
      task({ id: 'new', date: '2026-12-13' }),
      task({ id: 'mid', date: '2026-12-01' }),
    ];
    expect(newestFirst(leftBehind(tasks, '2026-12-14')).map((t) => t.id)).toEqual(['new', 'mid', 'old']);
  });

  it('takes at most three', () => {
    let s = new Set<string>();
    for (const id of ['a', 'b', 'c', 'd']) s = toggleTake(s, id);
    expect([...s]).toEqual(['a', 'b', 'c']);
    s = toggleTake(s, 'b');
    s = toggleTake(s, 'd');
    expect([...s]).toEqual(['a', 'c', 'd']);
  });

  it('sending to the inbox clears the date and nothing else', () => {
    const t = task({ id: 'x', date: '2026-12-01', notes: 'keep' });
    const [moved] = toInbox([t], '2026-12-14T08:00:00.000Z');
    expect(moved.date).toBeUndefined();
    expect('date' in moved).toBe(false);
    expect(moved.notes).toBe('keep');
    expect(moved.updatedAt).toBe('2026-12-14T08:00:00.000Z');
    expect(t.date).toBe('2026-12-01');
  });

  it('stays fast with five years of tasks and 400 left behind', () => {
    const many: Task[] = [];
    for (let i = 0; i < 15_000; i++) {
      const d = new Date(2022, 0, 1 + (i % 1800));
      const date = d.toISOString().slice(0, 10);
      many.push(task({ date, doneAt: i % 37 === 0 ? undefined : T0 }));
    }
    const start = performance.now();
    const behind = newestFirst(leftBehind(many, '2027-01-01'));
    let s = new Set<string>();
    for (const t of behind.slice(0, 5)) s = toggleTake(s, t.id);
    const ms = performance.now() - start;
    expect(behind.length).toBeGreaterThan(400);
    expect(s.size).toBe(3);
    expect(ms).toBeLessThan(200);
  });
});

describe('steakChoices', () => {
  it('matches steakCandidates', () => {
    const g1 = elephant({});
    const g2 = elephant({});
    const g3 = elephant({ status: 'done' });
    const tasks = [
      task({ elephantId: g1.id, tag: 'steak', order: 1 }),
      task({ elephantId: g1.id, tag: 'steak', order: 0, doneAt: T0 }),
      task({ elephantId: g1.id, tag: 'steak', order: 2 }),
      task({ elephantId: g2.id, tag: 'steak', order: 0, deletedAt: T0 }),
      task({ elephantId: g2.id, tag: 'steak', order: 3 }),
      task({ elephantId: g3.id, tag: 'steak', order: 0 }),
      task({ tag: 'steak' }),
      task({ tag: 'steak', doneAt: T0 }),
    ];
    const els = [g1, g2, g3];
    expect(steakChoices(els, tasks).map((t) => t.id)).toEqual(steakCandidates(els, tasks).map((t) => t.id));
  });

  it('goes over the tasks once with 60 goals and 15,000 tasks', () => {
    const els = Array.from({ length: 60 }, () => elephant({}));
    const tasks = Array.from({ length: 15_000 }, (_, i) => task({ elephantId: els[i % 60].id, tag: 'steak', order: i, doneAt: i < 9000 ? T0 : undefined }));
    const start = performance.now();
    const list = steakChoices(els, tasks);
    expect(performance.now() - start).toBeLessThan(100);
    expect(list).toHaveLength(60);
  });
});

describe('the task form', () => {
  it('refuses a timed task without a start time, so it can never be saved with time "" and vanish', () => {
    expect(formProblem({ title: 'Dentist', kind: 'rigid', time: '' })).toBe('time');
    expect(formProblem({ title: 'Dentist', kind: 'rigid', time: '9' })).toBe('time');
    expect(formProblem({ title: 'Dentist', kind: 'rigid', time: '09:30' })).toBeUndefined();
  });
  it('lets a flexible task go without a time, and asks for a name first', () => {
    expect(formProblem({ title: 'Call Mom', kind: 'flexible', time: '' })).toBeUndefined();
    expect(formProblem({ title: '  ', kind: 'rigid', time: '' })).toBe('title');
  });
});
