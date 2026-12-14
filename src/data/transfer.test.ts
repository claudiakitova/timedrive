import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { BackupError } from '../domain/backup';
import { db } from './db';
import { listSnapshots, readAll } from './store';
import { importFromFile } from './transfer';

const T = '2026-12-01T09:00:00.000Z';
const blob = (data: object) => new Blob([JSON.stringify({ app: 'timedrive', schemaVersion: 1, exportedAt: T, data })]);

beforeEach(async () => {
  await db.delete();
  await db.open();
});

it('imports a file without any screen, and says what was left out', async () => {
  const r = await importFromFile(blob({ tasks: [
    { id: 'a', createdAt: T, updatedAt: T, title: 'kept', kind: 'flexible' },
    { id: 'b', createdAt: T, updatedAt: T, title: 'x', kind: 'banana' },
  ] }));
  expect([r.added, r.updated, r.skipped.map((s) => [s.table, s.index, s.field])]).toEqual([1, 0, [['tasks', 1, 'kind']]]);
  expect((await readAll()).tasks.map((t) => t.title)).toEqual(['kept']);
  expect((await listSnapshots()).map((s) => s.reason)).toEqual(['before-import']);
});

it('refuses a file that is not a backup, and writes nothing', async () => {
  await expect(importFromFile(new Blob(['hello']))).rejects.toBeInstanceOf(BackupError);
  expect(await listSnapshots()).toEqual([]);
});
