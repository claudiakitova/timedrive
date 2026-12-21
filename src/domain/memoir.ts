// Memoir with years of entries: the screen draws the newest groups first and
// more on request, so 1,800 days never render at once.

export const MEMOIR_PAGE = 60;

export function memoirPage<T>(groups: T[], shown: number): { shown: T[]; hidden: number } {
  const n = Math.max(MEMOIR_PAGE, shown);
  return { shown: groups.slice(0, n), hidden: Math.max(0, groups.length - n) };
}
