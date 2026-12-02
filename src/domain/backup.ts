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

// Each migration takes data in version N and returns version N+1. Add one
// here whenever SCHEMA_VERSION goes up, with a test in backup.test.ts.
const migrations: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {
  // 1: (data) => ({ ...data, ... }),
};

export function parseBackup(text: string): BackupFile {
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

  const out = emptyData();
  for (const table of TABLES) {
    const rows = data[table];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) throw new BackupError('bad-record', `"${table}" is not a list.`);
    rows.forEach((row, i) => checkRecord(table, row, i));
    (out[table] as unknown[]) = rows;
  }
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: typeof file.exportedAt === 'string' ? file.exportedAt : '',
    data: out,
  };
}

const required: Record<TableName, string[]> = {
  tasks: ['title', 'kind'],
  elephants: ['title', 'status'],
  dailyItems: ['title', 'weekdays'],
  dailyChecks: ['dailyItemId', 'date'],
  dayPlans: ['date'],
  memoir: ['date', 'text'],
  rewards: ['text'],
};

function checkRecord(table: TableName, row: unknown, i: number) {
  const r = row as Record<string, unknown>;
  const ok =
    r &&
    typeof r === 'object' &&
    typeof r.id === 'string' &&
    typeof r.createdAt === 'string' &&
    typeof r.updatedAt === 'string' &&
    required[table].every((f) => r[f] !== undefined && r[f] !== null);
  if (!ok) throw new BackupError('bad-record', `Record ${i + 1} in "${table}" is incomplete.`);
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
