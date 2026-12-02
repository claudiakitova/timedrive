// Simple line icons drawn for this app.
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  width: 26,
  height: 26,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p,
});

export const IconGoals = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /></svg>
);
export const IconPlan = (p: P) => (
  <svg {...base(p)}><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><path d="M8.5 14.5l2.3 2.2 4.7-4.7" /></svg>
);
export const IconLists = (p: P) => (
  <svg {...base(p)}><path d="M9 6.5h11M9 12h11M9 17.5h11" /><circle cx="4.5" cy="6.5" r="1" fill="currentColor" /><circle cx="4.5" cy="12" r="1" fill="currentColor" /><circle cx="4.5" cy="17.5" r="1" fill="currentColor" /></svg>
);
export const IconMemoir = (p: P) => (
  <svg {...base(p)}><path d="M5 4.5h10.5a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z" /><path d="M5 16.5a3 3 0 0 1 3-3h10.5M9 8h6" /></svg>
);
export const IconMore = (p: P) => (
  <svg {...base(p)}><circle cx="5.5" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="18.5" cy="12" r="1.4" fill="currentColor" /></svg>
);
export const IconPlus = (p: P) => (
  <svg {...base({ strokeWidth: 2.4, ...p })}><path d="M12 5v14M5 12h14" /></svg>
);
export const IconCalendar = (p: P) => (
  <svg {...base(p)}><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v3.5M15.5 3.5v3.5" /></svg>
);
export const IconLeft = (p: P) => (
  <svg {...base({ strokeWidth: 0, fill: 'currentColor', ...p })}><path d="M15 6v12L7 12z" /></svg>
);
export const IconRight = (p: P) => (
  <svg {...base({ strokeWidth: 0, fill: 'currentColor', ...p })}><path d="M9 6v12l8-6z" /></svg>
);
export const IconChevron = (p: P) => (
  <svg {...base({ width: 16, height: 16, ...p })}><path d="M9 6l6 6-6 6" /></svg>
);
export const IconUp = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M6 15l6-6 6 6" /></svg>
);
export const IconDown = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M6 9l6 6 6-6" /></svg>
);
export const IconCheck = (p: P) => (
  <svg {...base({ strokeWidth: 3, ...p })}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
export const IconTrash = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l1 13h9l1-13" /></svg>
);

// The three day markers: main task, frog, steak. Colored badges with a glyph.
export function Badge({ kind }: { kind: 'main' | 'frog' | 'steak' }) {
  return (
    <span className={`badge badge-${kind}`} aria-hidden="true">
      {kind === 'main' ? (
        <svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 5v9" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" /><circle cx="12" cy="19" r="1.8" fill="#fff" /></svg>
      ) : kind === 'frog' ? (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="#fff">
          <circle cx="7.5" cy="8" r="3" /><circle cx="16.5" cy="8" r="3" />
          <ellipse cx="12" cy="14.5" rx="8" ry="5.5" />
          <circle cx="7.5" cy="7.6" r="1.2" fill="#2e9e4f" /><circle cx="16.5" cy="7.6" r="1.2" fill="#2e9e4f" />
          <path d="M8.5 15.5q3.5 2.4 7 0" stroke="#2e9e4f" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="#fff">
          <path d="M5 13c0-4.5 4-7.5 8.5-7.5S20 8.5 20 12s-3 6.5-7.5 6.5c-2 0-3.2-1-4.5-1S5 17 5 13z" />
          <circle cx="13.5" cy="11.5" r="2.2" fill="#2f6fd6" />
        </svg>
      )}
    </span>
  );
}
