import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// A pretend Google Drive holding at most one file.
const drive = vi.hoisted(() => ({ files: new Map<string, string>(), writes: 0 }));
vi.mock('./google', () => ({
  findDataFile: async () => [...drive.files.keys()][0],
  readDataFile: async (_t: string, id: string) => {
    const f = drive.files.get(id);
    if (f === undefined) throw new Error('Google Drive answered 404: gone');
    return f;
  },
  writeDataFile: async (_t: string, id: string | undefined, json: string) => {
    drive.writes++;
    const fid = id ?? 'file1';
    drive.files.set(fid, json);
    return fid;
  },
}));

import { db } from '../data/db';
import { create, readAll, readRaw, setMeta } from '../data/store';
import { makeBackup } from '../domain/backup';
import { emptyData, type Task } from '../domain/types';

const T = '2026-12-01T09:00:00.000Z';
import { syncWithDrive } from './sync';

beforeEach(async () => {
  drive.files.clear();
  drive.writes = 0;
  await db.delete();
  await db.open();
});

describe('syncWithDrive', () => {
  it('creates the Drive file on the first sync', async () => {
    await create<Task>('tasks', { title: 'here', kind: 'flexible' });
    const r = await syncWithDrive('token');
    expect(r.pushed).toBe(true);
    const file = JSON.parse(drive.files.get('file1')!);
    expect(file.data.tasks.map((t: Task) => t.title)).toEqual(['here']);
  });

  it('brings in what the other device saved, and sends what is only here', async () => {
    const other = emptyData();
    other.tasks.push({ id: 'x', title: 'from the laptop', kind: 'flexible', createdAt: T, updatedAt: T });
    drive.files.set('file1', JSON.stringify(makeBackup(other, 'now')));
    await create<Task>('tasks', { title: 'from the phone', kind: 'flexible' });

    const r = await syncWithDrive('token');
    expect(r.pulled).toBe(1);
    expect((await readAll()).tasks.map((t) => t.title).sort()).toEqual(['from the laptop', 'from the phone']);
    const file = JSON.parse(drive.files.get('file1')!);
    expect(file.data.tasks).toHaveLength(2);
    // A copy of this device's data was kept before the sync changed it.
    expect((await db.snapshots.toArray()).map((s) => s.reason)).toEqual(['before-sync']);
  });

  it('writes nothing when both sides already match', async () => {
    await create<Task>('tasks', { title: 'x', kind: 'flexible' });
    await syncWithDrive('token');
    const before = drive.writes;
    const r = await syncWithDrive('token');
    expect([r.pulled, r.pushed, drive.writes]).toEqual([0, false, before]);
  });

  it('starts a new file if the old one was deleted from Drive', async () => {
    await create<Task>('tasks', { title: 'x', kind: 'flexible' });
    await setMeta('driveFileId', 'deleted-file');
    await syncWithDrive('token');
    expect(drive.files.has('file1')).toBe(true);
  });

  it('keeps damaged records in the Drive file out of this device, and never loses them from Drive', async () => {
    const mine = await create<Task>('tasks', { title: 'mine', kind: 'flexible' });
    const damaged = [
      { id: 'b1', createdAt: T, updatedAt: T, title: 'x', kind: 'flexible', date: 20261201 },
      { id: 'b2', createdAt: 'yesterday', updatedAt: 'yesterday', title: 'frog', kind: 'flexible', tag: 'frog' },
      // A damaged copy of a record this device holds in good shape.
      { ...mine, updatedAt: '2099-01-01T00:00:00.000Z', kind: 'banana' },
    ];
    const good = { id: 'g', createdAt: T, updatedAt: T, title: 'from the laptop', kind: 'flexible' };
    drive.files.set('file1', JSON.stringify({ app: 'timedrive', schemaVersion: 1, exportedAt: T, data: { tasks: [good, ...damaged], memoir: [{ id: 'm', createdAt: T, updatedAt: T, date: '', text: 'hi' }] } }));

    const r = await syncWithDrive('token');
    expect(r.skipped).toBe(4);
    expect(r.pulled).toBe(1);
    // This device: its own good record unchanged, the good one from Drive, nothing damaged.
    const here = await readRaw();
    expect(here.tasks.map((t) => t.title).sort()).toEqual(['from the laptop', 'mine']);
    expect(here.tasks.find((t) => t.id === mine.id)).toEqual(mine);
    expect(here.memoir).toEqual([]);
    // Drive: the good records, and the damaged ones carried along untouched,
    // except the copy that this device's good record now replaces.
    const file = JSON.parse(drive.files.get('file1')!);
    expect(file.data.tasks.map((t: Task) => t.id).sort()).toEqual(['b1', 'b2', 'g', mine.id].sort());
    expect(file.data.tasks.find((t: Task) => t.id === mine.id).kind).toBe('flexible');
    expect(file.data.memoir).toHaveLength(1);
  });

  it('never writes damaged records from this device to Drive', async () => {
    await create<Task>('tasks', { title: 'good', kind: 'flexible' });
    await db.tasks.put({ id: 'bad', createdAt: T, updatedAt: T, title: 'x', kind: 'banana' } as unknown as Task);
    await syncWithDrive('token');
    const file = JSON.parse(drive.files.get('file1')!);
    expect(file.data.tasks.map((t: Task) => t.title)).toEqual(['good']);
    // It stays in this device's database, just out of sight.
    expect(await db.tasks.get('bad')).toBeTruthy();
    expect((await readAll()).tasks.map((t) => t.title)).toEqual(['good']);
  });

  it('refuses a Drive file from a newer version and writes nothing to either side', async () => {
    await create<Task>('tasks', { title: 'here', kind: 'flexible' });
    const newer = JSON.stringify({ app: 'timedrive', schemaVersion: 99, data: { tasks: [] } });
    drive.files.set('file1', newer);
    await expect(syncWithDrive('token')).rejects.toThrow(/newer version/);
    expect(drive.files.get('file1')).toBe(newer);
    expect((await readAll()).tasks).toHaveLength(1);
  });
});
