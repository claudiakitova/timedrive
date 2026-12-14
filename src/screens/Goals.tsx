import { useEffect, useMemo, useRef, useState } from 'react';
import { create, remove, reorder, setHighlight, update } from '../data/store';
import { today } from '../domain/dates';
import { dayPlanFor, goalsByStatus, readyToFinish, steakSlotIsEmpty, steaksByElephant, summarize, type GoalSummary } from '../domain/goals';
import { isDone } from '../domain/plan';
import type { AllData, Elephant, ElephantStatus, Task } from '../domain/types';
import { useI18n } from '../i18n';
import { useTick, useToday } from '../ui/data';
import { IconDown, IconPlus, IconTrash, IconUp } from '../ui/icons';
import { Check, Empty, QuickAdd, Segmented, Sheet } from '../ui/parts';
import { TopBar } from '../ui/TopBar';

export function Goals({ data }: { data: AllData }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'current' | 'reached'>('current');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showDropped, setShowDropped] = useState(false);

  const day = useToday();
  const lists = useMemo(() => goalsByStatus(data.elephants), [data.elephants]);
  const steaksOfGoal = useMemo(() => steaksByElephant(data.tasks), [data.tasks]);
  const dayPlan = dayPlanFor(data.dayPlans, day);
  const list = tab === 'current' ? lists.active : lists.done;
  const opened = data.elephants.find((e) => e.id === openId);

  const row = (e: Elephant, withNext: boolean) => (
    <GoalRow
      key={e.id}
      goal={e}
      summary={summarize(steaksOfGoal.get(e.id) ?? [], day, dayPlan)}
      withNext={withNext}
      onOpen={() => setOpenId(e.id)}
      onDoToday={(s) => void doToday(s, data, day)}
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
          <button type="button" className="icon-btn" aria-label={t.newElephant} onClick={() => setAdding(true)}>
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
        }}
      />
      <Sheet open={Boolean(opened)} onClose={() => setOpenId(null)} title={t.elephant}>
        {opened && <ElephantDetail key={opened.id} elephant={opened} steaks={steaksOfGoal.get(opened.id) ?? []} data={data} onClose={() => setOpenId(null)} />}
      </Sheet>
    </>
  );
}

// One goal: its name, how far along it is, and, for current goals, the next
// step with a way to put it on today.
function GoalRow({
  goal,
  summary: p,
  withNext,
  onOpen,
  onDoToday,
}: {
  goal: Elephant;
  summary: GoalSummary;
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
    <Sheet open={open} onClose={onClose} title={t.newElephant}>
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

// "Do today": put the steak on today, and make it the steak of the day when
// no steak is chosen for today yet. A chosen one is never replaced.
async function doToday(steak: Task, data: AllData, day = today()) {
  if (steak.date !== day) await update<Task>('tasks', steak.id, { date: day });
  if (steakSlotIsEmpty(dayPlanFor(data.dayPlans, day), data.tasks)) await setHighlight(day, 'mainSteakId', steak.id);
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

function ElephantDetail({ elephant, steaks, data, onClose }: { elephant: Elephant; steaks: Task[]; data: AllData; onClose: () => void }) {
  const { t, fmt } = useI18n();
  const tick = useTick();
  const day = useToday();
  const p = summarize(steaks, day);
  const titleField = useCommit(elephant.title, (v) => v.trim() && void update<Elephant>('elephants', elephant.id, { title: v.trim() }));
  const whyField = useCommit(elephant.why ?? '', (v) => void update<Elephant>('elephants', elephant.id, { why: v.trim() || undefined }));
  const dateField = useCommit(elephant.targetDate ?? '', (v) => void update<Elephant>('elephants', elephant.id, { targetDate: v || undefined }));

  // Finishing or dropping a whole goal is never one tap: the person says it
  // twice, in plain words, unless the app itself asked because the last steak
  // is done.
  const [confirm, setConfirm] = useState<'done' | 'dropped' | null>(null);
  const finish = readyToFinish(elephant, steaks);
  const setStatus = async (status: ElephantStatus) => {
    await update<Elephant>('elephants', elephant.id, { status });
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
        {steaks.map((s, i) => (
          <div key={s.id} className={`row${isDone(s) ? ' done' : ''}`}>
            <Check checked={isDone(s)} onChange={(v) => void tick(s, v)} label={s.title} />
            <span className="row-main static">
              <span className="row-text">
                <span className="row-title">{s.title}</span>
                {s.date && <span className="row-sub">{t.scheduledFor(fmt(s.date, t.dates.short))}</span>}
                {!isDone(s) && s.date !== day && (
                  <button type="button" className="pill small start" onClick={() => void doToday(s, data, day)}>
                    {t.sendToday}
                  </button>
                )}
              </span>
            </span>
            <span className="row-tools">
              <button type="button" className="tool" aria-label={t.moveUp} disabled={i === 0} onClick={() => void reorder(steaks, i, i - 1)}><IconUp /></button>
              <button type="button" className="tool" aria-label={t.moveDown} disabled={i === steaks.length - 1} onClick={() => void reorder(steaks, i, i + 1)}><IconDown /></button>
              <button type="button" className="tool" aria-label={t.delete} onClick={() => void remove('tasks', s.id)}><IconTrash /></button>
            </span>
          </div>
        ))}
        <QuickAdd
          placeholder={t.steakPlaceholder}
          label={t.add}
          onAdd={(title) =>
            void create<Task>('tasks', { title, kind: 'flexible', tag: 'steak', elephantId: elephant.id, order: steaks.length })
          }
        />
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
            <button type="button" className="wide-btn primary" onClick={() => setConfirm('done')}>{t.markReached}</button>
          )}
          <button type="button" className="wide-btn danger" onClick={() => setConfirm('dropped')}>{t.dropElephant}</button>
        </>
      )}
    </>
  );
}
