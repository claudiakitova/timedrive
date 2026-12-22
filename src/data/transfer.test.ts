import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { BackupError } from '../domain/backup';
import { db } from './db';
import { listSnapshots, readAll, readRaw } from './store';
import { exportToFile, importFromFile, type Saver } from './transfer';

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

it('remembers which file a copy before an import was taken for', async () => {
  await importFromFile(new File([await blob({}).text()], 'from-laptop.json'));
  expect((await listSnapshots()).map((s) => s.file)).toEqual(['from-laptop.json']);
});

it('refuses a file that is not a backup, and writes nothing', async () => {
  await expect(importFromFile(new Blob(['hello']))).rejects.toBeInstanceOf(BackupError);
  expect(await listSnapshots()).toEqual([]);
});

describe('export', () => {
  const file = (over: Partial<Saver>) => {
    const downloads: string[] = [];
    const saver: Saver = { download: (_b, name) => downloads.push(name), ...over };
    return { saver, downloads };
  };
  const lastExport = async () => (await db.meta.get('lastExportAt'))?.value;

  it('shares the file where there is a share sheet, and never downloads too', async () => {
    const { saver, downloads } = file({ canShare: () => true, share: async () => {} });
    expect((await exportToFile(saver)).how).toBe('shared');
    expect(downloads).toEqual([]);
    expect(await lastExport()).toBeTruthy();
  });

  it('says nothing was saved when the person closes the share sheet', async () => {
    const { saver, downloads } = file({ canShare: () => true, share: async () => { throw Object.assign(new Error('closed'), { name: 'AbortError' }); } });
    expect((await exportToFile(saver)).how).toBe('cancelled');
    expect(downloads).toEqual([]);
    expect(await lastExport()).toBeUndefined();
  });

  it('reports a failed share as a failure instead of a download that may go nowhere', async () => {
    const { saver, downloads } = file({ canShare: () => true, share: async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); } });
    await expect(exportToFile(saver)).rejects.toThrow('no');
    expect(downloads).toEqual([]);
    expect(await lastExport()).toBeUndefined();
  });

  it('downloads only where files cannot be shared, and names the file', async () => {
    const { saver, downloads } = file({ canShare: () => false, share: async () => {} });
    const r = await exportToFile(saver);
    expect(r).toEqual({ how: 'downloaded', name: expect.stringMatching(/^timedrive-\d{4}-\d{2}-\d{2}\.html$/) });
    expect(downloads).toEqual([r.name]);
    expect(await lastExport()).toBeTruthy();
    expect((await exportToFile(file({}).saver)).how).toBe('downloaded');
  });
});

describe('the page round trip', () => {
  it('exports a page in the chosen language that imports back as the same data on another device', async () => {
    await importFromFile(blob({
      tasks: [{ id: 'a', createdAt: T, updatedAt: T, title: 'Купить </script> & 🐸', kind: 'flexible', date: '2026-12-01' }],
      memoir: [{ id: 'm', createdAt: T, updatedAt: T, date: '2026-12-01', text: 'Хороший день' }],
    }));
    const before = await readRaw();
    let saved: Blob | undefined;
    const r = await exportToFile({ download: (b) => { saved = b; } }, 'ru');
    expect(r.name).toMatch(/\.html$/);
    expect(saved!.type).toBe('text/html');
    const page = await saved!.text();
    expect(page).toContain('Мои дни, цели и списки');
    expect(page).toContain('Купить &lt;/script&gt; &amp; 🐸');

    await db.delete();
    await db.open();
    const back = await importFromFile(new File([page], r.name, { type: 'text/html' }));
    expect(back.added).toBe(2);
    expect(await readRaw()).toEqual(before);
  });
});
