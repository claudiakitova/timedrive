// Everything the planner stores. The export file (see backup.ts) is these
// records as JSON, so changing a field here means bumping SCHEMA_VERSION and
// adding a migration.
//
// Every record has an id, createdAt, updatedAt and an optional deletedAt.
// Nothing is ever removed outright: deleting sets deletedAt. That way an
// import can merge two copies of the data (phone and laptop) record by record,
// newest updatedAt wins, and a later sync can do the same.

export type ISODate = string; // YYYY-MM-DD, local day
export type ISOTime = string; // HH:mm
export type Timestamp = string; // full ISO timestamp

export interface Base {
  id: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deletedAt?: Timestamp;
}

// Rigid tasks are tied to a time. Flexible ones only to a day, or to nothing
// yet (then they wait in the inbox).
export type TaskKind = 'rigid' | 'flexible';

// A frog is a small unpleasant task. A steak is one step of an elephant.
export type TaskTag = 'frog' | 'steak';

export interface Task extends Base {
  title: string;
  notes?: string;
  kind: TaskKind;
  tag?: TaskTag;
  date?: ISODate;
  time?: ISOTime; // rigid only
  durationMin?: number; // rigid only
  deadline?: ISODate;
  elephantId?: string; // steaks that belong to an elephant
  order?: number; // position within its elephant
  doneAt?: Timestamp;
}

export type ElephantStatus = 'active' | 'done' | 'dropped';

export interface Elephant extends Base {
  title: string;
  why?: string;
  targetDate?: ISODate;
  status: ElephantStatus;
}

// Something to do on certain weekdays, checked off day by day.
export interface DailyItem extends Base {
  title: string;
  weekdays: number[]; // 0 = Sunday ... 6 = Saturday
  active: boolean;
  order: number;
}

// id is `${dailyItemId}_${date}`. Unchecking sets deletedAt.
export interface DailyCheck extends Base {
  dailyItemId: string;
  date: ISODate;
}

// id is the date.
export interface DayPlan extends Base {
  date: ISODate;
  frogId?: string;
  mainTaskId?: string;
  mainSteakId?: string;
}

export interface MemoirEntry extends Base {
  date: ISODate;
  text: string;
  // The one entry of its week (Monday to Sunday) chosen as the week's event.
  // Optional and added without a new schema version: older versions keep the
  // field as it is and simply don't show it.
  weekEvent?: boolean;
}

// A small reward, optionally earned by finishing a task.
export interface Reward extends Base {
  text: string;
  afterTaskId?: string;
  claimedAt?: Timestamp;
}

export interface AllData {
  tasks: Task[];
  elephants: Elephant[];
  dailyItems: DailyItem[];
  dailyChecks: DailyCheck[];
  dayPlans: DayPlan[];
  memoir: MemoirEntry[];
  rewards: Reward[];
}

export const TABLES = [
  'tasks',
  'elephants',
  'dailyItems',
  'dailyChecks',
  'dayPlans',
  'memoir',
  'rewards',
] as const satisfies readonly (keyof AllData)[];

export type TableName = (typeof TABLES)[number];

export function emptyData(): AllData {
  return {
    tasks: [],
    elephants: [],
    dailyItems: [],
    dailyChecks: [],
    dayPlans: [],
    memoir: [],
    rewards: [],
  };
}
