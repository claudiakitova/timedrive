import { describe, expect, it } from 'vitest';
import { recentlyDeleted } from './deleted';
import { emptyData } from './types';

const now = Date.parse('2026-12-21T12:00:00.000Z');
const daysAgo = (n: number) => new Date(now - n * 86_400_000).toISOString();
const base = (id: string, deletedAt?: string) => ({ id, createdAt: daysAgo(100), updatedAt: deletedAt ?? daysAgo(100), deletedAt });

describe('recently deleted', () => {
  it('lists deleted tasks, goals, daily tasks, memoir entries and small joys, newest first', () => {
    const data = emptyData();
    data.tasks.push({ ...base('t', daysAgo(3)), title: 'Call the bank', kind: 'flexible' }, { ...base('alive'), title: 'kept', kind: 'flexible' });
    data.elephants.push({ ...base('e', daysAgo(1)), title: 'Run a half marathon', status: 'active' });
    data.dailyItems.push({ ...base('d', daysAgo(10)), title: 'Walk', weekdays: [1], active: true, order: 0 });
    data.memoir.push({ ...base('m', daysAgo(0)), date: '2026-12-21', text: 'Snow' });
    data.rewards.push({ ...base('r', daysAgo(5)), text: 'Cocoa' });
    expect(recentlyDeleted(data, now).map((i) => [i.table, i.text])).toEqual([
      ['memoir', 'Snow'],
      ['elephants', 'Run a half marathon'],
      ['tasks', 'Call the bank'],
      ['rewards', 'Cocoa'],
      ['dailyItems', 'Walk'],
    ]);
  });

  it('leaves out unticked daily ticks and unset day plans, where deletedAt is not a delete', () => {
    const data = emptyData();
    data.dailyChecks.push({ ...base('walk_2026-12-20', daysAgo(1)), dailyItemId: 'walk', date: '2026-12-20' });
    data.dayPlans.push({ ...base('2026-12-20', daysAgo(1)), date: '2026-12-20' });
    expect(recentlyDeleted(data, now)).toEqual([]);
  });

  it('shows only the last 60 days, and removes nothing', () => {
    const data = emptyData();
    data.tasks.push({ ...base('new', daysAgo(59)), title: 'in', kind: 'flexible' }, { ...base('old', daysAgo(61)), title: 'out', kind: 'flexible' });
    expect(recentlyDeleted(data, now).map((i) => i.id)).toEqual(['new']);
    expect(data.tasks).toHaveLength(2);
  });

  it('goes through five years of tasks in one pass', () => {
    const data = emptyData();
    for (let i = 0; i < 15_000; i++) data.tasks.push({ ...base(`t${i}`, i % 100 === 0 ? daysAgo(i % 90) : undefined), title: `t${i}`, kind: 'flexible' });
    const start = performance.now();
    const list = recentlyDeleted(data, now);
    expect(performance.now() - start).toBeLessThan(200);
    expect(list.every((x, i) => i === 0 || list[i - 1].deletedAt >= x.deletedAt)).toBe(true);
  });
});
