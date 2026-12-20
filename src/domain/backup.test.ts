import { describe, expect, it } from 'vitest';
import { BackupError, badField, checkData, describeSkipped, isDay, makeBackup, merge, parseBackup, reconcile, SCHEMA_VERSION } from './backup';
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

const T = '2026-12-01T09:00:00.000Z';
const base = { createdAt: T, updatedAt: T };
const file = (data: object) => JSON.stringify({ app: 'timedrive', schemaVersion: 1, exportedAt: '', data });

describe('damaged records', () => {
  // Every case the checker found getting past the old check (Dec 13, 2026)
  // and then blanking a screen, plus the type rules behind them.
  it.each([
    ['a task with a numeric date', 'tasks', { ...base, id: 't', title: 'x', kind: 'flexible', date: 20261201 }, 'date'],
    ['a task made "yesterday"', 'tasks', { id: 'f', createdAt: 'yesterday', updatedAt: 'yesterday', title: 'frog', kind: 'flexible', tag: 'frog' }, 'createdAt'],
    ['a memoir entry with an empty date', 'memoir', { ...base, id: 'm', date: '', text: 'hi' }, 'date'],
    ['a task of kind banana', 'tasks', { ...base, id: 'k', title: 'z', kind: 'banana', date: '2026-12-13' }, 'kind'],
    ['a daily item with weekdays 5', 'dailyItems', { ...base, id: 'd', title: 'walk', weekdays: 5, active: true, order: 0 }, 'weekdays'],
    ['a task with deadline Friday', 'tasks', { ...base, id: 't', title: 'report', kind: 'flexible', date: '2026-12-13', deadline: 'Friday' }, 'deadline'],
    ['February 30', 'tasks', { ...base, id: 't', title: 'x', kind: 'flexible', date: '2026-02-30' }, 'date'],
    ['a time of 25:00', 'tasks', { ...base, id: 't', title: 'x', kind: 'rigid', time: '25:00' }, 'time'],
    ['a time without minutes', 'tasks', { ...base, id: 't', title: 'x', kind: 'rigid', time: '9' }, 'time'],
    ['a duration as text', 'tasks', { ...base, id: 't', title: 'x', kind: 'rigid', durationMin: '60' }, 'durationMin'],
    ['a task with only an id', 'tasks', { id: 'x' }, 'createdAt'],
    ['a title that is a number', 'tasks', { ...base, id: 't', title: 5, kind: 'flexible' }, 'title'],
    ['a numeric id', 'tasks', { ...base, id: 7, title: 'x', kind: 'flexible' }, 'id'],
    ['an empty id', 'tasks', { ...base, id: '', title: 'x', kind: 'flexible' }, 'id'],
    ['a tag of toad', 'tasks', { ...base, id: 't', title: 'x', kind: 'flexible', tag: 'toad' }, 'tag'],
    ['a done time that is true', 'tasks', { ...base, id: 't', title: 'x', kind: 'flexible', doneAt: true }, 'doneAt'],
    ['an elephant status of paused', 'elephants', { ...base, id: 'e', title: 'x', status: 'paused' }, 'status'],
    ['weekday 7', 'dailyItems', { ...base, id: 'd', title: 'x', weekdays: [1, 7], active: true, order: 0 }, 'weekdays'],
    ['weekday 1.5', 'dailyItems', { ...base, id: 'd', title: 'x', weekdays: [1.5], active: true, order: 0 }, 'weekdays'],
    ['active as text', 'dailyItems', { ...base, id: 'd', title: 'x', weekdays: [1], active: 'yes', order: 0 }, 'active'],
    ['a check with no item', 'dailyChecks', { ...base, id: 'c', date: '2026-12-01' }, 'dailyItemId'],
    ['a day plan with a numeric main task', 'dayPlans', { ...base, id: '2026-12-01', date: '2026-12-01', mainTaskId: 3 }, 'mainTaskId'],
    ['a reward claimed "soon"', 'rewards', { ...base, id: 'r', text: 'cake', claimedAt: 'soon' }, 'claimedAt'],
    ['a record that is a list', 'memoir', [1, 2], 'record'],
    ['a record that is null', 'memoir', null, 'record'],
    ['a deletedAt that is a number', 'memoir', { ...base, id: 'm', date: '2026-12-01', text: 'x', deletedAt: 1 }, 'deletedAt'],
    // The small ones from the same check, closed on Dec 20, 2026.
    ['a duration of a minute and a half', 'tasks', { ...base, id: 't', title: 'x', kind: 'rigid', time: '09:00', durationMin: 1.5 }, 'durationMin'],
    ['a duration below zero', 'tasks', { ...base, id: 't', title: 'x', kind: 'rigid', time: '09:00', durationMin: -10 }, 'durationMin'],
    ['a frog made in the year 1', 'tasks', { ...base, id: 'f', createdAt: '0001-01-01T00:00:00.000Z', title: 'frog', kind: 'flexible', tag: 'frog' }, 'createdAt'],
    ['a task changed in 1969', 'tasks', { ...base, id: 't', updatedAt: '1969-12-31T23:59:59.000Z', title: 'x', kind: 'flexible' }, 'updatedAt'],
    ['a day plan whose id is not its day', 'dayPlans', { ...base, id: 'plan-1', date: '2026-12-01', frogId: 'a' }, 'id'],
    ['a day plan filed under another day', 'dayPlans', { ...base, id: '2026-12-02', date: '2026-12-01' }, 'id'],
    ['a daily check whose id is not its item and day', 'dailyChecks', { ...base, id: 'c1', dailyItemId: 'd', date: '2026-12-01' }, 'id'],
    ['a daily check filed under another day', 'dailyChecks', { ...base, id: 'd_2026-12-02', dailyItemId: 'd', date: '2026-12-01' }, 'id'],
    ['a daily check filed under another item', 'dailyChecks', { ...base, id: 'e_2026-12-01', dailyItemId: 'd', date: '2026-12-01' }, 'id'],
  ] as const)('skips %s', (_name, table, row, field) => {
    expect(badField(table, row)).toBe(field);
    const good = { ...base, id: 'good', title: 'kept', kind: 'flexible' };
    const back = parseBackup(file({ [table]: [row], tasks: table === 'tasks' ? [good, row] : [good] }));
    expect(back.data.tasks.map((t) => t.id)).toEqual(['good']);
    expect(back.skipped).toHaveLength(1);
    expect(back.skipped[0].field).toBe(field);
  });

  it('keeps every record the app itself writes', () => {
    const rows = {
      tasks: [
        { ...base, id: 'a', title: '', kind: 'rigid', tag: 'frog', date: '2028-02-29', time: '23:59', durationMin: 0, deadline: '2026-12-31', order: 2, elephantId: 'e', doneAt: T, deletedAt: T, notes: '🐸' },
        { ...base, id: 'constructor', title: 'Я'.repeat(400), kind: 'flexible' },
      ],
      elephants: [{ ...base, id: 'e', title: 'x', status: 'dropped', why: 'y', targetDate: '2027-01-01' }],
      dailyItems: [{ ...base, id: 'd', title: 'x', weekdays: [], active: false, order: 0 }],
      dailyChecks: [
        { ...base, id: 'd_2026-12-01', dailyItemId: 'd', date: '2026-12-01' },
        { ...base, id: 'my_item_2026-12-01', dailyItemId: 'my_item', date: '2026-12-01' },
      ],
      dayPlans: [{ ...base, id: '2026-12-01', date: '2026-12-01', frogId: 'a' }],
      memoir: [{ ...base, id: 'm', date: '2026-12-01', text: '' }],
      rewards: [{ ...base, id: 'r', text: 'cake', afterTaskId: 'a', claimedAt: T }],
    };
    const back = parseBackup(file(rows));
    expect(back.skipped).toEqual([]);
    expect(back.data).toEqual(rows);
  });

  it('treats null in an optional field as missing', () => {
    const back = parseBackup(file({ tasks: [{ ...base, id: 't', title: 'x', kind: 'flexible', date: null, deadline: null }] }));
    expect(back.skipped).toEqual([]);
    expect(back.data.tasks[0]).toEqual({ ...base, id: 't', title: 'x', kind: 'flexible' });
  });

  it('gives back the same lists when nothing is wrong, so loading stays cheap', () => {
    const data = emptyData();
    data.tasks.push(task('a', T));
    expect(checkData(data).data.tasks).toBe(data.tasks);
  });

  it('names the damaged record in plain words', () => {
    const back = parseBackup(file({ memoir: [{ ...base, id: 'ok', date: '2026-12-01', text: 'x' }, { ...base, id: 'm9', date: '', text: 'x' }] }));
    expect(describeSkipped(back.skipped[0])).toBe('memoir record 2 (m9): date');
  });

  it('knows timestamps every Date can read', () => {
    const ok = [T, '2026-12-01T09:00', '2026-12-01T09:00:05+03:00', '2026-12-01T23:59:59.123456Z', '1970-01-01T00:00:00.000Z'];
    const bad = ['2026-12-01', '2026-12-01T24:00:00Z', '2026-02-30T09:00:00Z', '2026-12-01T09:00garbage', 'Tue Dec 01 2026', '2026-12-01 09:00', '0001-01-01T00:00:00.000Z', '1969-12-31T23:59:59.999Z'];
    for (const v of ok) expect([v, badField('memoir', { ...base, createdAt: v, id: 'm', date: '2026-12-01', text: '' })]).toEqual([v, undefined]);
    for (const v of ok) expect(Number.isNaN(Date.parse(v))).toBe(false);
    for (const v of bad) expect([v, badField('memoir', { ...base, createdAt: v, id: 'm', date: '2026-12-01', text: '' })]).toEqual([v, 'createdAt']);
  });

  it('takes a duration in whole minutes, from none up', () => {
    const rigid = (durationMin: unknown) => badField('tasks', { ...base, id: 't', title: 'x', kind: 'rigid', time: '09:00', durationMin });
    expect([0, 15, 90, 480, 1440].map(rigid)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect([1.5, -1, Infinity, NaN].map(rigid)).toEqual(['durationMin', 'durationMin', 'durationMin', 'durationMin']);
  });

  it('knows real days', () => {
    expect(['2024-02-29', '2000-02-29', '2026-12-31'].map(isDay)).toEqual([true, true, true]);
    expect(['1900-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-1-01', ' 2026-01-01'].map(isDay)).toEqual([false, false, false, false, false, false]);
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
