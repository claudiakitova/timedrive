// The backup file: everything the planner stores, as one JSON document.
// The format is documented in docs/backup-format.md. Keep the two in step.

import { TABLES, emptyData, type AllData, type Base, type TableName } from './types';

export const APP_ID = 'timedrive';
export const SCHEMA_VERSION = 1;

export interface BackupFile {
  app: typeof APP_ID;
  schemaVersion: number;
  exportedAt: string;
  data: AllData;
}

export function makeBackup(data: AllData, now: string): BackupFile {
  return { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now, data };
}

export class BackupError extends Error {
  readonly code: 'not-json' | 'not-ours' | 'too-new' | 'bad-record';
  constructor(code: BackupError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

// The backup's JSON from a file Import was given: an old .json file as it
// is, or the page Export saves (readable.ts), from its
// <script type="application/json" id="timedrive-data"> block. A page without
// that block is refused here, so a random web page gets a clear message.
export function backupTextFrom(text: string): string {
  if (!text.trimStart().startsWith('<')) return text;
  const m = /<script\b[^>]*\bid\s*=\s*["']?timedrive-data["']?[^>]*>([\s\S]*?)<\/script\s*>/i.exec(text);
  if (!m) throw new BackupError('not-ours', 'This page has no timedrive data in it.');
  return m[1];
}

// Each migration takes data in version N and returns version N+1. Add one
// here whenever SCHEMA_VERSION goes up, with a test in backup.test.ts.
const migrations: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {
  // 1: (data) => ({ ...data, ... }),
};

// A record the app could not use: which one, and the first field that was
// wrong. Damaged records are left out, never guessed at or repaired.
export interface Skipped {
  table: TableName;
  index: number;
  id?: string;
  field: string;
  row: unknown; // as it was, so a copy can carry it along untouched
}

export interface ParsedBackup extends BackupFile {
  skipped: Skipped[];
}

// Reads a backup file. A file that is not ours, is too new, or is not built
// of lists is refused whole. Inside the lists, each record is checked on its
// own: damaged ones are skipped and listed in `skipped`, the rest come in.
// One bad line in five years of plans must not cost the other 40,000.
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('not-json', 'The file is not JSON.');
  }
  if (!raw || typeof raw !== 'object' || (raw as { app?: unknown }).app !== APP_ID) {
    throw new BackupError('not-ours', 'This is not a backup from this planner.');
  }
  const file = raw as { schemaVersion?: unknown; exportedAt?: unknown; data?: unknown };
  const version = typeof file.schemaVersion === 'number' ? file.schemaVersion : 0;
  if (version < 1) throw new BackupError('not-ours', 'The backup has no schema version.');
  if (version > SCHEMA_VERSION) {
    throw new BackupError('too-new', `The backup is from a newer version (${version}). Update the app first.`);
  }
  let data = (file.data && typeof file.data === 'object' ? file.data : {}) as Record<string, unknown>;
  for (let v = version; v < SCHEMA_VERSION; v++) data = migrations[v](data);

  const lists = emptyData();
  for (const table of TABLES) {
    const rows = data[table];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) throw new BackupError('bad-record', `"${table}" is not a list.`);
    (lists[table] as unknown[]) = rows;
  }
  const { data: out, skipped } = checkData(lists);
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: typeof file.exportedAt === 'string' ? file.exportedAt : '',
    data: out,
    skipped,
  };
}

// ---- What a good record looks like ----

type Check = (v: unknown) => boolean;

const text: Check = (v) => typeof v === 'string';
const ref: Check = (v) => typeof v === 'string' && v.length > 0;
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
// Whole minutes, none or more: a task can't last 1.5 minutes or minus ten.
const minutes: Check = (v) => Number.isInteger(v) && (v as number) >= 0;
const bool: Check = (v) => typeof v === 'boolean';
const oneOf = (...ok: string[]): Check => (v) => typeof v === 'string' && ok.includes(v);

// Read by hand from character codes: this runs on every record each time the
// screens load, and regexes with slices took most of the time on five years
// of data (about 30,000 records).
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const digits = (s: string, from: number, count: number) => {
  let n = 0;
  for (let i = from; i < from + count; i++) {
    const c = s.charCodeAt(i) - 48;
    if (c < 0 || c > 9) return -1;
    n = n * 10 + c;
  }
  return n;
};
// Whether s starts with a real YYYY-MM-DD day (no February 30).
function dayAt0(s: string) {
  if (s.charCodeAt(4) !== 45 || s.charCodeAt(7) !== 45) return false; // '-'
  const y = digits(s, 0, 4);
  const m = digits(s, 5, 2);
  const d = digits(s, 8, 2);
  if (y < 0 || m < 1 || m > 12 || d < 1) return false;
  if (m === 2 && d === 29) return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return d <= DAYS_IN[m - 1];
}
export const isDay: Check = (v) => typeof v === 'string' && v.length === 10 && dayAt0(v);
// HH:mm, 24-hour.
const isTime: Check = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
// A full ISO timestamp, as toISOString writes it (seconds, fraction and zone
// optional). Merging compares these as text, so they must start with the
// date; and every one of them is something Date can read. No clock writes a
// year before 1970, so an earlier one is a slip in a hand-made file (a frog
// made in the year 1 would have waited 739,962 days).
const STAMP = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,9})?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)?$/;
const isStamp: Check = (v) => typeof v === 'string' && v >= '1970' && STAMP.test(v) && dayAt0(v);
const weekdays: Check = (v) => Array.isArray(v) && v.every((n) => Number.isInteger(n) && n >= 0 && n <= 6);

// field: [check, required]
type Shape = Record<string, [Check, boolean]>;
const BASE: Shape = { id: [ref, true], createdAt: [isStamp, true], updatedAt: [isStamp, true], deletedAt: [isStamp, false] };
const SHAPES: Record<TableName, Shape> = {
  tasks: {
    ...BASE,
    title: [text, true],
    notes: [text, false],
    kind: [oneOf('rigid', 'flexible'), true],
    tag: [oneOf('frog', 'steak'), false],
    date: [isDay, false],
    time: [isTime, false],
    durationMin: [minutes, false],
    deadline: [isDay, false],
    elephantId: [ref, false],
    order: [num, false],
    doneAt: [isStamp, false],
  },
  elephants: {
    ...BASE,
    title: [text, true],
    why: [text, false],
    targetDate: [isDay, false],
    status: [oneOf('active', 'done', 'dropped'), true],
  },
  dailyItems: { ...BASE, title: [text, true], weekdays: [weekdays, true], active: [bool, true], order: [num, true] },
  dailyChecks: { ...BASE, dailyItemId: [ref, true], date: [isDay, true] },
  dayPlans: { ...BASE, date: [isDay, true], frogId: [ref, false], mainTaskId: [ref, false], mainSteakId: [ref, false] },
  memoir: { ...BASE, date: [isDay, true], text: [text, true], weekEvent: [bool, false] },
  rewards: { ...BASE, text: [text, true], afterTaskId: [ref, false], claimedAt: [isStamp, false] },
};
// The same, as flat lists: the check runs on every record at every load.
interface Fields { names: string[]; checks: Check[]; required: boolean[] }
const FIELDS = Object.fromEntries(
  TABLES.map((t) => {
    const e = Object.entries(SHAPES[t]);
    return [t, { names: e.map(([n]) => n), checks: e.map(([, [c]]) => c), required: e.map(([, [, r]]) => r) }];
  }),
) as Record<TableName, Fields>;

// Two kinds of record are found by an id made from their own fields: a day
// plan's id is its day, and a daily check's id is its item and day. One with
// any other id would show on its day but could not be changed, because the
// app looks it up by the id it expects. So it counts as damaged.
const KEYED: Partial<Record<TableName, (r: Record<string, unknown>) => boolean>> = {
  dayPlans: (r) => r.id === r.date,
  dailyChecks: (r) => {
    const id = r.id as string;
    const item = r.dailyItemId as string;
    return id.length === item.length + 11 && id.charCodeAt(item.length) === 95 && id.startsWith(item) && id.endsWith(r.date as string);
  },
};

// The first field of a record that is wrong, or undefined when it is good.
// A missing optional field is fine (null counts as missing); fields this
// version does not know are left alone.
export function badField(table: TableName, row: unknown): string | undefined {
  const r = inspect(table, row);
  return r === NULL_SEEN ? undefined : r;
}

const NULL_SEEN = 1;
function inspect(table: TableName, row: unknown): string | typeof NULL_SEEN | undefined {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return 'record';
  const r = row as Record<string, unknown>;
  let nullSeen = false;
  const { names, checks, required } = FIELDS[table];
  for (let i = 0; i < names.length; i++) {
    const v = r[names[i]];
    if (v === undefined || v === null) {
      if (required[i]) return names[i];
      if (v === null) nullSeen = true;
    } else if (!checks[i](v)) {
      return names[i];
    }
  }
  const keyed = KEYED[table];
  if (keyed && !keyed(r)) return 'id';
  return nullSeen ? NULL_SEEN : undefined;
}

// Splits data into what the screens can use and what is damaged. Good
// records are passed through as they are (the same objects), except that an
// optional field holding null is dropped from a copy, so screens see it as
// missing. When nothing is wrong, the same arrays come back.
export function checkData(data: AllData): { data: AllData; skipped: Skipped[] } {
  const out = emptyData();
  const skipped: Skipped[] = [];
  for (const table of TABLES) {
    const rows = data[table] as unknown[];
    let kept: unknown[] | null = null; // copied only once something changes
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const r = inspect(table, row);
      if (r === undefined) {
        kept?.push(row);
        continue;
      }
      kept ??= rows.slice(0, index);
      if (r === NULL_SEEN) {
        kept.push(Object.fromEntries(Object.entries(row as object).filter(([, v]) => v !== null)));
      } else {
        const id = (row as { id?: unknown } | null)?.id;
        skipped.push({ table, index, field: r, id: typeof id === 'string' ? id : undefined, row });
      }
    }
    (out[table] as unknown[]) = kept ?? rows;
  }
  return { data: out, skipped };
}

// One line naming the first damaged record, for a message to the person.
export function describeSkipped(s: Skipped): string {
  return `${s.table} record ${s.index + 1}${s.id ? ` (${s.id})` : ''}: ${s.field}`;
}

// A copy of `data` with damaged records put back in, for writing a file that
// had them: nothing that was in it is lost, and every reader skips them again.
// One whose id now has a good record is dropped: the good one replaces it.
export function withSkipped(data: AllData, skipped: Skipped[]): AllData {
  if (!skipped.length) return data;
  const out = { ...data };
  for (const table of new Set(skipped.map((s) => s.table))) {
    const ids = new Set((data[table] as Base[]).map((r) => r.id));
    const back = skipped.filter((s) => s.table === table && !(s.id && ids.has(s.id))).map((s) => s.row);
    (out[table] as unknown[]) = [...data[table], ...back];
  }
  return out;
}

export interface MergeResult {
  data: AllData;
  added: number;
  updated: number;
}

// Combine what's here with what came in, record by record. When both have
// the same id, the one changed last wins; deletions travel as deletedAt, so
// something deleted on one device is deleted on the other too.
export function merge(local: AllData, incoming: AllData): MergeResult {
  const data = emptyData();
  let added = 0;
  let updated = 0;
  for (const table of TABLES) {
    const byId = new Map<string, Base>();
    for (const r of local[table] as Base[]) byId.set(r.id, r);
    for (const r of incoming[table] as Base[]) {
      const mine = byId.get(r.id);
      if (!mine) {
        byId.set(r.id, r);
        added++;
      } else if (r.updatedAt > mine.updatedAt) {
        byId.set(r.id, r);
        updated++;
      }
    }
    (data[table] as Base[]) = [...byId.values()];
  }
  return { data, added, updated };
}

// Syncing two copies (this device and Google Drive): the merged data, and
// which side is missing something and so needs writing.
export function reconcile(local: AllData, remote: AllData) {
  const pulled = merge(local, remote);
  const pushed = merge(remote, local);
  return {
    data: pulled.data,
    localChanged: pulled.added + pulled.updated > 0,
    remoteChanged: pushed.added + pushed.updated > 0,
    pulled: pulled.added + pulled.updated,
  };
}

export function countRecords(data: AllData, includeDeleted = false): number {
  return TABLES.reduce(
    (n, t) => n + (data[t] as Base[]).filter((r) => includeDeleted || !r.deletedAt).length,
    0,
  );
}
