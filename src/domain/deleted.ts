// "Recently deleted" in More: what a person deleted and can still put back.
// Only things a person made and named. In dailyChecks and dayPlans deletedAt
// means "unticked" or "unset", not a delete, so they never show here.
// Nothing is ever removed for real: after 60 days a record only stops being
// listed, and it stays in the database, in exports and on Google Drive.

import type { AllData, Base } from './types';

export const DELETED_TABLES = ['tasks', 'elephants', 'dailyItems', 'memoir', 'rewards'] as const;
export type DeletedTable = (typeof DELETED_TABLES)[number];

export const KEEP_DELETED_DAYS = 60;

export interface DeletedItem {
  table: DeletedTable;
  id: string;
  text: string; // title, or the memoir or small joy's text
  deletedAt: string;
}

const textOf = (r: Base & { title?: string; text?: string }) => r.title ?? r.text ?? '';

// Newest first. One pass over each table, so five years of tasks cost one loop.
export function recentlyDeleted(data: AllData, now: number, days = KEEP_DELETED_DAYS): DeletedItem[] {
  const since = new Date(now - days * 86_400_000).toISOString();
  const out: DeletedItem[] = [];
  for (const table of DELETED_TABLES) {
    for (const r of data[table] as (Base & { title?: string; text?: string })[]) {
      if (r.deletedAt && r.deletedAt >= since) out.push({ table, id: r.id, text: textOf(r), deletedAt: r.deletedAt });
    }
  }
  return out.sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : a.deletedAt > b.deletedAt ? -1 : 0));
}
