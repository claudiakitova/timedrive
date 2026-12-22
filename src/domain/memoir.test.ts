import { describe, expect, it } from 'vitest';
import { MEMOIR_PAGE, asksWeekEvent, chooseWeekEvent, linesOfWeek, memoirPage, memoirWeeks, weekEventIds, weekEventOf, weekStartOf, weeksByYear } from './memoir';
import { groupMemoir } from './plan';
import type { MemoirEntry } from './types';

// Five years of one entry a day, the size the app must stay fast with.
function years(n: number): MemoirEntry[] {
  const out: MemoirEntry[] = [];
  const start = Date.UTC(2021, 0, 1);
  for (let i = 0; i < n * 365; i++) {
    const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    out.push({ id: String(i), date, text: `day ${i}`, createdAt: date, updatedAt: date });
  }
  return out;
}

describe('memoir pages', () => {
  const groups = groupMemoir(years(5), 'day', (d) => d);

  it('draws the newest 60 days first', () => {
    const p = memoirPage(groups, 0);
    expect(p.shown).toHaveLength(MEMOIR_PAGE);
    expect(p.hidden).toBe(groups.length - MEMOIR_PAGE);
    expect(p.shown[0].key > p.shown[1].key).toBe(true);
    expect(p.shown[0].key).toBe(groups[0].key);
  });

  it('shows 60 more each time, and nothing hidden at the end', () => {
    expect(memoirPage(groups, 120).shown).toHaveLength(120);
    const all = memoirPage(groups, groups.length + 60);
    expect(all.shown).toHaveLength(groups.length);
    expect(all.hidden).toBe(0);
  });

  it('shows everything when there are fewer groups than a page', () => {
    const byYear = groupMemoir(years(5), 'year', (d) => d);
    expect(memoirPage(byYear, 0)).toEqual({ shown: byYear, hidden: 0 });
  });
});

const line = (id: string, date: string, extra: Partial<MemoirEntry> = {}): MemoirEntry => ({
  id,
  date,
  text: `line ${id}`,
  createdAt: `${date}T20:00:00.000Z`,
  updatedAt: `${date}T20:00:00.000Z`,
  ...extra,
});

// Kate's week from Iris's drawing: Mon Nov 30 to Sun Dec 6, 2026.
const week = [line('tue', '2026-12-01'), line('wed', '2026-12-02'), line('fri', '2026-12-04'), line('sun', '2026-12-06')];
const STAMP = '2026-12-06T21:00:00.000Z';

describe('the event of the week', () => {
  it('runs weeks Monday to Sunday', () => {
    expect(weekStartOf('2026-12-06')).toBe('2026-11-30');
    expect(weekStartOf('2026-11-30')).toBe('2026-11-30');
    expect(weekStartOf('2026-12-07')).toBe('2026-12-07');
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28');
  });

  it('has no event when two or more lines and none chosen', () => {
    expect(weekEventOf(week)).toBeUndefined();
  });

  it('counts a week with one live line as its event, without writing anything', () => {
    const only = line('only', '2026-11-25');
    expect(weekEventOf([only])).toBe(only);
    expect(weekEventOf([only, line('gone', '2026-11-24', { deletedAt: STAMP })])).toBe(only);
    expect(only.weekEvent).toBeUndefined();
  });

  it('ignores a deleted line that was the event', () => {
    expect(weekEventOf([...week.slice(0, 3), { ...week[3], weekEvent: true, deletedAt: STAMP }])).toBeUndefined();
  });

  it('takes the latest chosen if a date change ever left two', () => {
    const a = line('a', '2026-12-01', { weekEvent: true, updatedAt: '2026-12-02T00:00:00.000Z' });
    const b = line('b', '2026-12-02', { weekEvent: true, updatedAt: '2026-12-05T00:00:00.000Z' });
    expect(weekEventOf([a, b])).toBe(b);
  });

  it('choosing marks the line and clears every other line of that week in one set of rows', () => {
    const data = [...week.slice(0, 3), { ...week[3], weekEvent: true }, line('next', '2026-12-07', { weekEvent: true }), line('old', '2026-12-03', { weekEvent: true, deletedAt: STAMP })];
    const changed = chooseWeekEvent(data, 'wed', STAMP);
    expect(changed.map((e) => [e.id, e.weekEvent])).toEqual([
      ['wed', true],
      ['sun', false],
      ['old', false],
    ]);
    expect(changed.every((e) => e.updatedAt === STAMP)).toBe(true);
  });

  it('choosing the chosen one again clears it', () => {
    const data = week.map((e) => (e.id === 'wed' ? { ...e, weekEvent: true } : e));
    expect(chooseWeekEvent(data, 'wed', STAMP)).toEqual([{ ...data[1], weekEvent: false, updatedAt: STAMP }]);
    expect(chooseWeekEvent(data, 'nobody', STAMP)).toEqual([]);
  });

  it('asks only on Sunday and only when the week has two or more lines', () => {
    expect(asksWeekEvent(week, '2026-12-06')).toBe(true);
    expect(asksWeekEvent(week, '2026-12-05')).toBe(false);
    expect(asksWeekEvent([week[0]], '2026-12-06')).toBe(false);
    expect(asksWeekEvent([week[0], { ...week[1], deletedAt: STAMP }], '2026-12-06')).toBe(false);
    expect(asksWeekEvent(week, '2026-12-13')).toBe(false);
    expect(linesOfWeek(week, '2026-12-06').map((e) => e.id)).toEqual(['sun', 'fri', 'wed', 'tue']);
  });

  it('groups weeks newest first with their event, and years by their newest line', () => {
    const data = [...week.map((e) => (e.id === 'wed' ? { ...e, weekEvent: true } : e)), line('nov', '2026-11-25'), line('ny1', '2026-12-31'), line('ny2', '2027-01-02')];
    const weeks = memoirWeeks(data);
    expect(weeks.map((w) => [w.start, w.event?.id, w.chosen])).toEqual([
      ['2026-12-28', undefined, false],
      ['2026-11-30', 'wed', true],
      ['2026-11-23', 'nov', false],
    ]);
    expect([...weekEventIds(weeks)]).toEqual(['wed', 'nov']);
    expect(weeksByYear(weeks).map((y) => [y.key, y.weeks.length])).toEqual([
      ['2027', 1],
      ['2026', 2],
    ]);
  });

  it('pages five years of weeks like Days', () => {
    const weeks = memoirWeeks(years(5));
    expect(weeks.length).toBeGreaterThan(250);
    expect(memoirPage(weeks, 0).shown).toHaveLength(MEMOIR_PAGE);
    expect(weeks.every((w) => w.lines.length <= 7 && (w.lines.length === 1) === Boolean(w.event))).toBe(true);
  });
});

describe('two phones starred different lines of one week', () => {
  it('clearing one star clears the other too', () => {
    const e = (id: string, date: string, weekEvent?: boolean) => ({ id, date, text: id, createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z', ...(weekEvent ? { weekEvent } : {}) });
    const all = [e('a', '2026-12-14', true), e('c', '2026-12-16', true), e('b', '2026-12-15')];
    const out = chooseWeekEvent(all, 'c', '2026-12-20T10:00:00.000Z');
    expect(out.map((x) => [x.id, x.weekEvent])).toEqual([['c', false], ['a', false]]);
  });
});
