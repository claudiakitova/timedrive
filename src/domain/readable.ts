// The page Export saves: everything a person keeps in timedrive as one HTML
// file that opens in any browser, reads like the planner, prints, and still
// carries the whole backup inside, so Import can load it back.
//
// One file, no scripts that run, no links outside the page, system fonts.
// The backup sits in <script type="application/json" id="timedrive-data">,
// which a browser never runs or shows; backupTextFrom in backup.ts reads it.
//
// Built once per export over five years of data (about 15,000 tasks): every
// lookup is a Map made once, nothing loops over all tasks per day or goal.

import { format } from 'date-fns';
import { enUS, ru as ruLocale } from 'date-fns/locale';
import { checkData, makeBackup } from './backup';
import { fromISODate, toISODate } from './dates';
import { daysSummary } from './lists';
import { alive, frogs, inbox } from './plan';
import type { AllData, DayPlan, ISODate, Task } from './types';
import { en, type Strings } from '../i18n/en';
import { ru } from '../i18n/ru';

export type PageLang = 'en' | 'ru';

export const DATA_BLOCK_ID = 'timedrive-data';

const words: Record<PageLang, Strings> = { en, ru };
const locales = { en: enUS, ru: ruLocale };

// Text from the person, made safe to put between tags or in an attribute.
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// The backup as text that cannot end its <script> block, whatever a title
// holds: every "<" becomes \u003c, which JSON reads back as the same "<".
export function dataBlockText(json: string): string {
  return json.replace(/</g, '\\u003c');
}

const CSS = `
:root{--accent:#f07c1e;--accent-dark:#b8560a;--red:#c42f27;--green:#2a8a45;--blue:#2a62bd;--ink:#222;--muted:#77736c;--rule:#e4e0d8;--paper:#fbfaf6}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.5 -apple-system,system-ui,'Segoe UI',Roboto,Arial,sans-serif}
main{max-width:760px;margin:0 auto;padding:28px 20px 60px}
header{border-top:4px solid var(--accent);padding-top:18px;margin-bottom:22px}
.app{font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
h1{font:600 30px/1.2 Georgia,'Times New Roman',serif;margin:4px 0 6px}
.meta{color:var(--muted);font-size:15px;margin:0}
.how{font-size:15px;color:#4a4740;background:#f3f0e8;border-radius:6px;padding:10px 14px;margin:16px 0 0}
nav{font-size:15px;margin:16px 0 0;color:var(--muted)}nav a{color:var(--accent-dark);text-decoration:none;margin-right:14px;display:inline-block;padding:6px 0}
.key{font-size:14px;color:var(--muted);margin:6px 0 0}
h2{font:600 22px/1.2 Georgia,'Times New Roman',serif;margin:40px 0 4px;padding-bottom:8px;border-bottom:2px solid var(--ink)}
h3{font:600 18px/1.3 Georgia,'Times New Roman',serif;margin:0;overflow-wrap:anywhere}
.ahead{margin-top:14px}
.ahead-end{height:10px}
.day{padding:16px 0 14px;border-bottom:1px solid var(--rule);break-inside:avoid}
.day .when .wd{display:block;font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}
.memo{font:italic 18px/1.45 Georgia,'Times New Roman',serif;margin:8px 0;padding-left:12px;border-left:3px solid var(--accent);white-space:pre-wrap;overflow-wrap:anywhere}
ul{list-style:none;margin:6px 0 0;padding:0}
li{display:flex;gap:10px;padding:2px 0;align-items:baseline}
li>span:last-child{overflow-wrap:anywhere;min-width:0}
.m{flex:none;width:18px;text-align:center;font-weight:700}
.m.y{color:var(--accent-dark)}.m.n{color:#b3aea4}
.tag{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-right:6px}
.t-main{color:var(--red)}.t-frog{color:var(--green)}.t-steak{color:var(--blue)}
.tm{color:var(--muted);font-variant-numeric:tabular-nums;margin-right:6px}
.dl{font-size:15px;color:var(--muted);margin:6px 0 0}
.goal{padding:14px 0;border-bottom:1px solid var(--rule);break-inside:avoid}
.st{display:block;font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-family:-apple-system,system-ui,'Segoe UI',sans-serif;font-weight:600}
.gm{color:var(--muted);font-size:15px;margin:2px 0 0;overflow-wrap:anywhere}
.sub{color:var(--muted);font-size:14px;margin-left:8px}.sub:before{content:'\\00b7';margin-right:8px}
.list{padding:14px 0;border-bottom:1px solid var(--rule)}
footer{margin-top:40px;font-size:14px;color:var(--muted)}
@media (min-width:820px){
 main{max-width:900px;padding:40px 48px 80px}
 .day,.goal{display:grid;grid-template-columns:220px 1fr;column-gap:28px}
 .day .when,.goal h3{grid-column:1}
 .day .body,.goal .gbody{grid-column:2}
 .day .memo{margin-top:0}
}
@media print{body{background:#fff;font-size:12pt}.how,nav{display:none}main{max-width:none;padding:0}h2{break-after:avoid}}
`;

type Kind = 'main' | 'frog' | 'steak';

// The whole page. `exportedAt` is when it was saved (an ISO timestamp); days
// after that day's date are "planned ahead". The backup inside is `data` as
// it is, damaged records too, so a copy never loses anything; the readable
// part shows only good records that are not deleted.
export function readablePage(data: AllData, lang: PageLang, exportedAt: string): string {
  const t = words[lang];
  const p = t.page;
  const E = escapeHtml;
  const locale = { locale: locales[lang] };
  const day = (d: ISODate, pattern: string) => format(fromISODate(d), pattern, locale);
  const stamp = (ts: string, pattern: string) => format(new Date(ts), pattern, locale);
  const savedDay = toISODate(new Date(exportedAt));

  const clean = checkData(data).data;
  const tasks = clean.tasks.filter(alive);
  const elephants = clean.elephants.filter(alive);
  const memoir = clean.memoir.filter(alive);
  const rewards = clean.rewards.filter(alive);
  const dailyItems = clean.dailyItems.filter(alive);

  const taskById = new Map(tasks.map((x) => [x.id, x]));
  const goalTitle = new Map(elephants.map((g) => [g.id, g.title]));
  // A deleted daily task still names the ticks it left behind.
  const dailyTitle = new Map(clean.dailyItems.map((x) => [x.id, x.title]));

  const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  };
  const tasksOn = new Map<ISODate, Task[]>();
  const stepsOf = new Map<string, Task[]>();
  for (const x of tasks) {
    if (x.date) push(tasksOn, x.date, x);
    if (x.elephantId && goalTitle.has(x.elephantId)) push(stepsOf, x.elephantId, x);
  }
  const memoOn = new Map<ISODate, string[]>();
  for (const m of [...memoir].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) push(memoOn, m.date, m.text);
  const ticksOn = new Map<ISODate, string[]>();
  for (const c of clean.dailyChecks) {
    const title = dailyTitle.get(c.dailyItemId);
    if (alive(c) && title !== undefined) push(ticksOn, c.date, title);
  }
  const planOn = new Map<ISODate, DayPlan>();
  for (const pl of clean.dayPlans) if (alive(pl)) planOn.set(pl.date, pl);
  const highlights = (pl: DayPlan | undefined): [Kind, Task][] => {
    if (!pl) return [];
    const out: [Kind, Task][] = [];
    for (const [kind, id] of [['main', pl.mainTaskId], ['frog', pl.frogId], ['steak', pl.mainSteakId]] as const) {
      const x = id ? taskById.get(id) : undefined;
      if (x && !out.some(([, y]) => y.id === x.id)) out.push([kind, x]);
    }
    return out;
  };

  const dates = new Set<ISODate>([...tasksOn.keys(), ...memoOn.keys(), ...ticksOn.keys()]);
  for (const [d, pl] of planOn) if (highlights(pl).length) dates.add(d);
  const sorted = [...dates].sort();
  // Soonest first, so tomorrow is the first day under "Planned ahead".
  const ahead = sorted.filter((d) => d > savedDay);
  const past = sorted.filter((d) => d <= savedDay).reverse();

  const mark = (done: boolean) =>
    done
      ? `<span class="m y" role="img" aria-label="${p.done}">&#10003;</span>`
      : `<span class="m n" role="img" aria-label="${p.notDone}">&#9675;</span>`;
  const kindWord: Record<Kind, string> = { main: p.main, frog: t.frog, steak: t.steak };
  const goalNote = (x: Task) => {
    const g = x.elephantId && goalTitle.get(x.elephantId);
    return g ? `<span class="sub">${E(g)}</span>` : '';
  };

  const dayHtml = (d: ISODate) => {
    const top = highlights(planOn.get(d));
    const topIds = new Set(top.map(([, x]) => x.id));
    const rest = (tasksOn.get(d) ?? []).filter((x) => !topIds.has(x.id));
    const rigid = rest.filter((x) => x.kind === 'rigid').sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99') || a.createdAt.localeCompare(b.createdAt));
    const flexible = rest.filter((x) => x.kind !== 'rigid').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const rows = [...top, ...rigid.map((x) => [undefined, x] as const), ...flexible.map((x) => [undefined, x] as const)].map(([kind, x]) => {
      const tag = kind ? `<span class="tag t-${kind}">${kindWord[kind]}</span>` : '';
      const time = x.time ? `<span class="tm">${E(x.time)}</span>` : '';
      return `<li>${mark(Boolean(x.doneAt))}<span>${tag}${time}${E(x.title)}${goalNote(x)}</span></li>`;
    });
    let body = (memoOn.get(d) ?? []).map((m) => `<p class="memo">${E(m)}</p>`).join('');
    if (rows.length) body += `<ul>${rows.join('')}</ul>`;
    const ticks = ticksOn.get(d);
    if (ticks) body += `<p class="dl">${p.daily}: ${ticks.map(E).join(', ')}</p>`;
    return `<section class="day" id="d-${d}"><h3 class="when"><span class="wd">${day(d, p.weekday)}</span>${day(d, p.longDate)}</h3><div class="body">${body}</div></section>`;
  };

  const parts: string[] = [];
  const hasGoals = elephants.length > 0;
  const frogList = frogs(tasks);
  const inboxList = inbox(tasks);
  const dailyList = [...dailyItems].sort((a, b) => a.order - b.order);
  const hasLists = frogList.length + inboxList.length + dailyList.length + rewards.length > 0;

  parts.push(`<h2 id="days">${p.days}</h2>`);
  if (!sorted.length) parts.push(`<p class="meta ahead">${p.noDays}</p>`);
  if (ahead.length) {
    parts.push(`<p class="meta ahead">${p.ahead}</p>`, ...ahead.map(dayHtml), '<div class="ahead-end"></div>');
  }
  for (const d of past) parts.push(dayHtml(d));

  if (hasGoals) {
    parts.push(`<h2 id="goals">${t.tabs.goals}</h2>`);
    const rank = { active: 0, done: 1, dropped: 2 };
    for (const g of [...elephants].sort((a, b) => rank[a.status] - rank[b.status] || a.createdAt.localeCompare(b.createdAt))) {
      const steps = [...(stepsOf.get(g.id) ?? [])].sort(
        (a, b) => Number(!a.doneAt) - Number(!b.doneAt) || (a.doneAt ?? '').localeCompare(b.doneAt ?? '') || (a.order ?? 0) - (b.order ?? 0),
      );
      const meta: string[] = [];
      if (g.why) meta.push(`${p.why}: ${E(g.why)}`);
      if (g.targetDate) meta.push(`${p.by}: ${day(g.targetDate, p.longDate)}`);
      const li = steps
        .map((x) => `<li>${mark(Boolean(x.doneAt))}<span>${E(x.title)}${x.doneAt ? `<span class="sub">${stamp(x.doneAt, p.shortDate)}</span>` : ''}</span></li>`)
        .join('');
      parts.push(
        `<section class="goal" id="g-${E(g.id)}"><h3>${E(g.title)}<span class="st">${p.status[g.status]}</span></h3><div class="gbody">` +
          (meta.length ? `<p class="gm">${meta.join(' · ')}</p>` : '') +
          (li ? `<ul>${li}</ul>` : '') +
          '</div></section>',
      );
    }
  }

  if (hasLists) {
    parts.push(`<h2 id="lists">${t.tabs.lists}</h2>`);
    const list = (title: string, rows: string[]) => rows.length && parts.push(`<section class="list"><h3>${title}</h3><ul>${rows.join('')}</ul></section>`);
    list(t.frogs, frogList.map((x) => `<li>${mark(false)}<span>${E(x.title)}<span class="sub">${p.waitingSince(stamp(x.createdAt, p.shortDate))}</span></span></li>`));
    list(t.inbox, inboxList.map((x) => `<li>${mark(false)}<span>${E(x.title)}</span></li>`));
    const days = (w: number[]) => {
      const s = daysSummary(w);
      if (s.kind === 'every') return t.everyDay;
      if (s.kind === 'weekdays') return t.onWeekdays;
      if (s.kind === 'weekends') return t.onWeekends;
      if (s.kind === 'none') return t.noDays;
      return s.days.map((n) => t.dayShort[n]).join(', ');
    };
    list(t.dailyTasks, dailyList.map((x) => `<li><span class="m n" aria-hidden="true">&middot;</span><span>${E(x.title)}<span class="sub">${days(x.weekdays)}${x.active ? '' : `, ${t.paused.toLowerCase()}`}</span></span></li>`));
    list(t.rewards, rewards.map((r) => `<li>${mark(Boolean(r.claimedAt))}<span>${E(r.text)}${r.claimedAt ? `<span class="sub">${p.enjoyed(stamp(r.claimedAt, p.shortDate))}</span>` : ''}</span></li>`));
  }

  const meta = sorted.length ? `${p.span(day(sorted[0], p.longDate), day(sorted[sorted.length - 1], p.longDate))} ` : '';
  const nav = [`<a href="#days">${p.days}</a>`, hasGoals && `<a href="#goals">${t.tabs.goals}</a>`, hasLists && `<a href="#lists">${t.tabs.lists}</a>`].filter(Boolean).join('');
  const head =
    `<header><div class="app">${t.appName}</div><h1>${p.title}</h1>` +
    `<p class="meta">${meta}${p.counts(sorted.length, tasks.length, elephants.length, memoir.length)}</p>` +
    `<p class="meta">${p.saved(stamp(exportedAt, p.savedDate), stamp(exportedAt, p.time))}</p>` +
    `<p class="how">${p.how(t.tabs.more, t.importData)}</p>` +
    `<nav>${nav}</nav><p class="key">${p.key}</p></header>`;

  const blob = dataBlockText(JSON.stringify(makeBackup(data, exportedAt)));
  return (
    `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="generator" content="timedrive"><title>${p.docTitle(stamp(exportedAt, p.longDate))}</title><style>${CSS}</style></head>` +
    `<body><main>${head}${parts.join('')}<footer>${p.foot}</footer></main>` +
    `<script type="application/json" id="${DATA_BLOCK_ID}">${blob}</script></body></html>`
  );
}
