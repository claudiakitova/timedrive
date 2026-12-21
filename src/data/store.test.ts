import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBackup, parseBackup, reconcile } from '../domain/backup';
import { dailyFor, tasksForDays } from '../domain/plan';
import { emptyData, type DailyItem, type Task } from '../domain/types';
import { PlannerDB } from './db';
import {
  canRestore,
  create,
  dailySnapshot,
  importBackup,
  KEEP_SNAPSHOTS,
  listSnapshots,
  readAll,
  readRaw,
  putBack,
  remove,
  restoreSnapshot,
  setDone,
  syncSnapshot,
  takeSnapshot,
  toggleDaily,
  update,
} from './store';

const T = '2026-12-01T09:00:00.000Z';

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
    incoming.tasks.push({ id: 'there', title: 'there', kind: 'flexible', createdAt: T, updatedAt: T });
    const result = await importBackup(makeBackup(incoming, 'now'), d);
    expect(result.added).toBe(1);
    expect((await readAll(d)).tasks.map((t) => t.title).sort()).toEqual(['here', 'there']);
    const snaps = await d.snapshots.toArray();
    expect(snaps).toHaveLength(1);
    expect(snaps[0].reason).toBe('before-import');
    expect(snaps[0].data.tasks.map((t) => t.title)).toEqual(['here']);
  });

  it('imports the good records of a file with damaged ones, and writes nothing damaged', async () => {
    const here = await create<Task>('tasks', { title: 'here', kind: 'flexible' }, d);
    const parsed = parseBackup(JSON.stringify({ app: 'timedrive', schemaVersion: 1, data: {
      tasks: [
        { id: 'ok', createdAt: T, updatedAt: T, title: 'ok', kind: 'flexible' },
        { id: 'bad', createdAt: T, updatedAt: T, title: 'x', kind: 'flexible', date: 20261201 },
        { ...here, updatedAt: '2099-01-01T00:00:00.000Z', title: 'damaged newer copy', kind: 'banana' },
      ],
      dailyItems: [{ id: 'd', createdAt: T, updatedAt: T, title: 'walk', weekdays: 5, active: true, order: 0 }],
    } }));
    expect(parsed.skipped).toHaveLength(3);
    const r = await importBackup(parsed, d);
    expect([r.added, r.updated]).toEqual([1, 0]);
    const raw = await readRaw(d);
    expect(raw.tasks.map((t) => t.title).sort()).toEqual(['here', 'ok']);
    expect(raw.dailyItems).toEqual([]);
  });

  it('restores a snapshot and keeps a copy of what it replaced', async () => {
    await create<Task>('tasks', { title: 'first', kind: 'flexible' }, d);
    await takeSnapshot('daily', d);
    await create<Task>('tasks', { title: 'second', kind: 'flexible' }, d);
    const [snap] = await d.snapshots.toArray();
    await restoreSnapshot(snap.id!, d);
    expect((await readAll(d)).tasks.filter((t) => !t.deletedAt).map((t) => t.title)).toEqual(['first']);
    const latest = await d.snapshots.orderBy('takenAt').last();
    expect(latest?.reason).toBe('before-restore');
    expect(latest?.data.tasks).toHaveLength(2);
  });

  describe('with Google Drive on', () => {
    afterEach(() => vi.useRealTimers());
    const at = (iso: string) => vi.setSystemTime(new Date(iso));

    it('a restore wins over the newer records still on Drive', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at('2026-12-01T09:00:00.000Z');
      const first = await create<Task>('tasks', { title: 'first', kind: 'flexible' }, d);
      const gone = await create<Task>('tasks', { title: 'deleted in the copy', kind: 'flexible' }, d);
      await remove('tasks', gone.id, d);
      await takeSnapshot('daily', d);
      at('2026-12-02T09:00:00.000Z');
      await update<Task>('tasks', first.id, { title: 'changed later' }, d);
      await putBack('tasks', gone.id, d);
      await create<Task>('tasks', { title: 'made later', kind: 'flexible' }, d);
      // Drive got everything before the restore.
      const drive = await readAll(d);

      at('2026-12-03T09:00:00.000Z');
      const [snap] = await d.snapshots.toArray();
      await restoreSnapshot(snap.id!, d);

      const r = reconcile(await readAll(d), drive);
      expect(r.localChanged).toBe(false);
      expect(r.remoteChanged).toBe(true);
      const live = r.data.tasks.filter((t) => !t.deletedAt).map((t) => t.title);
      expect(live).toEqual(['first']);
      // Nothing was removed outright: the later task is there, deleted.
      expect(r.data.tasks).toHaveLength(3);
      // Drive, once written, agrees on the next round.
      expect(reconcile(drive, r.data).localChanged).toBe(true);
      expect(reconcile(r.data, r.data).remoteChanged).toBe(false);
    });
  });

  it('takes at most one daily snapshot, and none of an empty planner', async () => {
    expect(await dailySnapshot(d)).toBe(false);
    await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    expect(await dailySnapshot(d)).toBe(true);
    expect(await dailySnapshot(d)).toBe(false);
  });

  it('never offers to restore a copy of nothing', () => {
    expect([canRestore({ records: 0 }), canRestore({ records: 1 })]).toEqual([false, true]);
  });

  it('is not fooled by a copy stamped in the future, and is not stopped by one', async () => {
    await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    // Taken while the clock was a year ahead.
    await d.snapshots.add({ takenAt: new Date(Date.now() + 365 * 86_400_000).toISOString(), reason: 'daily', records: 1, data: emptyData() });
    expect(await dailySnapshot(d)).toBe(true);
    expect(await dailySnapshot(d)).toBe(false);
    expect(await dailySnapshot(d)).toBe(false);
    expect(await d.snapshots.count()).toBe(2);
  });

  it('names the file a copy before an import was taken for, and forgets it with the copy', async () => {
    await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    await importBackup(makeBackup(emptyData(), T), d, 'timedrive-2026-12-01.json');
    const [s] = await listSnapshots(d);
    expect([s.reason, s.file]).toEqual(['before-import', 'timedrive-2026-12-01.json']);
    for (let i = 0; i < KEEP_SNAPSHOTS; i++) await takeSnapshot('daily', d);
    expect((await listSnapshots(d)).some((x) => x.file)).toBe(false);
    expect(await d.meta.where('key').startsWith('snapshotFile:').count()).toBe(0);
  });

  it(`keeps only the last ${KEEP_SNAPSHOTS} snapshots`, async () => {
    await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    for (let i = 0; i < KEEP_SNAPSHOTS + 3; i++) await takeSnapshot('daily', d);
    expect(await d.snapshots.count()).toBe(KEEP_SNAPSHOTS);
  });
});

describe('damaged records already in the database', () => {
  it('keeps them out of what the screens get, and never deletes them', async () => {
    const good = await create<Task>('tasks', { title: 'good', kind: 'flexible', date: '2026-12-13' }, d);
    // Written straight to the database, the way an import before Dec 2026 could.
    await d.tasks.put({ id: 'bad', createdAt: T, updatedAt: T, title: 'x', kind: 'flexible', date: 20261201 } as unknown as Task);
    await d.dailyItems.put({ id: 'walk', createdAt: T, updatedAt: T, title: 'walk', weekdays: 5, active: true, order: 0 } as unknown as DailyItem);
    await d.memoir.put({ id: 'm', createdAt: T, updatedAt: T, date: '', text: 'hi' });

    const shown = await readAll(d);
    expect(shown.tasks).toEqual([good]);
    expect([shown.dailyItems, shown.memoir]).toEqual([[], []]);
    // The Plan screen's own rules run on it without throwing.
    expect(() => tasksForDays(shown.tasks, ['2026-12-13'])).not.toThrow();
    expect(() => dailyFor(shown.dailyItems, shown.dailyChecks, '2026-12-13')).not.toThrow();

    // Still there, for export and for a later fix.
    const raw = await readRaw(d);
    expect(raw.tasks).toHaveLength(2);
    expect([raw.dailyItems.length, raw.memoir.length]).toEqual([1, 1]);

    // Ticking, importing and taking copies leave them in place.
    await setDone(good, true, d);
    await importBackup(makeBackup(emptyData(), T), d);
    expect((await readRaw(d)).tasks).toHaveLength(2);
    const [snap] = await d.snapshots.toArray();
    expect(snap.data.tasks).toHaveLength(2);
  });
});

describe('database versions', () => {
  it('opens at version 2 with every table', async () => {
    expect(d.verno).toBe(2);
    expect(d.tables.map((t) => t.name).sort()).toEqual(
      ['dailyChecks', 'dailyItems', 'dayPlans', 'elephants', 'memoir', 'meta', 'rewards', 'snapshots', 'tasks'],
    );
  });

  it('upgrades a version 1 database and keeps every record and copy', async () => {
    // Version 1's stores, exactly as shipped.
    const name = `v1-${crypto.randomUUID()}`;
    const old = new Dexie(name);
    old.version(1).stores({
      tasks: 'id, date, elephantId, tag, updatedAt',
      elephants: 'id, status, updatedAt',
      dailyItems: 'id, updatedAt',
      dailyChecks: 'id, date, dailyItemId, updatedAt',
      dayPlans: 'id, updatedAt',
      memoir: 'id, date, updatedAt',
      rewards: 'id, afterTaskId, updatedAt',
      snapshots: '++id, takenAt',
      meta: 'key',
    });
    const task: Task = { id: 't', title: 'kept', kind: 'flexible', createdAt: T, updatedAt: T };
    const copy = emptyData();
    copy.tasks.push({ ...task, title: 'in the copy' });
    await old.table('tasks').put(task);
    await old.table('snapshots').add({ takenAt: '2026-12-01T08:00:00.000Z', reason: 'daily', records: 1, data: copy });
    await old.table('snapshots').add({ takenAt: '2026-12-02T08:00:00.000Z', reason: 'before-import', records: 1, data: copy });
    await old.table('meta').put({ key: 'lastExportAt', value: T });
    old.close();

    const now = new PlannerDB(name);
    await now.open();
    expect(now.verno).toBe(2);
    expect((await readAll(now)).tasks).toEqual([task]);
    const list = await listSnapshots(now);
    expect(list.map((s) => [s.takenAt, s.reason, s.records])).toEqual([
      ['2026-12-02T08:00:00.000Z', 'before-import', 1],
      ['2026-12-01T08:00:00.000Z', 'daily', 1],
    ]);
    expect((await now.meta.get('lastExportAt'))?.value).toBe(T);
    // A copy listed from the index restores whole.
    await restoreSnapshot(list[1].id, now);
    expect((await readAll(now)).tasks.map((t) => t.title)).toEqual(['in the copy']);
    now.close();
  });
});

describe('the list of copies', () => {
  it('lists every copy newest first, with date, reason and size', async () => {
    await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    await takeSnapshot('daily', d);
    await create<Task>('tasks', { title: 'y', kind: 'flexible' }, d);
    await takeSnapshot('before-import', d);
    const list = await listSnapshots(d);
    expect(list.map((s) => [s.reason, s.records])).toEqual([['before-import', 2], ['daily', 1]]);
    const whole = await d.snapshots.orderBy('takenAt').reverse().toArray();
    expect(list).toEqual(whole.map(({ id, takenAt, reason, records }) => ({ id, takenAt, reason, records })));
  });

  it('takes at most one copy an hour before syncing', async () => {
    await create<Task>('tasks', { title: 'x', kind: 'flexible' }, d);
    await syncSnapshot(d);
    await syncSnapshot(d);
    expect((await listSnapshots(d)).map((s) => s.reason)).toEqual(['before-sync']);
  });
});
