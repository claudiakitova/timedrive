import { describe, expect, it } from 'vitest';
import { addMinutes, weekOf } from './dates';
import {
  dailyFor,
  frogAgeDays,
  frogs,
  groupMemoir,
  highlights,
  inbox,
  leftBehind,
  moveToDay,
  nextSteak,
  progress,
  reorder,
  steakCandidates,
  tasksForDays,
  tipIndexFor,
} from './plan';
import type { DailyCheck, DailyItem, Elephant, MemoirEntry, Task } from './types';

const T0 = '2026-12-01T09:00:00.000Z';
let n = 0;
function task(fields: Partial<Task>): Task {
  n++;
  return { id: `t${n}`, title: `Task ${n}`, kind: 'flexible', createdAt: T0, updatedAt: T0, ...fields };
}

describe('tasksForDays', () => {
  it('puts rigid tasks in time order and keeps flexible ones apart', () => {
    const tasks = [
      task({ id: 'late', kind: 'rigid', date: '2026-12-01', time: '15:00' }),
      task({ id: 'early', kind: 'rigid', date: '2026-12-01', time: '09:30' }),
      task({ id: 'flex', date: '2026-12-01' }),
      task({ id: 'other-day', date: '2026-12-02' }),
      task({ id: 'gone', date: '2026-12-01', deletedAt: T0 }),
    ];
    const { rigid, flexible } = tasksForDays(tasks, ['2026-12-01']);
    expect(rigid.map((t) => t.id)).toEqual(['early', 'late']);
    expect(flexible.map((t) => t.id)).toEqual(['flex']);
  });

  it('orders a week by day, then time', () => {
    const tasks = [
      task({ id: 'wed', kind: 'rigid', date: '2026-12-02', time: '08:00' }),
      task({ id: 'tue', kind: 'rigid', date: '2026-12-01', time: '18:00' }),
    ];
    expect(tasksForDays(tasks, weekOf('2026-12-01')).rigid.map((t) => t.id)).toEqual(['tue', 'wed']);
  });
});

describe('weekOf', () => {
  it('starts on Monday', () => {
    expect(weekOf('2026-12-03')).toEqual([
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
    ]);
  });
});

describe('moving unfinished tasks forward', () => {
  const tasks = [
    task({ id: 'old-flex', date: '2026-11-29' }),
    task({ id: 'old-done', date: '2026-11-29', doneAt: T0 }),
    task({ id: 'old-rigid', kind: 'rigid', date: '2026-11-30', time: '10:00' }),
    task({ id: 'today', date: '2026-12-01' }),
    task({ id: 'undated' }),
  ];

  it('finds only unfinished flexible tasks from earlier days', () => {
    expect(leftBehind(tasks, '2026-12-01').map((t) => t.id)).toEqual(['old-flex']);
  });

  it('moves them to the day and marks them changed', () => {
    const moved = moveToDay(leftBehind(tasks, '2026-12-01'), '2026-12-01', '2026-12-01T20:00:00.000Z');
    expect(moved).toHaveLength(1);
    expect(moved[0].date).toBe('2026-12-01');
    expect(moved[0].updatedAt).toBe('2026-12-01T20:00:00.000Z');
  });
});

describe('daily tasks', () => {
  const item = (id: string, weekdays: number[], order = 0, active = true): DailyItem => ({
    id, title: id, weekdays, active, order, createdAt: T0, updatedAt: T0,
  });
  const items = [item('gym', [1, 3, 5], 1), item('water', [0, 1, 2, 3, 4, 5, 6], 0), item('paused', [2], 2, false)];

  it('shows the items due on that weekday, in order', () => {
    // 2026-12-01 is a Tuesday
    expect(dailyFor(items, [], '2026-12-01').map((d) => d.item.id)).toEqual(['water']);
    // 2026-12-02 is a Wednesday
    expect(dailyFor(items, [], '2026-12-02').map((d) => d.item.id)).toEqual(['water', 'gym']);
  });

  it('knows what was checked that day, and that unchecking counts', () => {
    const checks: DailyCheck[] = [
      { id: 'water_2026-12-02', dailyItemId: 'water', date: '2026-12-02', createdAt: T0, updatedAt: T0 },
      { id: 'gym_2026-12-02', dailyItemId: 'gym', date: '2026-12-02', createdAt: T0, updatedAt: T0, deletedAt: T0 },
      { id: 'water_2026-12-01', dailyItemId: 'water', date: '2026-12-01', createdAt: T0, updatedAt: T0 },
    ];
    expect(dailyFor(items, checks, '2026-12-02').map((d) => d.done)).toEqual([true, false]);
  });

  describe('a day keeps the list it had', () => {
    // Made Wednesday Dec 2 (local noon, so the date is the same in any zone a test runs in).
    const made = '2026-12-02T12:00:00';
    const run = (fields: Partial<DailyItem>): DailyItem => ({
      id: 'run', title: 'run', weekdays: [0, 1, 2, 3, 4, 5, 6], active: true, order: 0,
      createdAt: new Date(made).toISOString(), updatedAt: new Date(made).toISOString(), ...fields,
    });
    const tick = (date: string): DailyCheck => ({ id: `run_${date}`, dailyItemId: 'run', date, createdAt: T0, updatedAt: T0 });
    const ids = (item: DailyItem, day: string, checks: DailyCheck[] = []) => dailyFor([item], checks, day).map((d) => d.item.id);

    it('does not show an item on days before it was made', () => {
      expect(ids(run({}), '2026-12-01')).toEqual([]);
      expect(ids(run({}), '2026-12-02')).toEqual(['run']);
      expect(ids(run({}), '2026-12-20')).toEqual(['run']);
    });

    it('keeps a deleted item on the days before it was deleted', () => {
      const gone = run({ deletedAt: new Date('2026-12-10T12:00:00').toISOString() });
      expect(ids(gone, '2026-12-05', [tick('2026-12-05')])).toEqual(['run']);
      expect(ids(gone, '2026-12-09')).toEqual(['run']);
      expect(ids(gone, '2026-12-10')).toEqual([]);
      expect(ids(gone, '2026-12-11')).toEqual([]);
      expect(ids(gone, '2026-12-10', [tick('2026-12-10')])).toEqual([]);
    });

    it('drops a paused item, except on days it was ticked', () => {
      const paused = run({ active: false });
      expect(dailyFor([paused], [tick('2026-12-05')], '2026-12-05')).toEqual([{ item: paused, done: true }]);
      expect(ids(paused, '2026-12-06')).toEqual([]);
      expect(ids(paused, '2026-12-20')).toEqual([]);
    });

    it('keeps a ticked day even after the weekdays changed', () => {
      // Dec 5, 2026 is a Saturday; the item is now weekdays only.
      const weekdays = run({ weekdays: [1, 2, 3, 4, 5] });
      expect(ids(weekdays, '2026-12-05', [tick('2026-12-05')])).toEqual(['run']);
      expect(ids(weekdays, '2026-12-12')).toEqual([]);
    });
  });
});

describe('elephants and steaks', () => {
  const e: Elephant = { id: 'e1', title: 'Learn Spanish', status: 'active', createdAt: T0, updatedAt: T0 };
  const steaks = [
    task({ id: 's2', elephantId: 'e1', order: 1, tag: 'steak' }),
    task({ id: 's1', elephantId: 'e1', order: 0, tag: 'steak', doneAt: T0 }),
    task({ id: 's3', elephantId: 'e1', order: 2, tag: 'steak' }),
    task({ id: 'gone', elephantId: 'e1', order: 3, tag: 'steak', deletedAt: T0 }),
  ];

  it('counts progress without deleted steaks', () => {
    expect(progress('e1', steaks)).toEqual({ done: 1, total: 3 });
  });

  it('picks the first unfinished steak as next', () => {
    expect(nextSteak('e1', steaks)?.id).toBe('s2');
  });

  it('reorders and returns only what changed', () => {
    const ordered = [steaks[1], steaks[0], steaks[2]]; // s1, s2, s3
    const changed = reorder(ordered, 2, 0, 'now');
    expect(changed.map((t) => [t.id, t.order])).toEqual([['s3', 0], ['s1', 1], ['s2', 2]]);
    expect(reorder(ordered, 1, 1, 'now')).toEqual([]);
    expect(reorder(ordered, 0, 5, 'now')).toEqual([]);
  });

  it('offers the next steak of each active elephant for the day', () => {
    const dropped: Elephant = { ...e, id: 'e2', status: 'dropped' };
    const loose = task({ id: 'loose', tag: 'steak' });
    const ofDropped = task({ id: 'x', elephantId: 'e2', tag: 'steak' });
    expect(steakCandidates([e, dropped], [...steaks, loose, ofDropped]).map((t) => t.id)).toEqual(['s2', 'loose']);
  });
});

describe('frogs and inbox', () => {
  it('lists uneaten frogs, oldest first, with their age', () => {
    const a = task({ id: 'a', tag: 'frog', createdAt: '2026-11-20T10:00:00.000Z' });
    const b = task({ id: 'b', tag: 'frog', createdAt: '2026-11-28T10:00:00.000Z' });
    const eaten = task({ id: 'c', tag: 'frog', doneAt: T0 });
    expect(frogs([b, eaten, a]).map((t) => t.id)).toEqual(['a', 'b']);
    expect(frogAgeDays(a, '2026-12-01')).toBe(11);
  });

  it('keeps undated, unfinished, non-frog, non-steak tasks in the inbox', () => {
    const tasks = [task({ id: 'in' }), task({ id: 'dated', date: '2026-12-01' }), task({ id: 'frog', tag: 'frog' }), task({ id: 'steak', elephantId: 'e' })];
    expect(inbox(tasks).map((t) => t.id)).toEqual(['in']);
  });
});

describe('highlights', () => {
  it('drops a highlight whose task was deleted', () => {
    const main = task({ id: 'm' });
    const frog = task({ id: 'f', deletedAt: T0 });
    const h = highlights({ id: 'd', date: 'd', mainTaskId: 'm', frogId: 'f', createdAt: T0, updatedAt: T0 }, [main, frog]);
    expect(h.main?.id).toBe('m');
    expect(h.frog).toBeUndefined();
  });
});

describe('memoir', () => {
  const entry = (id: string, date: string): MemoirEntry => ({ id, date, text: id, createdAt: T0, updatedAt: T0 });
  it('groups newest first by day and by year', () => {
    const list = [entry('a', '2025-06-01'), entry('b', '2026-12-01'), entry('c', '2026-12-01')];
    expect(groupMemoir(list, 'day', (d) => d).map((g) => g.key)).toEqual(['2026-12-01', '2025-06-01']);
    expect(groupMemoir(list, 'year', (d) => d).map((g) => [g.key, g.entries.length])).toEqual([['2026', 2], ['2025', 1]]);
  });
});

describe('small things', () => {
  it('adds minutes across midnight', () => {
    expect(addMinutes('23:30', 45)).toBe('00:15');
    expect(addMinutes('09:00', 90)).toBe('10:30');
  });
  it('keeps the tip for a whole day and changes it the next', () => {
    expect(tipIndexFor('2026-12-01', 10)).toBe(tipIndexFor('2026-12-01', 10));
    expect(tipIndexFor('2026-12-02', 10)).toBe((tipIndexFor('2026-12-01', 10) + 1) % 10);
  });
});

describe('Plan words in both languages', () => {
  it('writes durations with plural-correct hours', async () => {
    const { en } = await import('../i18n/en');
    const { ru } = await import('../i18n/ru');
    expect([30, 60, 90, 120].map(en.durationLabel)).toEqual(['30 min', '1 h', '1.5 h', '2 h']);
    expect([30, 60, 90, 120].map(ru.durationLabel)).toEqual(['30 мин', '1 ч', '1,5 ч', '2 ч']);
  });

  it('names the fresh start button by what it does', async () => {
    const { en } = await import('../i18n/en');
    const { ru } = await import('../i18n/ru');
    expect(en.freshGo(2, 14, false)).toBe('Take 2, send 14 to the inbox');
    expect(ru.freshGo(2, 14, false)).toBe('Взять 2, остальные 14 во входящие');
    expect(en.freshGo(0, 16, false)).toBe('Send all 16 to the inbox');
    expect(ru.freshGo(0, 16, false)).toBe('Отправить все 16 во входящие');
    expect(en.freshGo(2, 0, true)).toBe('Take for tomorrow');
    expect(ru.freshGo(2, 0, true)).toBe('Взять на завтра');
    expect(ru.freshSent({ inbox: 14, frogs: 1, steps: 0 })).toBe('14 задач теперь в разделе Списки > Входящие. 1 лягушка в разделе Списки > Лягушки.');
    expect(en.freshSent({ inbox: 14, frogs: 0, steps: 0 })).toBe('14 tasks are in Lists > Inbox.');
  });

  it('counts daily tasks in "Done today"', async () => {
    const { en } = await import('../i18n/en');
    const { ru } = await import('../i18n/ru');
    expect(en.doneToday(3, 2, [])).toBe('Done today: 3 tasks and 2 daily.');
    expect(ru.doneToday(3, 2, [])).toBe('Сделано сегодня: 3 задачи и 2 ежедневных.');
    expect(ru.doneToday(0, 1, [])).toBe('Сделано сегодня: 1 ежедневное.');
  });
});
