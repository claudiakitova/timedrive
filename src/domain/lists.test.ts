import { describe, expect, it } from 'vitest';
import { shiftDays } from './dates';
import { JOYS_RECENT_DAYS, LIST_PAGE, daysSummary, inboxView, joysView, page, taskIndex } from './lists';
import { alive, frogs, inbox } from './plan';
import type { AllData, Reward, Task } from './types';

const DAY = '2026-12-14';
const START = '2021-12-14';

// Five years of the method: 15,000 tasks in all, of them 291 frogs still
// waiting and 300 inbox tasks; 464 small joys, most enjoyed long ago, many
// earned by a task.
function fiveYears(): AllData {
  const tasks: Task[] = [];
  const at = (i: number, total: number) => `${shiftDays(START, Math.floor((i * 1825) / total))}T08:00:00.000Z`;
  const add = (fields: Partial<Task>, i: number, total: number) => {
    const ts = at(i, total);
    tasks.push({ id: `t${tasks.length}`, title: `Задача ${tasks.length} 🐸`, kind: 'flexible', createdAt: ts, updatedAt: ts, ...fields });
  };
  for (let i = 0; i < 291; i++) add({ tag: 'frog' }, i, 291);
  for (let i = 0; i < 300; i++) add({}, i, 300);
  const rest = 15000 - tasks.length;
  for (let i = 0; i < rest; i++) {
    const date = shiftDays(START, Math.floor((i * 1825) / rest));
    add({ date, doneAt: `${date}T18:00:00.000Z`, tag: i % 9 === 0 ? 'frog' : undefined }, i, rest);
  }
  const rewards: Reward[] = [];
  for (let i = 0; i < 464; i++) {
    const created = shiftDays(START, Math.floor((i * 1825) / 464));
    rewards.push({
      id: `r${i}`,
      text: `Радость ${i}`,
      // Earned by a task from anywhere in the five years.
      afterTaskId: i % 2 === 0 ? `t${(i * 31) % 15000}` : undefined,
      claimedAt: i < 440 ? `${shiftDays(created, 3)}T20:00:00.000Z` : undefined,
      createdAt: `${created}T08:00:00.000Z`,
      updatedAt: `${created}T08:00:00.000Z`,
    });
  }
  return { tasks, elephants: [], dailyItems: [], dailyChecks: [], dayPlans: [], memoir: [], rewards };
}

// What Lists.tsx computed on every render before round 1: the lists, then a
// scan of all tasks for every small joy.
function before(data: AllData) {
  const f = frogs(data.tasks);
  const i = inbox(data.tasks);
  const rewards = data.rewards
    .filter(alive)
    .sort((a, b) => Number(Boolean(a.claimedAt)) - Number(Boolean(b.claimedAt)) || a.createdAt.localeCompare(b.createdAt));
  const titles = rewards.map((r) => (r.afterTaskId ? data.tasks.find((x) => x.id === r.afterTaskId) : undefined)?.title);
  return { rows: f.length + i.length + rewards.length, titles };
}

// What it computes now: one walk to index the tasks, the lists, and only the
// first LIST_PAGE rows of each drawn; joys enjoyed long ago folded away.
function after(data: AllData) {
  const byId = taskIndex(data.tasks);
  const f = page(frogs(data.tasks), false);
  const i = page(inbox(data.tasks), false);
  const joys = joysView(data.rewards, byId, DAY);
  const j = page(joys.current, false);
  const titles = [...joys.current, ...joys.earlier].map((row) => [row.reward.id, row.afterTitle]);
  return { rows: f.shown.length + i.shown.length + j.shown.length, titles };
}

function msPerRun(fn: () => unknown, runs = 30) {
  for (let k = 0; k < 5; k++) fn();
  const t0 = performance.now();
  for (let k = 0; k < runs; k++) fn();
  return (performance.now() - t0) / runs;
}

describe('taskIndex', () => {
  it('finds every task by id', () => {
    const data = fiveYears();
    const byId = taskIndex(data.tasks);
    expect(byId.size).toBe(15000);
    expect(byId.get('t42')).toBe(data.tasks[42]);
  });
});

describe('Lists with five years of data', () => {
  const data = fiveYears();

  it('has the sizes of five years', () => {
    expect(frogs(data.tasks)).toHaveLength(291);
    expect(inbox(data.tasks)).toHaveLength(300);
    expect(data.rewards).toHaveLength(464);
  });

  it('draws at most a page of each list and computes faster than before', () => {
    // The same task titles as the old scan found.
    const sorted = data.rewards.filter(alive).sort((a, b) => Number(Boolean(a.claimedAt)) - Number(Boolean(b.claimedAt)) || a.createdAt.localeCompare(b.createdAt));
    const oldTitles = before(data).titles;
    const oldById = new Map(sorted.map((r, k) => [r.id, oldTitles[k]]));
    const newTitles = after(data).titles;
    expect(newTitles).toHaveLength(464);
    for (const [id, title] of newTitles) expect(title).toBe(oldById.get(id as string));

    const b = msPerRun(() => before(data));
    const a = msPerRun(() => after(data));
    const rowsBefore = before(data).rows;
    const rowsAfter = after(data).rows;
    console.log(`Lists, five years: compute before ${b.toFixed(2)} ms, after ${a.toFixed(2)} ms; rows drawn before ${rowsBefore}, after ${rowsAfter}`);
    expect(rowsAfter).toBeLessThanOrEqual(3 * LIST_PAGE);
    expect(a).toBeLessThan(b);
  });
});

function joy(id: string, fields: Partial<Reward>): Reward {
  return { id, text: id, createdAt: '2026-01-01T08:00:00.000Z', updatedAt: '2026-01-01T08:00:00.000Z', ...fields };
}

describe('joysView', () => {
  const byId = taskIndex([{ id: 'x', title: 'Call the bank', kind: 'flexible', createdAt: '2026-01-01T08:00:00.000Z', updatedAt: '2026-01-01T08:00:00.000Z' }]);

  it('puts joys still waiting first, oldest first, then recently enjoyed ones, newest first', () => {
    const v = joysView(
      [
        joy('old-claim', { claimedAt: '2026-12-01T20:00:00.000Z' }),
        joy('new-open', { createdAt: '2026-06-01T08:00:00.000Z' }),
        joy('old-open', { createdAt: '2026-02-01T08:00:00.000Z' }),
        joy('new-claim', { claimedAt: '2026-12-10T20:00:00.000Z' }),
      ],
      byId,
      DAY,
    );
    expect(v.current.map((r) => r.reward.id)).toEqual(['old-open', 'new-open', 'new-claim', 'old-claim']);
    expect(v.earlier).toEqual([]);
  });

  it(`folds joys enjoyed more than ${JOYS_RECENT_DAYS} days ago into earlier, newest first`, () => {
    const v = joysView(
      [
        joy('a', { claimedAt: '2025-03-01T12:00:00.000Z' }),
        joy('b', { claimedAt: '2026-11-14T12:00:00.000Z' }), // exactly 30 days: still shown
        joy('c', { claimedAt: '2026-11-13T12:00:00.000Z' }), // 31 days: earlier
      ],
      byId,
      DAY,
    );
    expect(v.current.map((r) => r.reward.id)).toEqual(['b']);
    expect(v.earlier.map((r) => r.reward.id)).toEqual(['c', 'a']);
  });

  it('leaves out deleted joys and names the task that earns one', () => {
    const v = joysView([joy('gone', { deletedAt: '2026-12-01T00:00:00.000Z' }), joy('earned', { afterTaskId: 'x' }), joy('lost', { afterTaskId: 'nope' })], byId, DAY);
    expect(v.current.map((r) => [r.reward.id, r.afterTitle])).toEqual([
      ['earned', 'Call the bank'],
      ['lost', undefined],
    ]);
  });
});

describe('page', () => {
  const rows = Array.from({ length: 31 }, (_, k) => k);

  it('shows the first 30 and counts the rest', () => {
    const p = page(rows, false);
    expect(p.shown).toHaveLength(LIST_PAGE);
    expect(p.shown[0]).toBe(0);
    expect(p.hidden).toBe(1);
  });

  it('shows everything when asked, or when the list is short', () => {
    expect(page(rows, true)).toEqual({ shown: rows, hidden: 0 });
    expect(page(rows.slice(0, 30), false).hidden).toBe(0);
  });
});

describe('daysSummary', () => {
  it('names the usual sets in words', () => {
    expect(daysSummary([0, 1, 2, 3, 4, 5, 6])).toEqual({ kind: 'every' });
    expect(daysSummary([5, 4, 3, 2, 1])).toEqual({ kind: 'weekdays' });
    expect(daysSummary([0, 6])).toEqual({ kind: 'weekends' });
    expect(daysSummary([])).toEqual({ kind: 'none' });
  });

  it('lists other days Monday first, once each', () => {
    expect(daysSummary([4, 1])).toEqual({ kind: 'days', days: [1, 4] });
    expect(daysSummary([0, 1, 1])).toEqual({ kind: 'days', days: [1, 0] });
    expect(daysSummary([1, 2, 3, 4, 5, 6])).toEqual({ kind: 'days', days: [1, 2, 3, 4, 5, 6] });
  });
});

describe('inboxView', () => {
  const at = (local: string) => new Date(local).toISOString();
  const t = (id: string, fields: Partial<Task>): Task => ({ id, title: id, kind: 'flexible', createdAt: at('2026-12-01T10:00:00'), updatedAt: at('2026-12-01T10:00:00'), ...fields });

  it('puts the newest arrivals first and says since when each waits', () => {
    const tasks = [
      t('old', {}),
      t('moved-back', { createdAt: at('2026-11-20T10:00:00'), updatedAt: at('2026-12-14T08:00:00') }),
      t('new', { createdAt: at('2026-12-10T10:00:00'), updatedAt: at('2026-12-10T10:00:00') }),
      t('dated', { date: '2026-12-14' }),
      t('frog', { tag: 'frog' }),
      t('gone', { deletedAt: at('2026-12-02T10:00:00') }),
    ];
    expect(inboxView(tasks).map((r) => [r.task.id, r.since])).toEqual([
      ['moved-back', '2026-12-14'],
      ['new', '2026-12-10'],
      ['old', '2026-12-01'],
    ]);
  });
});
