import { describe, expect, it } from 'vitest';
import { MEMOIR_PAGE, memoirPage } from './memoir';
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
