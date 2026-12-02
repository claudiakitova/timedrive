import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeBackup } from '../domain/backup';
import { emptyData, type Task } from '../domain/types';
import { PlannerDB } from './db';
import {
  create,
  dailySnapshot,
  importBackup,
  KEEP_SNAPSHOTS,
  readAll,
  remove,
  restoreSnapshot,
  setDone,
  takeSnapshot,
  toggleDaily,
} from './store';

let d: PlannerDB;
beforeEach(async () => {
  d = new PlannerDB(`test-${crypto.randomUUID()}`);
  await d.open();
});

describe('store', () => {
  it('soft-deletes and keeps the record', async () => {
    const t = await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    await remove('tasks', t.id, d);
    const back = await d.tasks.get(t.id);
    expect(back?.deletedAt).toBeTruthy();
    expect(back!.updatedAt >= t.updatedAt).toBe(true);
  });

  it('unticks a task by clearing doneAt', async () => {
    const t = await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    await setDone(t, true, d);
    expect((await d.tasks.get(t.id))?.doneAt).toBeTruthy();
    await setDone(t, false, d);
    expect((await d.tasks.get(t.id))?.doneAt).toBeUndefined();
  });

  it('ticks and unticks a daily item without losing the record', async () => {
    await toggleDaily('water', '2026-12-01', true, d);
    await toggleDaily('water', '2026-12-01', false, d);
    const c = await d.dailyChecks.get('water_2026-12-01');
    expect(c?.deletedAt).toBeTruthy();
    await toggleDaily('water', '2026-12-01', true, d);
    expect((await d.dailyChecks.get('water_2026-12-01'))?.deletedAt).toBeUndefined();
  });

  it('takes a snapshot before importing, and the import merges', async () => {
    await create<Task>('tasks', { title: 'here', kind: 'flexible' }, d);
    const incoming = emptyData();
    incoming.tasks.push({ id: 'there', title: 'there', kind: 'flexible', createdAt: 'a', updatedAt: 'a' });
    const result = await importBackup(makeBackup(incoming, 'now'), d);
    expect(result.added).toBe(1);
    expect((await readAll(d)).tasks.map((t) => t.title).sort()).toEqual(['here', 'there']);
    const snaps = await d.snapshots.toArray();
    expect(snaps).toHaveLength(1);
    expect(snaps[0].reason).toBe('before-import');
    expect(snaps[0].data.tasks.map((t) => t.title)).toEqual(['here']);
  });

  it('restores a snapshot and keeps a copy of what it replaced', async () => {
    await create<Task>('tasks', { title: 'first', kind: 'flexible' }, d);
    await takeSnapshot('daily', d);
    await create<Task>('tasks', { title: 'second', kind: 'flexible' }, d);
    const [snap] = await d.snapshots.toArray();
    await restoreSnapshot(snap.id!, d);
    expect((await readAll(d)).tasks.map((t) => t.title)).toEqual(['first']);
    const latest = await d.snapshots.orderBy('takenAt').last();
    expect(latest?.reason).toBe('before-restore');
    expect(latest?.data.tasks).toHaveLength(2);
  });

  it('takes at most one daily snapshot, and none of an empty planner', async () => {
    expect(await dailySnapshot(d)).toBe(false);
    await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    expect(await dailySnapshot(d)).toBe(true);
    expect(await dailySnapshot(d)).toBe(false);
  });

  it(`keeps only the last ${KEEP_SNAPSHOTS} snapshots`, async () => {
    await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    for (let i = 0; i < KEEP_SNAPSHOTS + 3; i++) await takeSnapshot('daily', d);
    expect(await d.snapshots.count()).toBe(KEEP_SNAPSHOTS);
  });
});

describe('database versions', () => {
  // When version 2 arrives: create a database with a copy of version 1's
  // stores, fill it, close it, reopen it as PlannerDB and check every
  // record survived. This test pins version 1 so that work can start from it.
  it('opens at version 1 with every table', async () => {
    expect(d.verno).toBe(1);
    expect(d.tables.map((t) => t.name).sort()).toEqual(
      ['dailyChecks', 'dailyItems', 'dayPlans', 'elephants', 'memoir', 'meta', 'rewards', 'snapshots', 'tasks'],
    );
  });
});
