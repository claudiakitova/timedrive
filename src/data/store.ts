// Every change the app makes goes through here, so updatedAt is always set
// and nothing is ever removed outright (see types.ts for why).

import { dailyCheckId, moveToDay, reorder as reorderSteaks } from '../domain/plan';
import { checkData, merge, countRecords, type BackupFile } from '../domain/backup';
import { TABLES, emptyData, type AllData, type DayPlan, type ISODate, type Task, type TableName } from '../domain/types';
import { db, type PlannerDB, type Snapshot, type SnapshotInfo } from './db';

const now = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();

type Row = { id: string; createdAt: string; updatedAt: string; deletedAt?: string };

function table(d: PlannerDB, name: TableName) {
  return d[name] as unknown as import('dexie').Table<Row, string>;
}

export async function create<T extends Row>(name: TableName, fields: Omit<T, keyof Row> & Partial<Row>, d = db): Promise<T> {
  const t = now();
  const row = { id: newId(), createdAt: t, updatedAt: t, ...fields } as T;
  await table(d, name).put(row);
  return row;
}

export async function update<T extends Row>(name: TableName, id: string, changes: Partial<T>, d = db) {
  await table(d, name).update(id, { ...changes, updatedAt: now() } as Partial<Row>);
}

export async function remove(name: TableName, id: string, d = db) {
  await update(name, id, { deletedAt: now() }, d);
}

// Undo of a delete: the record comes back with a newer updatedAt, so it also
// wins over the deleted copy on Google Drive and other devices.
export async function putBack(name: TableName, id: string, d = db) {
  await update(name, id, { deletedAt: undefined }, d);
}

export async function setDone(task: Task, done: boolean, d = db) {
  await update<Task>('tasks', task.id, { doneAt: done ? now() : undefined }, d);
}

export async function toggleDaily(itemId: string, day: ISODate, done: boolean, d = db) {
  const id = dailyCheckId(itemId, day);
  const existing = await d.dailyChecks.get(id);
  const t = now();
  if (existing) {
    await d.dailyChecks.update(id, { deletedAt: done ? undefined : t, updatedAt: t });
  } else if (done) {
    await d.dailyChecks.put({ id, dailyItemId: itemId, date: day, createdAt: t, updatedAt: t });
  }
}

export async function setHighlight(day: ISODate, slot: 'mainTaskId' | 'frogId' | 'mainSteakId', taskId: string | undefined, d = db) {
  const existing = await d.dayPlans.get(day);
  const t = now();
  const plan: DayPlan = existing ?? { id: day, date: day, createdAt: t, updatedAt: t };
  await d.dayPlans.put({ ...plan, [slot]: taskId, updatedAt: t, deletedAt: undefined });
}

export async function moveTasks(tasks: Task[], day: ISODate, d = db) {
  await d.tasks.bulkPut(moveToDay(tasks, day, now()));
}

export async function reorder(steaks: Task[], from: number, to: number, d = db) {
  const changed = reorderSteaks(steaks, from, to, now());
  if (changed.length) await d.tasks.bulkPut(changed);
}

// Everything the database holds, damaged records too. For copies (export,
// snapshots), never for screens.
export async function readRaw(d = db): Promise<AllData> {
  const data = emptyData();
  await d.transaction('r', TABLES.map((t) => d[t]), async () => {
    for (const t of TABLES) (data[t] as Row[]) = await table(d, t).toArray();
  });
  return data;
}

// What the screens get: every good record. A damaged record (one that got in
// before records were checked, Dec 2026) stays in the database untouched but
// is kept out of sight, so one bad line can't blank a screen.
export async function readAll(d = db): Promise<AllData> {
  return checkData(await readRaw(d)).data;
}

// Writes merged records over the ones with the same id and leaves the rest,
// so a damaged record that was kept out of the merge is not wiped either.
export async function putAll(data: AllData, d: PlannerDB = db) {
  await d.transaction('rw', TABLES.map((t) => d[t]), async () => {
    for (const t of TABLES) await table(d, t).bulkPut(data[t] as Row[]);
  });
}

// ---- Snapshots (automatic backups inside the browser) ----

export const KEEP_SNAPSHOTS = 14;

const FILE_KEY = 'snapshotFile:';

// file: for a copy taken before an import, the name of the file imported.
export async function takeSnapshot(reason: Snapshot['reason'], d = db, file?: string) {
  const data = await readRaw(d);
  const id = await d.snapshots.add({ takenAt: now(), reason, records: countRecords(data), data });
  if (file) await d.meta.put({ key: FILE_KEY + id, value: file });
  const all = await d.snapshots.orderBy('takenAt').primaryKeys();
  if (all.length > KEEP_SNAPSHOTS) {
    const gone = all.slice(0, all.length - KEEP_SNAPSHOTS);
    await d.snapshots.bulkDelete(gone);
    await d.meta.bulkDelete(gone.map((g) => FILE_KEY + g));
  }
}

const INFO_INDEX = '[takenAt+reason+records]';

// The copies, newest first: date, reason and size, read from an index so no
// copy's data is loaded. Restoring one still restores all of its data.
export async function listSnapshots(d = db): Promise<SnapshotInfo[]> {
  return d.transaction('r', d.snapshots, d.meta, async () => {
    const keys = (await d.snapshots.orderBy(INFO_INDEX).reverse().keys()) as unknown as [string, Snapshot['reason'], number][];
    const ids = await d.snapshots.orderBy(INFO_INDEX).reverse().primaryKeys();
    const files = new Map((await d.meta.where('key').startsWith(FILE_KEY).toArray()).map((m) => [m.key.slice(FILE_KEY.length), String(m.value)]));
    // Two copies taken in the same millisecond tie on the date, and the index
    // would then order them by reason. The one made later (higher id) is newer.
    return keys
      .map(([takenAt, reason, records], i) => {
        const file = files.get(String(ids[i]));
        return { id: ids[i] as number, takenAt, reason, records, ...(file ? { file } : {}) };
      })
      .sort((a, b) => (a.takenAt < b.takenAt ? 1 : a.takenAt > b.takenAt ? -1 : b.id - a.id));
  });
}

// A copy before a sync changes this device's data, at most one an hour so a
// busy day of syncing doesn't push the older copies out.
export async function syncSnapshot(d = db) {
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const recent = (await listSnapshots(d)).some((s) => s.reason === 'before-sync' && s.takenAt > since);
  if (!recent) await takeSnapshot('before-sync', d);
}

// One snapshot a day, taken the first time the app opens that day. It looks
// for any copy dated today, not at the newest copy: a copy stamped in the
// future (the clock was wrong once) would otherwise never match today, and
// every opening would take another copy and push a real day's copy out.
// A future copy does not stop today's either, or a clock set a year ahead
// once would stop daily copies for a year.
export async function dailySnapshot(d = db) {
  const n = new Date();
  const from = new Date(n.getFullYear(), n.getMonth(), n.getDate()).toISOString();
  const to = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).toISOString();
  if ((await d.snapshots.where('takenAt').between(from, to, true, false).count()) > 0) return false;
  const counts = await Promise.all(TABLES.map((t) => d[t].count()));
  if (counts.every((n) => n === 0)) return false; // nothing to keep yet
  await takeSnapshot('daily', d);
  return true;
}

// Restoring is a change made now, not a step back in time: every record of
// the copy comes back stamped with this moment, and what is here but not in
// the copy is deleted now. Otherwise the next sync would find Google Drive's
// records newer and pull them straight back over the restore.
export function restoredData(copy: AllData, current: AllData, at: string): AllData {
  const out = emptyData();
  for (const t of TABLES) {
    const inCopy = new Set<string>();
    const rows: Row[] = [];
    for (const r of copy[t] as Row[]) {
      inCopy.add(r.id);
      rows.push({ ...r, updatedAt: at });
    }
    for (const r of current[t] as Row[]) {
      if (!inCopy.has(r.id)) rows.push({ ...r, deletedAt: r.deletedAt ?? at, updatedAt: at });
    }
    (out[t] as Row[]) = rows;
  }
  return out;
}

// A copy of nothing is never offered for restoring: it would only empty
// the planner (with Google Drive on, everywhere).
export const canRestore = (s: Pick<SnapshotInfo, 'records'>) => s.records > 0;

export async function restoreSnapshot(id: number, d = db) {
  const snap = await d.snapshots.get(id);
  if (!snap) throw new Error('Snapshot not found');
  await takeSnapshot('before-restore', d);
  await putAll(restoredData(snap.data, await readRaw(d), now()), d);
}

// ---- Import ----

// The file must come from parseBackup, which has already left out damaged
// records. Only good records on both sides are merged, so nothing damaged is
// written anywhere.
export async function importBackup(file: BackupFile, d = db, fileName?: string) {
  await takeSnapshot('before-import', d, fileName);
  const local = await readAll(d);
  const result = merge(local, file.data);
  await putAll(result.data, d);
  return result;
}

// ---- Settings that travel with the data ----

export async function getMeta<T>(key: string, d = db): Promise<T | undefined> {
  return (await d.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown, d = db) {
  await d.meta.put({ key, value });
}
