import Dexie, { type EntityTable } from 'dexie';
import type {
  AllData,
  DailyCheck,
  DailyItem,
  DayPlan,
  Elephant,
  MemoirEntry,
  Reward,
  Task,
} from '../domain/types';

// A full copy of the data, taken automatically. Kept in the same browser
// database: it guards against a bad import or a buggy update, not against
// the browser losing everything, which is what Export is for.
export interface Snapshot {
  id?: number;
  takenAt: string;
  reason: 'daily' | 'before-import' | 'before-restore' | 'before-upgrade' | 'before-sync' | 'before-fresh-start';
  records: number;
  data: AllData;
}

// What the list of copies shows, without the data.
// file: the name of the file a "before import" copy was taken for. Kept in
// meta under snapshotFile:<id>, so no stored field or index changes.
export type SnapshotInfo = Required<Pick<Snapshot, 'id' | 'takenAt' | 'reason' | 'records'>> & { file?: string };

export interface Meta {
  key: string;
  value: unknown;
}

export class PlannerDB extends Dexie {
  tasks!: EntityTable<Task, 'id'>;
  elephants!: EntityTable<Elephant, 'id'>;
  dailyItems!: EntityTable<DailyItem, 'id'>;
  dailyChecks!: EntityTable<DailyCheck, 'id'>;
  dayPlans!: EntityTable<DayPlan, 'id'>;
  memoir!: EntityTable<MemoirEntry, 'id'>;
  rewards!: EntityTable<Reward, 'id'>;
  snapshots!: EntityTable<Snapshot, 'id'>;
  meta!: EntityTable<Meta, 'key'>;

  constructor(name = 'timedrive') {
    super(name);
    // Never edit a version that has shipped. To change the stores, add
    // this.version(2).stores({...}).upgrade(...) below it, and a test in
    // store.test.ts that opens the older database and checks nothing is lost.
    this.version(1).stores({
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
    // 2 (Dec 2026): an index holding each copy's date, reason and size, so
    // the list of copies is read from the index alone. Before, More read
    // every copy whole: 78 MB for 14 copies of five years. IndexedDB fills
    // the new index from the copies already stored; nothing else changes.
    this.version(2).stores({
      snapshots: '++id, takenAt, [takenAt+reason+records]',
    });
  }
}

export const db = new PlannerDB();
