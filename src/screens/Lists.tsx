import { useMemo, useState } from 'react';
import { create, remove, setHighlight, update } from '../data/store';
import { shiftDays, today } from '../domain/dates';
import { taskIndex } from '../domain/lists';
import { alive, frogAgeDays, frogs, inbox } from '../domain/plan';
import type { AllData, DailyItem, Reward, Task } from '../domain/types';
import { useI18n } from '../i18n';
import { IconTrash } from '../ui/icons';
import { Card, Check, Empty, QuickAdd } from '../ui/parts';
import { TaskRow } from '../ui/TaskRow';
import { TopBar } from '../ui/TopBar';
import { TaskEditor, type TaskDraft } from './TaskEditor';

// Monday first, as on the Plan screen.
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function Lists({ data }: { data: AllData }) {
  const { t, fmt } = useI18n();
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const day = today();
  const frogPlan = data.dayPlans.find((p) => p.date === day && alive(p))?.frogId;

  // Each list walks the tasks once, and only when the data changes.
  const byId = useMemo(() => taskIndex(data.tasks), [data.tasks]);
  const frogList = useMemo(() => frogs(data.tasks), [data.tasks]);
  const inboxList = useMemo(() => inbox(data.tasks), [data.tasks]);
  const dailyItems = useMemo(() => data.dailyItems.filter(alive).sort((a, b) => a.order - b.order), [data.dailyItems]);
  const rewards = useMemo(
    () => data.rewards.filter(alive).sort((a, b) => Number(Boolean(a.claimedAt)) - Number(Boolean(b.claimedAt)) || a.createdAt.localeCompare(b.createdAt)),
    [data.rewards],
  );

  // 2026-11-29 was a Sunday (weekday 0); shifting it by wd gives that weekday.
  const weekdayName = (wd: number) => fmt(shiftDays('2026-11-29', wd), 'EEEEEE');

  return (
    <>
      <TopBar center={<h1 className="topbar-title">{t.tabs.lists}</h1>} />
      <main className="screen">
        <Card title={t.frogs} hint={t.frogsHint}>
          {frogList.map((f) => (
            <div key={f.id} className="row-wrap">
              <TaskRow task={f} onOpen={(task) => setDraft({ task })} extra={t.waiting(frogAgeDays(f, day))} />
              {frogPlan !== f.id && (
                <button
                  type="button"
                  className="pill small inset"
                  onClick={() => {
                    void update<Task>('tasks', f.id, { date: day });
                    void setHighlight(day, 'frogId', f.id);
                  }}
                >
                  {t.eatToday}
                </button>
              )}
            </div>
          ))}
          {frogList.length === 0 && <Empty>{t.noFrogs}</Empty>}
          <QuickAdd placeholder={t.frogPlaceholder} label={t.add} onAdd={(title) => void create<Task>('tasks', { title, kind: 'flexible', tag: 'frog' })} />
        </Card>

        <Card title={t.inbox} hint={t.inboxHint}>
          {inboxList.map((task) => (
            <TaskRow key={task.id} task={task} onOpen={(x) => setDraft({ task: x })} />
          ))}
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
              <button type="button" className="tool" aria-label={t.delete} onClick={() => void remove('dailyItems', item.id)}><IconTrash /></button>
            </div>
          ))}
          <QuickAdd
            placeholder={t.dailyPlaceholder}
            label={t.add}
            onAdd={(title) => void create<DailyItem>('dailyItems', { title, weekdays: [0, 1, 2, 3, 4, 5, 6], active: true, order: dailyItems.length })}
          />
        </Card>

        <Card title={t.rewards} hint={t.rewardsHint}>
          {rewards.map((r) => {
            const task = r.afterTaskId ? byId.get(r.afterTaskId) : undefined;
            return (
              <div key={r.id} className={`row${r.claimedAt ? ' done' : ''}`}>
                <Check checked={Boolean(r.claimedAt)} onChange={(v) => void update<Reward>('rewards', r.id, { claimedAt: v ? new Date().toISOString() : undefined })} label={r.text} />
                <span className="row-main static">
                  <span className="row-text">
                    <span className="row-title">{r.text}</span>
                    {task && <span className="row-sub">↳ {task.title}</span>}
                  </span>
                </span>
                <button type="button" className="tool" aria-label={t.delete} onClick={() => void remove('rewards', r.id)}><IconTrash /></button>
              </div>
            );
          })}
          <QuickAdd placeholder={t.rewardPlaceholder} label={t.add} onAdd={(text) => void create<Reward>('rewards', { text })} />
        </Card>
      </main>
      <TaskEditor draft={draft} data={data} onClose={() => setDraft(null)} />
    </>
  );
}
