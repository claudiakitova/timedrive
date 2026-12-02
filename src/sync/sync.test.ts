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
import { create, readAll, setMeta } from '../data/store';
import { makeBackup } from '../domain/backup';
import { emptyData, type Task } from '../domain/types';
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
    other.tasks.push({ id: 'x', title: 'from the laptop', kind: 'flexible', createdAt: 'a', updatedAt: 'a' });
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
});
