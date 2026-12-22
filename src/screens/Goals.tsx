import { useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../data/db';
import { create, reorder, setHighlight, update } from '../data/store';
import { shiftDays, timestampToDate } from '../domain/dates';
import { canSchedule, dayPlanFor, goalsByStatus, nextStepOrder, putOnDay, reachedOn, readyToFinish, slotsToClear, steaksByElephant, summarize, type GoalSummary } from '../domain/goals';
import { isDone } from '../domain/plan';
import type { AllData, Elephant, ElephantStatus, ISODate, Task } from '../domain/types';
import { useI18n } from '../i18n';
import { useDelete, useTick, useToday } from '../ui/data';
import { IconPlus } from '../ui/icons';
import { Check, Empty, QuickAdd, Segmented, Sheet } from '../ui/parts';
import { TopBar } from '../ui/TopBar';

export function Goals({ data }: { data: AllData }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'current' | 'reached'>('current');
  const [openId, setOpenId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null); // a goal just made: ask for its first step
  const [adding, setAdding] = useState(false);
  const [showDropped, setShowDropped] = useState(false);

  const day = useToday();
  const lists = useMemo(() => goalsByStatus(data.elephants), [data.elephants]);
  const steaksOfGoal = useMemo(() => steaksByElephant(data.tasks), [data.tasks]);
  const dayPlan = dayPlanFor(data.dayPlans, day);
  const list = tab === 'current' ? lists.active : lists.done;
  const opened = data.elephants.find((e) => e.id === openId);
  const close = () => {
    setOpenId(null);
    setFreshId(null);
  };

  const row = (e: Elephant, withNext: boolean) => (
    <GoalRow
      key={e.id}
      goal={e}
      summary={summarize(steaksOfGoal.get(e.id) ?? [], day, dayPlan)}
      reached={e.status === 'done' ? reachedOn(steaksOfGoal.get(e.id) ?? []) : undefined}
      withNext={withNext}
      onOpen={() => setOpenId(e.id)}
      onDoToday={(s) => void putOn(s, e, day, data, day)}
    />
  );

  return (
    <>
      <TopBar
        center={
          <Segmented
            label={t.tabs.goals}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'current', label: t.goalsCurrent },
              { value: 'reached', label: t.goalsReached },
            ]}
          />
        }
        right={
          <button type="button" className="icon-btn" aria-label={t.newGoal} onClick={() => setAdding(true)}>
            <IconPlus />
          </button>
        }
      />
      <main className="screen">
        <section className="card">
          {list.map((e) => row(e, tab === 'current'))}
          {list.length === 0 && <Empty>{tab === 'current' ? t.noElephants : t.noReached}</Empty>}
        </section>
        {tab === 'reached' && lists.dropped.length > 0 && (
          <>
            <button
              type="button"
              className="link-btn goal-dropped-toggle"
              aria-expanded={showDropped}
              aria-controls="goals-dropped"
              onClick={() => setShowDropped((v) => !v)}
            >
              {t.goalsDroppedCount(lists.dropped.length)}
            </button>
            {showDropped && (
              <section className="card" id="goals-dropped" aria-label={t.goalsDropped}>
                <p className="card-hint">{t.goalsDroppedHint}</p>
                {lists.dropped.map((e) => row(e, false))}
              </section>
            )}
          </>
        )}
      </main>

      <NewElephant
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(id) => {
          setAdding(false);
          setOpenId(id);
          setFreshId(id);
        }}
      />
      <Sheet
        open={Boolean(opened)}
        onClose={close}
        title={opened?.title ?? ''}
        className="goal-sheet"
        left={<span />}
        right={<button type="button" className="bar-btn primary" onClick={close}>{t.done}</button>}
      >
        {opened && <ElephantDetail key={opened.id} elephant={opened} steaks={steaksOfGoal.get(opened.id) ?? []} data={data} fresh={opened.id === freshId} onClose={close} />}
      </Sheet>
    </>
  );
}

// One goal: its name, how far along it is, and, for current goals, the next
// step with a way to put it on today.
function GoalRow({
  goal,
  summary: p,
  reached,
  withNext,
  onOpen,
  onDoToday,
}: {
  goal: Elephant;
  summary: GoalSummary;
  reached?: ISODate;
  withNext: boolean;
  onOpen: () => void;
  onDoToday: (steak: Task) => void;
}) {
  const { t, fmt } = useI18n();
  const next = p.next;
  return (
    <div className="row-wrap">
      <button type="button" className="row goal-row" onClick={onOpen}>
        <span className="row-text">
          <span className="row-title">{goal.title}</span>
          {reached && <span className="row-sub">{t.goalReachedOn(fmt(reached, t.goalReachedDate))}</span>}
          {p.total > 0 && (
            <span className="progress">
              <span className="bar" aria-hidden="true"><span style={{ width: `${(100 * p.done) / p.total}%` }} /></span>
              <span className="row-sub">{t.progress(p.done, p.total)}</span>
            </span>
          )}
        </span>
        {goal.targetDate && <span className="row-when">{fmt(goal.targetDate, t.dates.shortYear)}</span>}
      </button>
      {withNext && (
        <div className="goal-next">
          {next.kind === 'next' && (
            <>
              <span className="goal-next-text">{t.goalNext(next.steak.title)}</span>
              <button type="button" className="pill goal-do" aria-label={t.goalDoTodayNamed(next.steak.title)} onClick={() => onDoToday(next.steak)}>
                {t.sendToday}
              </button>
            </>
          )}
          {next.kind === 'today' && <span className="goal-next-text on-today">{t.goalToday(next.steak.title)}</span>}
          {next.kind === 'steakOfDay' && <span className="goal-next-text on-today">{t.goalSteakOfDay(next.steak.title)}</span>}
          {next.kind === 'none' && (
            <button type="button" className="link-btn goal-link" aria-label={t.goalAddNextNamed(goal.title)} onClick={onOpen}>
              {t.goalAddNext}
            </button>
          )}
          {next.kind === 'allDone' && (
            <>
              <span className="goal-next-text">{t.goalAllDone}</span>
              <button type="button" className="link-btn goal-link" aria-label={t.goalFinishOrAddNamed(goal.title)} onClick={onOpen}>
                {t.goalFinishOrAdd}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function NewElephant({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const [why, setWhy] = useState('');
  const [target, setTarget] = useState('');
  async function save() {
    if (!title.trim()) return;
    const e = await create<Elephant>('elephants', {
      title: title.trim(),
      why: why.trim() || undefined,
      targetDate: target || undefined,
      status: 'active',
    });
    setTitle('');
    setWhy('');
    setTarget('');
    onCreated(e.id);
  }
  return (
    <Sheet open={open} onClose={onClose} title={t.newGoal}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="group">
          <input className="title-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.elephantTitle} aria-label={t.elephantTitle} autoFocus />
          <label className="group-row column">
            <span>{t.elephantWhy}</span>
            <textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={2} />
          </label>
          <label className="group-row between">
            <span>{t.targetDate}</span>
            <input type="date" value={target} onChange={(e) => setTarget(e.target.value)} aria-label={t.targetDate} />
          </label>
        </div>
        <button type="submit" className="wide-btn primary" disabled={!title.trim()}>{t.save}</button>
      </form>
    </Sheet>
  );
}

// "Do today" or "Tomorrow": put the step on that day, and make it that day's
// steak when no steak is chosen there yet. A chosen one is never replaced.
// Only steps of a current goal, and only undone ones (see putOnDay).
async function putOn(step: Task, goal: Elephant, target: ISODate, data: AllData, day: ISODate) {
  if (!canSchedule(goal) || isDone(step)) return;
  const { fill, clear } = putOnDay(step, target, day, data.dayPlans, data.tasks);
  if (step.date !== target) await update<Task>('tasks', step.id, { date: target });
  for (const d of clear) await setHighlight(d, 'mainSteakId', undefined);
  if (fill) await setHighlight(target, 'mainSteakId', step.id);
}

// A new step goes after the goal's steps as stored (read in the same
// transaction), so two quick adds never share a place.
async function addStep(goalId: string, title: string) {
  await db.transaction('rw', db.tasks, async () => {
    const order = nextStepOrder(await db.tasks.where('elephantId').equals(goalId).toArray());
    await create<Task>('tasks', { title, kind: 'flexible', tag: 'steak', elephantId: goalId, order });
  });
}

// A text or date field that saves once, when the person is done with it: on
// blur, or when the sheet closes while it still has focus. Saving on every
// change wrote a whole record (and a whole copy toward Google Drive) per
// keystroke, and half-typed dates such as 0002-06-11 along the way.
function useCommit(initial: string, save: (value: string) => void) {
  const value = useRef(initial);
  const saved = useRef(initial);
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  const commit = () => {
    if (value.current === saved.current) return;
    saved.current = value.current;
    saveRef.current(value.current);
  };
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  useEffect(() => () => commitRef.current(), []);
  return {
    onChange: (e: { target: { value: string } }) => {
      value.current = e.target.value;
    },
    onBlur: commit,
  };
}

function ElephantDetail({ elephant, steaks, data, fresh, onClose }: { elephant: Elephant; steaks: Task[]; data: AllData; fresh: boolean; onClose: () => void }) {
  const { t, fmt } = useI18n();
  const tick = useTick();
  const day = useToday();
  const p = summarize(steaks, day);
  // "Do today" sits on the next step only, and not at all once some step of
  // this goal is already on today (the same rule as the goal's row).
  const nextId = p.next.kind === 'next' ? p.next.steak.id : undefined;
  const [stepId, setStepId] = useState<string | null>(null);
  const stepIndex = steaks.findIndex((s) => s.id === stepId);

  // Right after a goal is made, the step field has the focus and asks for
  // the very first step: a goal without a next step is the one that dies.
  // Focused after the sheet opens (the sheet's own opening moves focus).
  const addRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!fresh) return;
    const timer = window.setTimeout(() => addRef.current?.querySelector('input')?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [fresh]);
  // The question is the field's description too, for VoiceOver.
  const empty = steaks.length === 0;
  useEffect(() => {
    const input = addRef.current?.querySelector('input');
    if (empty) input?.setAttribute('aria-describedby', 'goal-first-step');
    else input?.removeAttribute('aria-describedby');
  }, [empty]);
  const titleField = useCommit(elephant.title, (v) => v.trim() && void update<Elephant>('elephants', elephant.id, { title: v.trim() }));
  const whyField = useCommit(elephant.why ?? '', (v) => void update<Elephant>('elephants', elephant.id, { why: v.trim() || undefined }));
  const dateField = useCommit(elephant.targetDate ?? '', (v) => void update<Elephant>('elephants', elephant.id, { targetDate: v || undefined }));

  // Finishing or dropping a whole goal is never one tap: the person says it
  // twice, in plain words, unless the app itself asked because the last steak
  // is done.
  const [confirm, setConfirm] = useState<'done' | 'dropped' | null>(null);
  const finish = readyToFinish(elephant, steaks);
  // A goal that stops being current gives back the steak slots its undone
  // steps hold from today on, so no day asks to eat a step of a goal that
  // is over.
  const setStatus = async (status: ElephantStatus) => {
    await update<Elephant>('elephants', elephant.id, { status });
    if (status !== 'active') for (const d of slotsToClear(steaks, data.dayPlans, day)) await setHighlight(d, 'mainSteakId', undefined);
    onClose();
  };

  return (
    <>
      <div className="group">
        <input
          className="title-input"
          defaultValue={elephant.title}
          aria-label={t.elephantTitle}
          {...titleField}
        />
        <label className="group-row column">
          <span>{t.elephantWhy}</span>
          <textarea
            defaultValue={elephant.why ?? ''}
            rows={2}
            {...whyField}
          />
        </label>
        <label className="group-row between">
          <span>{t.targetDate}</span>
          <input
            type="date"
            defaultValue={elephant.targetDate ?? ''}
            aria-label={t.targetDate}
            {...dateField}
          />
        </label>
      </div>

      <section className="card">
        <header className="card-head">
          <h2>{t.steaks}</h2>
          {p.total > 0 && <span className="muted">{t.progress(p.done, p.total)}</span>}
        </header>
        {steaks.map((s) => (
          <div key={s.id} className={`row goal-step${isDone(s) ? ' done' : ''}`}>
            <Check checked={isDone(s)} onChange={(v) => void tick(s, v)} label={s.title} />
            <span className="row-text">
              <button type="button" className="goal-step-open" aria-haspopup="dialog" onClick={() => setStepId(s.id)}>
                <span className="row-title">{s.title}</span>
                {s.doneAt ? (
                  <span className="row-sub">{t.doneOnDate(fmt(timestampToDate(s.doneAt), t.dates.short))}</span>
                ) : (
                  s.date && <span className="row-sub">{t.scheduledFor(fmt(s.date, t.dates.short))}</span>
                )}
              </button>
              {s.id === nextId && s.date !== day && canSchedule(elephant) && (
                <button type="button" className="pill small start" aria-label={t.goalDoTodayNamed(s.title)} onClick={() => void putOn(s, elephant, day, data, day)}>
                  {t.sendToday}
                </button>
              )}
            </span>
          </div>
        ))}
        {steaks.length === 0 && <p className="card-hint" id="goal-first-step">{t.goalFirstStep}</p>}
        <div ref={addRef}>
          <QuickAdd
            placeholder={t.steakPlaceholder}
            label={t.add}
            onAdd={(title) =>
              void addStep(elephant.id, title)
            }
          />
        </div>
      </section>

      {elephant.status !== 'active' ? (
        <button type="button" className="wide-btn" onClick={() => void setStatus('active')}>{t.markActive}</button>
      ) : confirm ? (
        <div className="goal-confirm" role="group" aria-labelledby="goal-confirm-q">
          <p id="goal-confirm-q">{confirm === 'done' ? t.confirmReached(elephant.title) : t.confirmDrop(elephant.title)}</p>
          <button
            type="button"
            className={`wide-btn ${confirm === 'done' ? 'primary' : 'danger'}`}
            onClick={() => void setStatus(confirm)}
          >
            {confirm === 'done' ? t.confirmReachedYes : t.confirmDropYes}
          </button>
          <button type="button" className="wide-btn" onClick={() => setConfirm(null)} autoFocus>{t.cancel}</button>
        </div>
      ) : (
        <>
          {finish ? (
            <div className="goal-confirm" role="group" aria-labelledby="goal-finish-q">
              <p id="goal-finish-q">{t.goalAllDone}</p>
              <button type="button" className="wide-btn primary" onClick={() => void setStatus('done')}>{t.markReached}</button>
            </div>
          ) : (
            <button type="button" className="link-btn goal-quiet" onClick={() => setConfirm('done')}>{t.markReached}</button>
          )}
          <button type="button" className="wide-btn danger" onClick={() => setConfirm('dropped')}>{t.dropElephant}</button>
        </>
      )}

      <Sheet open={stepIndex >= 0} onClose={() => setStepId(null)} title={t.goalStep}>
        {stepIndex >= 0 && (
          <StepSheet
            key={steaks[stepIndex].id}
            steps={steaks}
            index={stepIndex}
            goal={elephant}
            data={data}
            onClose={() => setStepId(null)}
          />
        )}
      </Sheet>
    </>
  );
}

// One step of a goal: its name, which day it goes on, where it sits in the
// list, and delete. The list itself stays plain (checkbox and the full name),
// so a step's name always has the whole row to wrap in.
function StepSheet({ steps, index, goal, data, onClose }: { steps: Task[]; index: number; goal: Elephant; data: AllData; onClose: () => void }) {
  const { t } = useI18n();
  const del = useDelete();
  const day = useToday();
  const tomorrow = shiftDays(day, 1);
  const step = steps[index];
  const name = useCommit(step.title, (v) => v.trim() && void update<Task>('tasks', step.id, { title: v.trim() }));
  const schedulable = canSchedule(goal) && !isDone(step);
  return (
    <>
      <div className="group">
        <input className="title-input" defaultValue={step.title} aria-label={t.goalStepName} enterKeyHint="done" {...name} />
      </div>
      {schedulable && (
        <div className="goal-pair">
          <button type="button" className="wide-btn" aria-pressed={step.date === day} onClick={() => void putOn(step, goal, day, data, day).then(onClose)}>
            {t.today}
          </button>
          <button type="button" className="wide-btn" aria-pressed={step.date === tomorrow} onClick={() => void putOn(step, goal, tomorrow, data, day).then(onClose)}>
            {t.goalTomorrow}
          </button>
        </div>
      )}
      <div className="goal-pair">
        <button type="button" className="wide-btn" disabled={index === 0} onClick={() => void reorder(steps, index, index - 1)}>{t.moveUp}</button>
        <button type="button" className="wide-btn" disabled={index === steps.length - 1} onClick={() => void reorder(steps, index, index + 1)}>{t.moveDown}</button>
      </div>
      <button
        type="button"
        className="wide-btn danger"
        onClick={() => {
          onClose();
          void del('tasks', step.id, step.title);
        }}
      >
        {t.delete}
      </button>
    </>
  );
}
