import { describe, expect, it } from 'vitest';
import { shiftDays } from './dates';
import { taskIndex } from './lists';
import { alive, frogs, inbox } from './plan';
import type { AllData, Reward, Task } from './types';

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

function after(data: AllData) {
  const byId = taskIndex(data.tasks);
  const f = frogs(data.tasks);
  const i = inbox(data.tasks);
  const rewards = data.rewards
    .filter(alive)
    .sort((a, b) => Number(Boolean(a.claimedAt)) - Number(Boolean(b.claimedAt)) || a.createdAt.localeCompare(b.createdAt));
  const titles = rewards.map((r) => (r.afterTaskId ? byId.get(r.afterTaskId) : undefined)?.title);
  return { rows: f.length + i.length + rewards.length, titles };
}

function msPerRun(fn: () => unknown, runs = 20) {
  fn();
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

  it('gives the same titles as before, faster', () => {
    expect(after(data).titles).toEqual(before(data).titles);
    const b = msPerRun(() => before(data));
    const a = msPerRun(() => after(data));
    console.log(`Lists compute, five years: before ${b.toFixed(2)} ms, after ${a.toFixed(2)} ms; rows drawn ${before(data).rows}`);
    expect(a).toBeLessThan(b);
  });
});
