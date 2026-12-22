import { describe, expect, it } from 'vitest';
import {
  byId,
  chooseSlot,
  chosenIds,
  closeTheDay,
  draftFor,
  draftRecord,
  eveningDayOf,
  mainChoices,
  planMoves,
  plansByDate,
  plansWith,
  restoreDates,
  slotsOfOthers,
  reverseSlots,
  slotsHolding,
  whereTheyWait,
  doneOn,
  followToday,
  formProblem,
  isEvening,
  newestFirst,
  slotIsEmpty,
  slotsForMoved,
  slotsToFill,
  steakChoices,
  steaksForDay,
  toggleTake,
  toInbox,
  stillHolding,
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

describe('moving tasks between days', () => {
  const now = '2026-12-21T08:00:00.000Z';
  const dayPlan = (date: string, fields: Partial<DayPlan>) => plan({ id: date, date, ...fields });

  it('the fresh start: taken tasks move to today, the rest wait without a day', () => {
    const a = task({ id: 'a', date: '2026-12-18' });
    const b = task({ id: 'b', date: '2026-12-17' });
    const m = planMoves([{ task: a, to: '2026-12-21', keepRole: true }, { task: b, to: undefined }], new Map(), byId([a, b]), now);
    expect(m.tasks.map((t) => [t.id, t.date, t.updatedAt])).toEqual([['a', '2026-12-21', now], ['b', undefined, now]]);
    expect('date' in m.tasks[1]).toBe(false);
    expect(m.slots).toEqual([]);
  });

  it('a task leaves every slot of its old day, so it is never main on two days', () => {
    const a = task({ id: 'a', date: '2026-12-18' });
    const plans = plansByDate([dayPlan('2026-12-18', { mainTaskId: 'a' })]);
    const m = planMoves([{ task: a, to: undefined }], plans, byId([a]), now);
    expect(m.slots).toEqual([{ date: '2026-12-18', field: 'mainTaskId', from: 'a', to: undefined }]);
  });

  it('the main task of its old day becomes the main task of today if today has none', () => {
    const a = task({ id: 'a', date: '2026-12-18' });
    const plans = plansByDate([dayPlan('2026-12-18', { mainTaskId: 'a' })]);
    const m = planMoves([{ task: a, to: '2026-12-21', keepRole: true }], plans, byId([a]), now);
    expect(m.slots).toContainEqual({ date: '2026-12-21', field: 'mainTaskId', from: undefined, to: 'a' });
  });

  it('keeps a choice already made, and falls back to the frog or steak tag', () => {
    const a = task({ id: 'a', date: '2026-12-18', tag: 'frog' });
    const other = task({ id: 'other', date: '2026-12-21' });
    const plans = plansByDate([dayPlan('2026-12-18', { mainTaskId: 'a' }), dayPlan('2026-12-21', { mainTaskId: 'other' })]);
    const m = planMoves([{ task: a, to: '2026-12-21', keepRole: true }], plans, byId([a, other]), now);
    expect(m.slots).toContainEqual({ date: '2026-12-21', field: 'frogId', from: undefined, to: 'a' });
    expect(m.slots.some((c) => c.date === '2026-12-21' && c.field === 'mainTaskId')).toBe(false);
  });

  it('fills each slot once and never puts one task in two slots', () => {
    const f1 = task({ id: 'f1', date: '2026-12-18', tag: 'frog' });
    const f2 = task({ id: 'f2', date: '2026-12-18', tag: 'frog' });
    const plans = plansByDate([dayPlan('2026-12-18', { mainTaskId: 'f1', frogId: 'f1' })]);
    const m = planMoves([f1, f2].map((t) => ({ task: t, to: '2026-12-21', keepRole: true })), plans, byId([f1, f2]), now);
    const today = m.slots.filter((c) => c.date === '2026-12-21');
    expect(today).toEqual([
      { date: '2026-12-21', field: 'mainTaskId', from: undefined, to: 'f1' },
      { date: '2026-12-21', field: 'frogId', from: undefined, to: 'f2' },
    ]);
  });

  it('a task already on that day is left alone', () => {
    const a = task({ id: 'a', date: '2026-12-21' });
    expect(planMoves([{ task: a, to: '2026-12-21' }], new Map(), byId([a]), now)).toEqual({ tasks: [], slots: [] });
  });

  it('undo puts each task back on its old day and each slot back as it was', () => {
    const a = task({ id: 'a', date: '2026-12-18', title: 'Old' });
    const b = task({ id: 'b' });
    const plans = plansByDate([dayPlan('2026-12-18', { mainTaskId: 'a' })]);
    const m = planMoves([{ task: a, to: '2026-12-21', keepRole: true }, { task: b, to: '2026-12-21' }], plans, byId([a, b]), now);
    const later = '2026-12-21T08:00:05.000Z';
    const edited = m.tasks.map((t) => ({ ...t, title: t.id === 'a' ? 'Renamed' : t.title }));
    const back = restoreDates(edited, [a, b], later);
    expect(back.map((t) => [t.id, t.date, t.title, t.updatedAt])).toEqual([['a', '2026-12-18', 'Renamed', later], ['b', undefined, b.title, later]]);
    expect('date' in back[1]).toBe(false);
    const after = plansByDate(plansWith(m.slots, plans, now));
    const undone = plansByDate(plansWith(reverseSlots(m.slots), after, later));
    expect(undone.get('2026-12-18')?.mainTaskId).toBe('a');
    expect(undone.get('2026-12-21')?.mainTaskId).toBeUndefined();
  });

  it('undo leaves a task ticked since the move where it is, with its slot', () => {
    const a = task({ id: 'a', date: '2026-12-18', tag: 'steak' });
    const b = task({ id: 'b', date: '2026-12-18' });
    const c = task({ id: 'c' });
    const plans = plansByDate([dayPlan('2026-12-18', { mainSteakId: 'a', mainTaskId: 'b' })]);
    const m = planMoves([{ task: a, to: '2026-12-21', keepRole: true }, { task: b, to: '2026-12-21', keepRole: true }, { task: c, to: '2026-12-21' }], plans, byId([a, b, c]), now);
    const later = '2026-12-21T08:00:05.000Z';
    const ticked = m.tasks.map((t) => (t.id === 'a' ? { ...t, doneAt: later } : t));
    const back = restoreDates(ticked, [a, b, c], later);
    expect(back.map((t) => [t.id, t.date])).toEqual([['b', '2026-12-18'], ['c', undefined]]);
    const after = plansByDate(plansWith(m.slots, plans, now));
    expect(after.get('2026-12-21')?.mainSteakId).toBe('a');
    const undo = stillHolding(slotsOfOthers(reverseSlots(m.slots), new Set(['a'])), after);
    const undone = plansByDate(plansWith(undo, after, later));
    expect(undone.get('2026-12-21')?.mainSteakId).toBe('a');
    expect(undone.get('2026-12-18')?.mainSteakId).toBeUndefined();
    expect(undone.get('2026-12-18')?.mainTaskId).toBe('b');
    expect(undone.get('2026-12-21')?.mainTaskId).toBeUndefined();
  });

  it('undo still moves back a task that was already done before the move', () => {
    const a = task({ id: 'a', date: '2026-12-18', doneAt: T0 });
    const moved = { ...a, date: '2026-12-21' };
    expect(restoreDates([moved], [a], T0).map((t) => t.date)).toEqual(['2026-12-18']);
  });

  it('writes one plan per day, creating a plan for a day that had none', () => {
    const out = plansWith(
      [{ date: '2026-12-21', field: 'mainTaskId', to: 'a' }, { date: '2026-12-21', field: 'frogId', to: 'b' }],
      new Map(),
      now,
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: '2026-12-21', date: '2026-12-21', mainTaskId: 'a', frogId: 'b', createdAt: now });
  });

  it('says where the sent tasks wait', () => {
    expect(whereTheyWait([task({}), task({ tag: 'frog' }), task({ tag: 'steak', elephantId: 'e' }), task({ tag: 'steak' })])).toEqual({ inbox: 2, frogs: 1, steps: 1 });
  });

  it('stays fast moving 400 tasks among five years of plans', () => {
    const plans: DayPlan[] = [];
    const tasks: Task[] = [];
    for (let i = 0; i < 1800; i++) {
      const date = new Date(2022, 0, 1 + i).toISOString().slice(0, 10);
      const t = task({ date });
      tasks.push(t);
      plans.push(dayPlan(date, { mainTaskId: t.id }));
    }
    const start = performance.now();
    const m = planMoves(tasks.slice(0, 400).map((t) => ({ task: t, to: undefined })), plansByDate(plans), byId(tasks), now);
    expect(performance.now() - start).toBeLessThan(100);
    expect(m.slots).toHaveLength(400);
  });
});

describe('one task, one slot', () => {
  it('choosing a task for a slot takes it out of the other two', () => {
    const p = plan({ mainTaskId: 'a', mainSteakId: 'b' });
    expect(chooseSlot(p, '2026-12-01', 'mainSteakId', 'a')).toEqual([
      { date: '2026-12-01', field: 'mainSteakId', from: 'b', to: 'a' },
      { date: '2026-12-01', field: 'mainTaskId', from: 'a', to: undefined },
    ]);
  });
  it('unpinning changes only that slot', () => {
    expect(chooseSlot(plan({ frogId: 'a' }), '2026-12-01', 'frogId', undefined)).toEqual([{ date: '2026-12-01', field: 'frogId', from: 'a', to: undefined }]);
  });
  it('finds the slots a task holds on a day', () => {
    expect(slotsHolding(plan({ mainTaskId: 'a', frogId: 'a' }), 'a')).toEqual(['mainTaskId', 'frogId']);
    expect(slotsHolding(plan({ mainTaskId: 'a', deletedAt: T0 }), 'a')).toEqual([]);
  });
});

describe('the evening', () => {
  it('belongs to today after 6 PM and to yesterday until 4 AM', () => {
    expect(eveningDayOf(new Date(2026, 11, 20, 17, 59))).toBeUndefined();
    expect(eveningDayOf(new Date(2026, 11, 20, 18, 0))).toBe('2026-12-20');
    expect(eveningDayOf(new Date(2026, 11, 21, 0, 30))).toBe('2026-12-20');
    expect(eveningDayOf(new Date(2026, 11, 21, 3, 59))).toBe('2026-12-20');
    expect(eveningDayOf(new Date(2026, 11, 21, 4, 0))).toBeUndefined();
    expect(eveningDayOf(new Date(2027, 0, 1, 1, 0))).toBe('2026-12-31');
  });

  it('Close the day lists unfinished flexible tasks and timed ones that have passed', () => {
    const day = '2026-12-20';
    const tasks = [
      task({ id: 'open', date: day }),
      task({ id: 'done', date: day, doneAt: T0 }),
      task({ id: 'gone', date: day, deletedAt: T0 }),
      task({ id: 'other', date: '2026-12-19' }),
      task({ id: 'morning', kind: 'rigid', date: day, time: '09:00', durationMin: 60 }),
      task({ id: 'late', kind: 'rigid', date: day, time: '20:00', durationMin: 60 }),
      task({ id: 'met', kind: 'rigid', date: day, time: '10:00', doneAt: T0 }),
    ];
    const at19 = closeTheDay(tasks, day, 19 * 60);
    expect(at19.open.map((t) => t.id)).toEqual(['open']);
    expect(at19.passed.map((t) => t.id)).toEqual(['morning']);
    expect(closeTheDay(tasks, day, 24 * 60).passed.map((t) => t.id)).toEqual(['morning', 'late']);
  });

  it('Close the day lists a timed task that runs past midnight once it has started', () => {
    const day = '2026-12-20';
    const tasks = [
      task({ id: 'night', kind: 'rigid', date: day, time: '23:00', durationMin: 90 }),
      task({ id: 'evening', kind: 'rigid', date: day, time: '21:00', durationMin: 60 }),
    ];
    const ids = (minutes: number) => closeTheDay(tasks, day, minutes).passed.map((t) => t.id);
    expect(ids(22 * 60 + 30)).toEqual(['evening']);
    expect(ids(23 * 60)).toEqual(['evening']);
    expect(ids(23 * 60 + 30)).toEqual(['evening', 'night']);
    // 00:10 the next day: the evening card is still about Dec 20, and Plan
    // passes 24 * 60 for a day that is over.
    expect(eveningDayOf(new Date(2026, 11, 21, 0, 10))).toBe(day);
    expect(ids(24 * 60)).toEqual(['evening', 'night']);
    expect(ids(21 * 60 + 30)).toEqual([]);
  });

  it("offers tomorrow's tasks for its main task, timed ones first", () => {
    const tasks = [task({ id: 'f', date: '2026-12-21' }), task({ id: 'r', kind: 'rigid', date: '2026-12-21', time: '08:00' }), task({ id: 'x', date: '2026-12-21', doneAt: T0 })];
    expect(mainChoices(tasks, '2026-12-21').map((t) => t.id)).toEqual(['r', 'f']);
  });
});

describe('the unsaved evening line', () => {
  it('comes back for the same day only', () => {
    const raw = draftRecord('2026-12-20', 'Long walk with Tim');
    expect(draftFor(raw, '2026-12-20')).toBe('Long walk with Tim');
    expect(draftFor(raw, '2026-12-21')).toBe('');
  });
  it('is dropped when empty, and a broken record reads as nothing', () => {
    expect(draftRecord('2026-12-20', '  ')).toBeNull();
    expect(draftFor('{not json', '2026-12-20')).toBe('');
    expect(draftFor(null, '2026-12-20')).toBe('');
  });
});

describe('the steak chooser', () => {
  it('leaves out steps of a reached, dropped or deleted goal, even when dated today', () => {
    const live = elephant({});
    const reached = elephant({ status: 'done' });
    const dropped = elephant({ status: 'dropped' });
    const gone = elephant({ deletedAt: T0 });
    const day = '2026-12-21';
    const onDay = [
      task({ id: 'loose', tag: 'steak', date: day }),
      task({ id: 'ok', tag: 'steak', date: day, elephantId: live.id }),
      task({ id: 'r', tag: 'steak', date: day, elephantId: reached.id }),
      task({ id: 'd', tag: 'steak', date: day, elephantId: dropped.id }),
      task({ id: 'g', tag: 'steak', date: day, elephantId: gone.id }),
      task({ id: 'plain', date: day }),
    ];
    const next = task({ id: 'next', tag: 'steak', elephantId: live.id });
    const goals = new Map([live, reached, dropped, gone].map((e) => [e.id, e]));
    expect(steaksForDay(onDay, [onDay[1], next], goals).map((t) => t.id)).toEqual(['loose', 'ok', 'next']);
  });
});

describe('undo keeps a choice made after the move', () => {
  it('puts a slot back only while it still holds what the move put there', () => {
    const p = (fields: Partial<DayPlan>): DayPlan => ({ id: '2026-12-22', date: '2026-12-22', createdAt: T0, updatedAt: T0, ...fields });
    const undo = reverseSlots([{ date: '2026-12-22', field: 'mainTaskId', from: undefined, to: 'A' }]);
    expect(stillHolding(undo, plansByDate([p({ mainTaskId: 'A' })]))).toEqual([{ date: '2026-12-22', field: 'mainTaskId', from: 'A', to: undefined }]);
    expect(stillHolding(undo, plansByDate([p({ mainTaskId: 'B' })]))).toEqual([]);
  });
});
