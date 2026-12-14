// Takes screenshots of every screen with made-up data, for the README and
// for checking layouts on small and large phones.
// Run after `npm run build` with `npx vite preview --port 4173` in another
// terminal: node scripts/screenshots.mjs [outDir] [lang]
import { chromium, devices } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const outDir = process.argv[2] ?? 'docs/screenshots';
const lang = process.argv[3] ?? 'en';
mkdirSync(outDir, { recursive: true });

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = (offset) => iso(new Date(Date.now() + offset * 86_400_000));
const ts = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString();
let n = 0;
const rec = (fields, created = -1) => ({ id: `s${++n}`, createdAt: ts(created), updatedAt: ts(created), ...fields });

const ru = lang === 'ru';
const L = (en, r) => (ru ? r : en);
const tasks = [
  rec({ title: L('Marketing team meeting', 'Совещание отдела маркетинга'), notes: L('Work', 'Работа'), kind: 'rigid', date: day(0), time: '10:00', durationMin: 60 }),
  rec({ title: L('Project call', 'Созвон по проекту'), notes: L('Work', 'Работа'), kind: 'rigid', date: day(0), time: '14:00', durationMin: 90 }),
  rec({ title: L('Dinner with partners', 'Деловой ужин с партнёрами'), kind: 'rigid', date: day(1), time: '19:00', durationMin: 120 }),
  rec({ title: L('Buy a phone with a good camera', 'Купить смартфон с камерой'), kind: 'flexible', date: day(0), deadline: day(2) }),
  rec({ title: L('Go for a run', 'Пробежка'), kind: 'flexible', date: day(0), doneAt: ts(0) }),
  rec({ title: L('Call the insurance company', 'Позвонить в страховую'), kind: 'flexible', tag: 'frog', date: day(0) }, -9),
  rec({ title: L('Sort out the receipts', 'Разобрать чеки'), kind: 'flexible', tag: 'frog' }, -4),
  rec({ title: L('Fix the leaking tap', 'Починить кран'), kind: 'flexible', tag: 'frog' }, -1),
  rec({ title: L('Book a Spanish tutor', 'Найти репетитора по испанскому'), kind: 'flexible', tag: 'steak', elephantId: 'e1', order: 0, doneAt: ts(-2) }),
  rec({ title: L('Finish lesson 3', 'Пройти урок 3'), kind: 'flexible', tag: 'steak', elephantId: 'e1', order: 1, date: day(0) }),
  rec({ title: L('Watch a film without subtitles', 'Посмотреть фильм без субтитров'), kind: 'flexible', tag: 'steak', elephantId: 'e1', order: 2 }),
  rec({ title: L('Write the first chapter', 'Написать первую главу'), kind: 'flexible', tag: 'steak', elephantId: 'e2', order: 0 }),
  rec({ title: L('Renew the passport', 'Продлить паспорт'), kind: 'flexible' }),
];
const main = tasks[3];
const data = {
  tasks,
  elephants: [
    rec({ id: 'e1', title: L('Speak Spanish', 'Заговорить по-испански'), why: L('To travel on my own', 'Чтобы путешествовать самостоятельно'), targetDate: day(180), status: 'active' }),
    rec({ id: 'e2', title: L('Write a book', 'Написать книгу'), status: 'active' }),
    rec({ id: 'e3', title: L('Calligraphy course', 'Курс каллиграфии'), status: 'done' }),
  ],
  dailyItems: [
    rec({ title: L('Read for 20 minutes', '20 минут чтения'), weekdays: [0, 1, 2, 3, 4, 5, 6], active: true, order: 0 }),
    rec({ title: L('Stretch', 'Зарядка'), weekdays: [0, 1, 2, 3, 4, 5, 6], active: true, order: 1 }),
    rec({ title: L('Water the plants', 'Полить цветы'), weekdays: [0, 1, 2, 3, 4, 5, 6], active: true, order: 2 }),
  ],
  dailyChecks: [],
  dayPlans: [rec({ id: day(0), date: day(0), mainTaskId: main.id, frogId: tasks[5].id, mainSteakId: tasks[9].id })],
  memoir: [
    rec({ date: day(-1), text: L('Gave a talk at the conference. People came up afterwards with questions.', 'Выступила на конференции, после доклада подходили с вопросами.') }),
    rec({ date: day(-3), text: L('Went to the theatre, loved the set design and the music.', 'Сходили в театр, понравились декорации и музыка.') }),
    rec({ date: day(-8), text: L('Finished the calligraphy course.', 'Закончила курс каллиграфии.') }),
  ],
  rewards: [rec({ text: L('Coffee at the new place', 'Кофе в новом месте'), afterTaskId: tasks[5].id })],
};
data.dailyChecks.push(rec({ id: `${data.dailyItems[1].id}_${day(0)}`, dailyItemId: data.dailyItems[1].id, date: day(0) }));

const file = join(tmpdir(), 'timedrive-sample.json');
writeFileSync(file, JSON.stringify({ app: 'timedrive', schemaVersion: 1, exportedAt: ts(0), data }));

const browser = await chromium.launch();
for (const [label, device] of [['se', devices['iPhone SE']], ['promax', devices['iPhone 15 Pro Max']]]) {
  const ctx = await browser.newContext({ ...device, colorScheme: 'light' });
  await ctx.addInitScript((l) => localStorage.setItem('timedrive.lang', l), lang);
  const page = await ctx.newPage();
  await page.goto('http://localhost:4173/');
  await page.locator('.screen-bar .bar-btn').last().click();
  await page.locator('.tabbar button').nth(4).click();
  await page.getByTestId('import-file').setInputFiles(file);
  await page.waitForTimeout(4200); // let the import toast fade
  const shot = async (name) => {
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(outDir, `${lang}-${label}-${name}.png`) });
  };
  const tab = (i) => page.locator('.tabbar button').nth(i).click();
  await tab(1); await shot('plan');
  await page.locator('.seg-dark button').nth(1).click(); await shot('week');
  await tab(0); await shot('goals');
  await page.locator('.card .row-main').first().click(); await shot('elephant');
  await page.keyboard.press('Escape');
  await tab(2); await shot('lists');
  await tab(3); await shot('memoir');
  await tab(4); await shot('more');
  await tab(1); await page.locator('.seg-dark button').first().click();
  await page.locator('.topbar .icon-btn').last().click(); await shot('editor');
  await ctx.close();
}
await browser.close();
console.log('screenshots in', outDir);
