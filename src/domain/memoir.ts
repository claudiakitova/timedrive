import { weekOf, weekdayOf } from './dates';
import { alive } from './plan';
import type { ISODate, MemoirEntry } from './types';

// Memoir with years of entries: the screen draws the newest groups first and
// more on request, so 1,800 days never render at once.

export const MEMOIR_PAGE = 60;

export function memoirPage<T>(groups: T[], shown: number): { shown: T[]; hidden: number } {
  const n = Math.max(MEMOIR_PAGE, shown);
  return { shown: groups.slice(0, n), hidden: Math.max(0, groups.length - n) };
}

// The event of the week (from the method's weekly memoir): one line per week,
// Monday to Sunday, that stands for the whole week. A week with only one line
// counts that line without asking and without writing anything.

const mondays = new Map<ISODate, ISODate>();

// The Monday of a day's week. Remembered per day, so grouping five years of
// entries does date math once per distinct day.
export function weekStartOf(day: ISODate): ISODate {
  let m = mondays.get(day);
  if (!m) {
    m = weekOf(day)[0];
    mondays.set(day, m);
  }
  return m;
}

const newestFirst = (a: MemoirEntry, b: MemoirEntry) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

// The event among one week's live lines: the chosen one (the latest chosen if
// a date change ever left two), or the only line when there is just one.
export function weekEventOf(lines: MemoirEntry[]): MemoirEntry | undefined {
  let chosen: MemoirEntry | undefined;
  for (const e of lines) if (e.weekEvent && !e.deletedAt && (!chosen || e.updatedAt > chosen.updatedAt)) chosen = e;
  if (chosen) return chosen;
  const live = lines.filter(alive);
  return live.length === 1 ? live[0] : undefined;
}

export interface MemoirWeek {
  start: ISODate; // Monday
  lines: MemoirEntry[]; // live, newest first
  event?: MemoirEntry;
  chosen: boolean; // the event was picked, not just the only line
}

// Live entries grouped into weeks, newest week first, in one pass.
export function memoirWeeks(entries: MemoirEntry[]): MemoirWeek[] {
  const byWeek = new Map<ISODate, MemoirEntry[]>();
  for (const e of entries.filter(alive).sort(newestFirst)) {
    const k = weekStartOf(e.date);
    const list = byWeek.get(k);
    if (list) list.push(e);
    else byWeek.set(k, [e]);
  }
  return [...byWeek.entries()].map(([start, lines]) => {
    const event = weekEventOf(lines);
    return { start, lines, event, chosen: Boolean(event?.weekEvent) };
  });
}

// The ids of every week's event, for the small star in Memoir, Days.
export function weekEventIds(weeks: MemoirWeek[]): Set<string> {
  return new Set(weeks.flatMap((w) => (w.event ? [w.event.id] : [])));
}

// The live lines of the week that holds `day`, newest first.
export function linesOfWeek(entries: MemoirEntry[], day: ISODate): MemoirEntry[] {
  const start = weekStartOf(day);
  return entries.filter((e) => alive(e) && weekStartOf(e.date) === start).sort(newestFirst);
}

// Asked on Sundays only, and only when there is a real choice.
export function asksWeekEvent(entries: MemoirEntry[], day: ISODate): boolean {
  return weekdayOf(day) === 0 && linesOfWeek(entries, day).length >= 2;
}

// Tapping a line's star: it becomes the week's event and every other entry of
// that week loses the mark; tapping the event again clears it. Returns the
// rows that change, to be written together in one write.
export function chooseWeekEvent(entries: MemoirEntry[], id: string, stamp: string): MemoirEntry[] {
  const target = entries.find((e) => e.id === id);
  if (!target) return [];
  const start = weekStartOf(target.date);
  // Every other star of the week goes too: two phones can each have starred a
  // line before they synced, and clearing one must not reveal the other.
  const others = entries.filter((e) => e.id !== id && e.weekEvent && weekStartOf(e.date) === start);
  if (target.weekEvent) return [{ ...target, weekEvent: false, updatedAt: stamp }, ...others.map((e) => ({ ...e, weekEvent: false, updatedAt: stamp }))];
  return [{ ...target, weekEvent: true, updatedAt: stamp }, ...others.map((e) => ({ ...e, weekEvent: false, updatedAt: stamp }))];
}

// Memoir, Years: the weeks grouped under the year of their newest line, so a
// week that crosses New Year sits where its lines are.
export function weeksByYear(weeks: MemoirWeek[]): { key: string; weeks: MemoirWeek[] }[] {
  const out: { key: string; weeks: MemoirWeek[] }[] = [];
  for (const w of weeks) {
    const year = w.lines[0].date.slice(0, 4);
    const last = out[out.length - 1];
    if (last && last.key === year) last.weeks.push(w);
    else out.push({ key: year, weeks: [w] });
  }
  return out;
}
