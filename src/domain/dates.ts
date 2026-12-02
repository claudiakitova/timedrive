import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns';
import type { ISODate } from './types';

// Days are stored as local YYYY-MM-DD strings, never as Date objects, so a
// task planned for Tuesday stays on Tuesday whatever time zone you open it in.

export function toISODate(d: Date): ISODate {
  return format(d, 'yyyy-MM-dd');
}

export function fromISODate(s: ISODate): Date {
  return parseISO(s);
}

export function today(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function shiftDays(day: ISODate, n: number): ISODate {
  return toISODate(addDays(fromISODate(day), n));
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return differenceInCalendarDays(fromISODate(to), fromISODate(from));
}

export function weekdayOf(day: ISODate): number {
  return fromISODate(day).getDay();
}

// Weeks start on Monday, as in Russian and most European planners.
export function weekOf(day: ISODate): ISODate[] {
  const start = startOfWeek(fromISODate(day), { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, i) => toISODate(addDays(start, i)));
}

export function timestampToDate(ts: string): ISODate {
  return toISODate(new Date(ts));
}

export function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
