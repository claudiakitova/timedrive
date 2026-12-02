import { describe, expect, it } from 'vitest';
import { BackupError, makeBackup, merge, parseBackup, reconcile, SCHEMA_VERSION } from './backup';
import { emptyData, type Task } from './types';

const task = (id: string, updatedAt: string, extra: Partial<Task> = {}): Task => ({
  id, title: id, kind: 'flexible', createdAt: '2026-01-01T00:00:00.000Z', updatedAt, ...extra,
});

describe('parseBackup', () => {
  it('reads back what makeBackup wrote', () => {
    const data = emptyData();
    data.tasks.push(task('a', '2026-01-01T00:00:00.000Z'));
    const text = JSON.stringify(makeBackup(data, '2026-12-01T00:00:00.000Z'));
    const back = parseBackup(text);
    expect(back.schemaVersion).toBe(SCHEMA_VERSION);
    expect(back.data.tasks).toEqual(data.tasks);
  });

  it('accepts a file with some tables missing', () => {
    const back = parseBackup(JSON.stringify({ app: 'timedrive', schemaVersion: 1, data: { memoir: [] } }));
    expect(back.data.tasks).toEqual([]);
  });

  it.each([
    ['not json', 'not-json'],
    [JSON.stringify({ hello: 1 }), 'not-ours'],
    [JSON.stringify({ app: 'timedrive', schemaVersion: SCHEMA_VERSION + 1, data: {} }), 'too-new'],
    [JSON.stringify({ app: 'timedrive', schemaVersion: 1, data: { tasks: [{ id: 'x' }] } }), 'bad-record'],
    [JSON.stringify({ app: 'timedrive', schemaVersion: 1, data: { tasks: 'oops' } }), 'bad-record'],
  ])('refuses %s', (text, code) => {
    expect(() => parseBackup(text)).toThrow(BackupError);
    try {
      parseBackup(text);
    } catch (e) {
      expect((e as BackupError).code).toBe(code);
    }
  });
});

describe('merge', () => {
  it('adds new records, keeps the newer copy, and carries deletions', () => {
    const local = emptyData();
    const incoming = emptyData();
    local.tasks.push(task('same-newer-here', '2026-03-01T00:00:00.000Z', { title: 'mine' }));
    incoming.tasks.push(task('same-newer-here', '2026-02-01T00:00:00.000Z', { title: 'theirs' }));
    local.tasks.push(task('deleted-there', '2026-01-01T00:00:00.000Z'));
    incoming.tasks.push(task('deleted-there', '2026-04-01T00:00:00.000Z', { deletedAt: '2026-04-01T00:00:00.000Z' }));
    incoming.tasks.push(task('only-there', '2026-01-01T00:00:00.000Z'));
    local.tasks.push(task('only-here', '2026-01-01T00:00:00.000Z'));

    const { data, added, updated } = merge(local, incoming);
    const byId = Object.fromEntries(data.tasks.map((t) => [t.id, t]));
    expect(Object.keys(byId).sort()).toEqual(['deleted-there', 'only-here', 'only-there', 'same-newer-here']);
    expect(byId['same-newer-here'].title).toBe('mine');
    expect(byId['deleted-there'].deletedAt).toBeTruthy();
    expect([added, updated]).toEqual([1, 1]);
  });

  it('reconcile says which side needs writing', () => {
    const local = emptyData();
    const remote = emptyData();
    local.tasks.push(task('a', '2026-01-01T00:00:00.000Z'));
    let r = reconcile(local, remote);
    expect([r.localChanged, r.remoteChanged]).toEqual([false, true]);

    remote.tasks.push(task('b', '2026-01-01T00:00:00.000Z'));
    r = reconcile(local, remote);
    expect([r.localChanged, r.remoteChanged, r.pulled]).toEqual([true, true, 1]);

    // Once both sides hold the merged data, there is nothing to do.
    r = reconcile(r.data, r.data);
    expect([r.localChanged, r.remoteChanged]).toEqual([false, false]);
  });

  it('is safe to run twice', () => {
    const local = emptyData();
    const incoming = emptyData();
    incoming.tasks.push(task('a', '2026-01-01T00:00:00.000Z'));
    const once = merge(local, incoming).data;
    const twice = merge(once, incoming);
    expect(twice.data).toEqual(once);
    expect([twice.added, twice.updated]).toEqual([0, 0]);
  });
});
