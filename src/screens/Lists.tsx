import { useMemo, useState } from 'react';
import { create, setHighlight, update } from '../data/store';
import { shiftDays } from '../domain/dates';
import { LIST_PAGE, joysView, page, taskIndex, type JoyRow } from '../domain/lists';
import { alive, frogAgeDays, frogs, inbox } from '../domain/plan';
import type { AllData, DailyItem, Reward, Task } from '../domain/types';
import { useI18n } from '../i18n';
import { IconChevron, IconTrash } from '../ui/icons';
import { Card, Check, Empty, QuickAdd } from '../ui/parts';
import { TaskRow } from '../ui/TaskRow';
import { useDelete, useToday } from '../ui/data';
import { TopBar } from '../ui/TopBar';
import { TaskEditor, type TaskDraft } from './TaskEditor';

// Monday first, as on the Plan screen.
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function Lists({ data }: { data: AllData }) {
  const { t, fmt } = useI18n();
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const day = useToday();
  const del = useDelete();
  const frogPlan = data.dayPlans.find((p) => p.date === day && alive(p))?.frogId;

  // Each list walks the tasks once, and only when the data changes.
  const byId = useMemo(() => taskIndex(data.tasks), [data.tasks]);
  const frogList = useMemo(() => frogs(data.tasks), [data.tasks]);
  const inboxList = useMemo(() => inbox(data.tasks), [data.tasks]);
  const dailyItems = useMemo(() => data.dailyItems.filter(alive).sort((a, b) => a.order - b.order), [data.dailyItems]);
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

  // 2026-11-29 was a Sunday (weekday 0); shifting it by wd gives that weekday.
  const weekdayName = (wd: number) => fmt(shiftDays('2026-11-29', wd), 'EEEEEE');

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
                  onClick={() => {
                    void update<Task>('tasks', f.id, { date: day });
                    void setHighlight(day, 'frogId', f.id);
                  }}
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
          {inboxPage.shown.map((task) => (
            <TaskRow key={task.id} task={task} onOpen={(x) => setDraft({ task: x })} />
          ))}
          {more('inbox', inboxPage.hidden, inboxList.length)}
          <QuickAdd placeholder={t.titlePlaceholder} label={t.add} onAdd={(title) => void create<Task>('tasks', { title, kind: 'flexible' })} />
        </Card>

        <Card title={t.dailyTasks} hint={t.dailyEditHint}>
          {dailyItems.map((item) => (
            <div key={item.id} className={`row daily-edit${item.active ? '' : ' done'}`}>
              <span className="row-text">
                <input
                  className="inline-input"
                  defaultValue={item.title}
                  aria-label={item.title}
                  onBlur={(e) => e.target.value.trim() && e.target.value !== item.title && void update<DailyItem>('dailyItems', item.id, { title: e.target.value.trim() })}
                />
                <span className="weekdays">
                  {WEEK.map((wd) => {
                    const on = item.weekdays.includes(wd);
                    return (
                      <button
                        key={wd}
                        type="button"
                        aria-pressed={on}
                        className={on ? 'on' : ''}
                        onClick={() =>
                          void update<DailyItem>('dailyItems', item.id, {
                            weekdays: on ? item.weekdays.filter((d) => d !== wd) : [...item.weekdays, wd].sort(),
                          })
                        }
                      >
                        {weekdayName(wd)}
                      </button>
                    );
                  })}
                </span>
              </span>
              <button type="button" className="tool" aria-label={t.delete} onClick={() => void del('dailyItems', item.id, item.title)}><IconTrash /></button>
            </div>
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
    </>
  );
}
