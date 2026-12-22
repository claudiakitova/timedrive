import { describe, expect, it } from 'vitest';
import { backupTextFrom, BackupError, parseBackup } from './backup';
import { shiftDays } from './dates';
import { readablePage } from './readable';
import { emptyData, type AllData, type Task } from './types';

const T = '2026-12-01T09:00:00.000Z';
// Midday local time, so the saved day is Dec 20 in any time zone the tests run in.
const SAVED = new Date(2026, 11, 20, 12, 0).toISOString();
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, title: id, kind: 'flexible', createdAt: T, updatedAt: T, ...extra });

function kate(): AllData {
  const d = emptyData();
  d.tasks.push(
    task('slides', { title: 'Prepare the slides', date: '2026-12-11', doneAt: '2026-12-11T10:00:00.000Z' }),
    task('dentist', { title: 'Make the dentist appointment', tag: 'frog', date: '2026-12-11', doneAt: '2026-12-11T08:00:00.000Z' }),
    task('yoga', { title: 'Yoga class', kind: 'rigid', time: '19:00', date: '2026-12-11', doneAt: '2026-12-11T20:00:00.000Z' }),
    task('contract', { title: 'Read the contract', date: '2026-12-11' }),
    task('lesson', { title: 'Finish lesson 4', tag: 'steak', elephantId: 'spanish', order: 3, date: '2026-12-10', doneAt: '2026-12-10T12:00:00.000Z' }),
    task('tutor', { title: 'Watch a film', tag: 'steak', elephantId: 'spanish', order: 4 }),
    task('later', { title: 'Book the hotel', date: '2026-12-23' }),
    task('soon', { title: 'Buy a gift', date: '2026-12-21' }),
    task('gone', { title: 'Deleted task', date: '2026-12-11', deletedAt: T }),
    task('box', { title: 'Fix the bike' }),
    task('frog2', { title: 'Call the bank', tag: 'frog' }),
  );
  d.dayPlans.push(
    { id: '2026-12-11', date: '2026-12-11', mainTaskId: 'slides', frogId: 'dentist', createdAt: T, updatedAt: T },
    { id: '2026-12-10', date: '2026-12-10', mainSteakId: 'lesson', createdAt: T, updatedAt: T },
  );
  d.memoir.push({ id: 'm1', date: '2026-12-11', text: 'Gave a talk at the conference.', createdAt: T, updatedAt: T });
  d.elephants.push({ id: 'spanish', title: 'Speak Spanish', why: 'To travel on my own', targetDate: '2027-05-19', status: 'active', createdAt: T, updatedAt: T });
  d.dailyItems.push({ id: 'read', title: 'Read for 20 minutes', weekdays: [0, 1, 2, 3, 4, 5, 6], active: true, order: 0, createdAt: T, updatedAt: T });
  d.dailyChecks.push({ id: 'read_2026-12-11', dailyItemId: 'read', date: '2026-12-11', createdAt: T, updatedAt: T });
  d.rewards.push({ id: 'r1', text: 'A long bath', claimedAt: '2026-12-05T20:00:00.000Z', createdAt: T, updatedAt: T });
  return d;
}

const between = (page: string, from: string, to: string) => page.slice(page.indexOf(from), page.indexOf(to, page.indexOf(from)));

describe('the page Export saves', () => {
  it('loads back as the same data', () => {
    const data = kate();
    const back = parseBackup(backupTextFrom(readablePage(data, 'en', SAVED)));
    expect(back.data).toEqual(data);
    expect(back.exportedAt).toBe(SAVED);
    expect(back.skipped).toEqual([]);
  });

  it('keeps damaged records in the data inside, and leaves them off the page', () => {
    const data = kate();
    (data.tasks as unknown[]).push({ id: 'bad', title: 'Broken one', kind: 'banana', createdAt: T, updatedAt: T, date: '2026-12-11' });
    const page = readablePage(data, 'en', SAVED);
    const back = parseBackup(backupTextFrom(page));
    expect(back.skipped.map((s) => s.id)).toEqual(['bad']);
    expect(page.slice(0, page.indexOf('<script'))).not.toContain('Broken one');
  });

  it('shows a day as it was: memoir line first, then main, frog, times, the rest, then the daily ticks', () => {
    const page = readablePage(kate(), 'en', SAVED);
    const day = between(page, 'id="d-2026-12-11"', '</section>');
    const order = ['class="memo">Gave a talk', 't-main">Main</span>Prepare the slides', 't-frog">Frog</span>Make the dentist', '19:00</span>Yoga class', 'Read the contract', 'Daily: Read for 20 minutes'];
    const at = order.map((s) => day.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(day).not.toContain('Deleted task');
    expect(day).toContain('aria-label="not done"');
    expect(page).not.toContain('<s>');
    expect(page).not.toContain('line-through');
    // A steak names its goal.
    expect(between(page, 'id="d-2026-12-10"', '</section>')).toContain('t-steak">Steak</span>Finish lesson 4<span class="sub">Speak Spanish</span>');
  });

  it('puts days planned ahead first, soonest first, then the rest newest first', () => {
    const page = readablePage(kate(), 'en', SAVED);
    const ids = [...page.matchAll(/id="d-([\d-]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(['2026-12-21', '2026-12-23', '2026-12-11', '2026-12-10']);
    expect(page.indexOf('Planned ahead')).toBeLessThan(page.indexOf('id="d-2026-12-21"'));
  });

  it('has the header, goals and lists Iris drew', () => {
    const page = readablePage(kate(), 'en', SAVED);
    expect(page).toContain('December 10, 2026 to December 23, 2026. 4 days, 10 tasks, 1 goal, 1 memoir entry.');
    expect(page).toContain('Saved from timedrive on Sunday, December 20, 2026, at 12:00 PM.');
    expect(page).toContain('To load it back into timedrive: More, Import from a file, then choose this file.');
    const goal = between(page, 'id="g-spanish"', '</section>');
    expect(goal).toContain('Why: To travel on my own · By: May 19, 2027');
    expect(goal).toContain('Finish lesson 4<span class="sub">Dec 10</span>');
    expect(goal.indexOf('Finish lesson 4')).toBeLessThan(goal.indexOf('Watch a film'));
    const lists = page.slice(page.indexOf('id="lists"'));
    for (const s of ['Frogs', 'Call the bank', 'Inbox', 'Fix the bike', 'Daily tasks', 'Every day', 'Small joys', 'A long bath<span class="sub">enjoyed Dec 5</span>']) expect(lists).toContain(s);
  });

  it('is in Russian when the app is', () => {
    const page = readablePage(kate(), 'ru', SAVED);
    expect(page).toContain('<html lang="ru">');
    for (const s of ['Мои дни, цели и списки', 'С 10 декабря 2026 по 23 декабря 2026.', 'Сохранено из таймдрайва 20 декабря 2026 в 12:00.', 'откройте «Ещё», затем «Импортировать из файла»', 'Запланировано вперёд', 'пятница', '>Главное<', '>Лягушка<', '>Бифштекс<', 'Ежедневно: ', 'Зачем: ', 'Срок: 19 мая 2027', 'Текущая', 'Лягушки', 'Входящие', 'Ежедневные дела', 'Каждый день', 'Маленькие радости', 'получено 5 декабря', 'aria-label="не сделано"']) {
      expect(page).toContain(s);
    }
    expect(page).not.toMatch(/Planned|Saved from|Why:|Main</);
  });

  it('escapes every piece of the person\'s text, and a title cannot end the data block', () => {
    const data = emptyData();
    const nasty = 'Read </script><script>alert(1)</script> & <b>bold</b> "quoted" 🐸';
    data.tasks.push(task('x', { title: nasty, date: '2026-12-11' }));
    data.memoir.push({ id: 'm', date: '2026-12-11', text: '<img src=x onerror=alert(1)>', createdAt: T, updatedAt: T });
    data.elephants.push({ id: 'g"><b>', title: '<i>goal</i>', why: '</p>', status: 'active', createdAt: T, updatedAt: T });
    const page = readablePage(data, 'en', SAVED);
    expect(page).toContain('Read &lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; &lt;b&gt;bold&lt;/b&gt; &quot;quoted&quot; 🐸');
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(page).not.toContain('<b>');
    expect(page).not.toContain('<img');
    expect(page).not.toContain('<i>');
    // One script tag in all, and it is the data, which a browser never runs.
    expect(page.match(/<script/g)).toHaveLength(1);
    expect(page.match(/<\/script>/g)).toHaveLength(1);
    expect(page).toContain('<script type="application/json" id="timedrive-data">');
    expect(parseBackup(backupTextFrom(page)).data).toEqual(data);
  });

  it('asks nothing of the internet and runs nothing', () => {
    const page = readablePage(kate(), 'en', SAVED);
    expect(page).not.toMatch(/https?:|\/\/[a-z]|@import|url\(|<link|<img|<iframe|\son[a-z]+=/i);
    expect([...page.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual(['#days', '#goals', '#lists']);
    expect(page).toContain('@media print');
  });

  it('builds a page with no data that still loads back', () => {
    const page = readablePage(emptyData(), 'en', SAVED);
    expect(page).toContain('No days planned yet.');
    expect(page).toContain('0 days, 0 tasks, 0 goals, 0 memoir entries.');
    expect(page).not.toContain('id="goals"');
    expect(parseBackup(backupTextFrom(page)).data).toEqual(emptyData());
  });

  it('builds five years of data in reasonable time', () => {
    const d = emptyData();
    const start = '2022-01-01';
    d.elephants = Array.from({ length: 60 }, (_, i) => ({ id: `g${i}`, title: `Goal ${i}`, why: 'Because', status: 'active' as const, createdAt: T, updatedAt: T }));
    d.dailyItems = Array.from({ length: 12 }, (_, i) => ({ id: `i${i}`, title: `Habit ${i}`, weekdays: [1, 2, 3, 4, 5], active: true, order: i, createdAt: T, updatedAt: T }));
    for (let n = 0; n < 1826; n++) {
      const date = shiftDays(start, n);
      for (let k = 0; k < 8; k++) {
        const steak = k === 0 && n % 2 === 0;
        d.tasks.push(task(`t${n}_${k}`, { title: `Задача ${k} on ${date} 🐸`, date, doneAt: k % 3 ? `${date}T18:00:00.000Z` : undefined, kind: k === 1 ? 'rigid' : 'flexible', time: k === 1 ? '09:30' : undefined, ...(steak ? { tag: 'steak' as const, elephantId: `g${n % 60}` } : {}) }));
      }
      d.dayPlans.push({ id: date, date, mainTaskId: `t${n}_2`, frogId: `t${n}_3`, createdAt: T, updatedAt: T });
      d.memoir.push({ id: `m${n}`, date, text: `A good thing on ${date}, written in a sentence or two.`, createdAt: T, updatedAt: T });
      for (let k = 0; k < 7; k++) d.dailyChecks.push({ id: `i${k}_${date}`, dailyItemId: `i${k}`, date, createdAt: T, updatedAt: T });
    }
    const t0 = performance.now();
    const page = readablePage(d, 'en', SAVED);
    const ms = performance.now() - t0;
    const mb = new TextEncoder().encode(page).length / 1e6;
    console.log(`five years: ${d.tasks.length} tasks, ${ms.toFixed(0)} ms, ${mb.toFixed(1)} MB`);
    expect(ms).toBeLessThan(5000);
    expect(parseBackup(backupTextFrom(page)).data.tasks).toHaveLength(d.tasks.length);
  });
});

describe('backupTextFrom', () => {
  it('passes an old .json backup through as it is', () => {
    const json = '{"app":"timedrive","schemaVersion":1,"data":{}}';
    expect(backupTextFrom(json)).toBe(json);
    expect(backupTextFrom(`\uFEFF  ${json}`)).toBe(`\uFEFF  ${json}`);
  });

  it('refuses a web page that has no timedrive data in it', () => {
    expect(() => backupTextFrom('<!DOCTYPE html><html><body>Hello</body></html>')).toThrow(BackupError);
  });
});
