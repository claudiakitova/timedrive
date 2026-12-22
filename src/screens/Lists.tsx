import { useMemo, useState } from 'react';
import { create, update } from '../data/store';
import { LIST_PAGE, WEEK, daysSummary, inboxView, joysView, page, taskIndex, type JoyRow } from '../domain/lists';
import { alive, frogAgeDays, frogs } from '../domain/plan';
import type { AllData, DailyItem, Reward, Task } from '../domain/types';
import { useI18n } from '../i18n';
import { IconChevron, IconTrash } from '../ui/icons';
import { Card, Check, Empty, QuickAdd, Sheet } from '../ui/parts';
import { TaskRow } from '../ui/TaskRow';
import { useDelete, useToday } from '../ui/data';
import { TopBar } from '../ui/TopBar';
import { TaskEditor, type TaskDraft } from './TaskEditor';
import { chooseSlot, planMoves, plansByDate } from '../domain/day';
import { writeMove, writeSlots } from './moves';

export function Lists({ data }: { data: AllData }) {
  const { t, fmt } = useI18n();
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [dailyId, setDailyId] = useState<string | null>(null);
  const day = useToday();
  const del = useDelete();
  const frogPlan = data.dayPlans.find((p) => p.date === day && alive(p))?.frogId;

  // Each list walks the tasks once, and only when the data changes.
  const byId = useMemo(() => taskIndex(data.tasks), [data.tasks]);

  // A frog for today moves here and becomes today's frog the way the Plan
  // picker does it: it leaves its old day's slots and any other slot today.
  async function eatToday(f: Task) {
    const plans = plansByDate(data.dayPlans);
    if (f.date !== day) await writeMove(planMoves([{ task: f, to: day }], plans, byId, new Date().toISOString()), plans);
    await writeSlots(chooseSlot(plansByDate(data.dayPlans).get(day), day, 'frogId', f.id));
  }

  const frogList = useMemo(() => frogs(data.tasks), [data.tasks]);
  const inboxList = useMemo(() => inboxView(data.tasks), [data.tasks]);
  const dailyItems = useMemo(() => data.dailyItems.filter(alive).sort((a, b) => a.order - b.order), [data.dailyItems]);
  const dailyOpen = dailyItems.find((i) => i.id === dailyId);
  const joys = useMemo(() => joysView(data.rewards, byId, day), [data.rewards, byId, day]);

  // Long lists draw their first rows; the person can ask for the rest.
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const toggle = (key: string) => setShowAll((s) => ({ ...s, [key]: !s[key] }));
  const frogPage = page(frogList, Boolean(showAll.frogs));
  const inboxPage = page(inboxList, Boolean(showAll.inbox));
  const joyPage = page(joys.current, Boolean(showAll.joys));
  const earlierPage = page(joys.earlier, Boolean(showAll.earlier));

  const more = (key: string, hidden: number, total: number) =>
    hidden > 0 ? (
      <button type="button" className="lists-more" onClick={() => toggle(key)}>
        {t.showAll(total)}
      </button>
    ) : showAll[key] && total > LIST_PAGE ? (
      <button type="button" className="lists-more" onClick={() => toggle(key)}>
        {t.showFewer}
      </button>
    ) : null;

  const joyRow = ({ reward: r, afterTitle }: JoyRow) => (
    <div key={r.id} className={`row${r.claimedAt ? ' done' : ''}`}>
      <Check checked={Boolean(r.claimedAt)} onChange={(v) => void update<Reward>('rewards', r.id, { claimedAt: v ? new Date().toISOString() : undefined })} label={r.text} />
      <span className="row-main static">
        <span className="row-text">
          <span className="row-title">{r.text}</span>
          {afterTitle && <span className="row-sub">↳ {afterTitle}</span>}
        </span>
      </span>
      <button type="button" className="tool" aria-label={t.delete} onClick={() => void del('rewards', r.id, r.text)}><IconTrash /></button>
    </div>
  );

  const daysText = (weekdays: number[]) => {
    const s = daysSummary(weekdays);
    if (s.kind === 'days') return s.days.map((d) => t.dayShort[d]).join(', ');
    return { every: t.everyDay, weekdays: t.onWeekdays, weekends: t.onWeekends, none: t.noDays }[s.kind];
  };

  return (
    <>
      <TopBar center={<h1 className="topbar-title">{t.tabs.lists}</h1>} />
      <main className="screen">
        <Card title={t.frogs} hint={t.frogsHint}>
          {frogPage.shown.map((f) => (
            <div key={f.id} className="row-wrap lists-frog">
              <TaskRow task={f} onOpen={(task) => setDraft({ task })} extra={t.waiting(frogAgeDays(f, day))} />
              {frogPlan === f.id ? (
                <span className="lists-today is-chosen">{t.todaysFrog}</span>
              ) : (
                <button
                  type="button"
                  className="lists-today"
                  aria-label={t.eatToday(f.title)}
                  onClick={() => void eatToday(f)}
                >
                  <span>{t.eatTodayShort}</span>
                </button>
              )}
            </div>
          ))}
          {frogList.length === 0 && <Empty>{t.noFrogs}</Empty>}
          {more('frogs', frogPage.hidden, frogList.length)}
          <QuickAdd placeholder={t.frogPlaceholder} label={t.add} onAdd={(title) => void create<Task>('tasks', { title, kind: 'flexible', tag: 'frog' })} />
        </Card>

        <Card title={t.inbox} hint={t.inboxHint}>
          {inboxPage.shown.map(({ task, since }) => (
            <div key={task.id} className="row-wrap lists-inbox">
              <TaskRow task={task} onOpen={(x) => setDraft({ task: x })} extra={t.inboxSince(fmt(since, t.inboxSinceDate))} />
              <button type="button" className="lists-today" aria-label={t.inboxToday(task.title)} onClick={() => void update<Task>('tasks', task.id, { date: day })}>
                <span>{t.eatTodayShort}</span>
              </button>
            </div>
          ))}
          {more('inbox', inboxPage.hidden, inboxList.length)}
          <QuickAdd placeholder={t.inboxPlaceholder} label={t.add} onAdd={(title) => void create<Task>('tasks', { title, kind: 'flexible' })} />
        </Card>

        <Card title={t.dailyTasks} hint={t.dailyEditHint}>
          {dailyItems.map((item) => (
            <button key={item.id} type="button" className="row daily-row" onClick={() => setDailyId(item.id)}>
              <span className="row-text">
                <span className="row-title">{item.title}</span>
                <span className="row-sub">{item.active ? daysText(item.weekdays) : t.paused}</span>
              </span>
              <IconChevron className="row-chevron" aria-hidden="true" />
            </button>
          ))}
          <QuickAdd
            placeholder={t.dailyPlaceholder}
            label={t.add}
            onAdd={(title) => void create<DailyItem>('dailyItems', { title, weekdays: [0, 1, 2, 3, 4, 5, 6], active: true, order: dailyItems.length })}
          />
        </Card>

        <Card title={t.rewards} hint={t.rewardsHint}>
          {joyPage.shown.map(joyRow)}
          {more('joys', joyPage.hidden, joys.current.length)}
          {joys.earlier.length > 0 && (
            <button type="button" className="lists-more lists-earlier" aria-expanded={Boolean(showAll.earlierOpen)} onClick={() => toggle('earlierOpen')}>
              <IconChevron className={showAll.earlierOpen ? 'open' : undefined} />
              {t.joysEarlier(joys.earlier.length)}
            </button>
          )}
          {showAll.earlierOpen && earlierPage.shown.map(joyRow)}
          {showAll.earlierOpen && more('earlier', earlierPage.hidden, joys.earlier.length)}
          <QuickAdd placeholder={t.rewardPlaceholder} label={t.add} onAdd={(text) => void create<Reward>('rewards', { text })} />
        </Card>
      </main>
      <TaskEditor draft={draft} data={data} onClose={() => setDraft(null)} />
      <Sheet open={Boolean(dailyOpen)} onClose={() => setDailyId(null)} title={t.dailyTask}>
        {dailyOpen && <DailySheet key={dailyOpen.id} item={dailyOpen} onClose={() => setDailyId(null)} />}
      </Sheet>
    </>
  );
}

// One daily task: its name, its days, pause or resume, delete. Pausing keeps
// the ticks it already has (see dailyFor in plan.ts).
function DailySheet({ item, onClose }: { item: DailyItem; onClose: () => void }) {
  const { t } = useI18n();
  const del = useDelete();
  const set = (changes: Partial<DailyItem>) => void update<DailyItem>('dailyItems', item.id, changes);
  return (
    <>
      <div className="group">
        <input
          className="title-input"
          defaultValue={item.title}
          aria-label={t.dailyTask}
          onBlur={(e) => {
            const title = e.target.value.trim();
            if (title && title !== item.title) set({ title });
          }}
        />
        <div className="group-row column" role="group" aria-labelledby="daily-days">
          <span id="daily-days">{t.dailyDays}</span>
          <span className="daily-days">
            {WEEK.map((wd) => {
              const on = item.weekdays.includes(wd);
              return (
                <button
                  key={wd}
                  type="button"
                  aria-pressed={on}
                  className={on ? 'on' : ''}
                  onClick={() => set({ weekdays: on ? item.weekdays.filter((d) => d !== wd) : [...item.weekdays, wd].sort() })}
                >
                  {t.dayShort[wd]}
                </button>
              );
            })}
          </span>
        </div>
      </div>
      <button type="button" className="wide-btn" onClick={() => set({ active: !item.active })}>
        {item.active ? t.pause : t.resume}
      </button>
      <button
        type="button"
        className="wide-btn danger"
        onClick={() => {
          onClose();
          void del('dailyItems', item.id, item.title);
        }}
      >
        {t.deleteDaily}
      </button>
    </>
  );
}
