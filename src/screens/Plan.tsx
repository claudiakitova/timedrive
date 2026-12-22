import { useEffect, useMemo, useRef, useState } from 'react';
import { create, setHighlight, takeSnapshot, toggleDaily } from '../data/store';
import { shiftDays, today as todayOf, weekOf } from '../domain/dates';
import {
  alive,
  dailyFor,
  frogAgeDays,
  frogs,
  highlights,
  inbox,
  isDone,
  leftBehind,
  tasksForDays,
  tipIndexFor,
} from '../domain/plan';
import type { AllData, ISODate, MemoirEntry, Task } from '../domain/types';
import { useI18n } from '../i18n';
import { tips } from '../i18n/tips';
import { useDelete, useTick, useToast } from '../ui/data';
import { Badge, IconCalendar, IconCheck, IconLeft, IconPlus, IconRight } from '../ui/icons';
import { Card, Check, Segmented, Sheet } from '../ui/parts';
import { TagMark, TaskRow } from '../ui/TaskRow';
import { byId, chooseSlot, chosenIds, closeTheDay, doneOn, FIRST_ROWS, draftFor, draftRecord, EVENING_DRAFT_KEY, eveningDayOf, followToday, mainChoices, newestFirst, planMoves, plansByDate, steakChoices, steaksForDay, TAKE_AT_MOST, toggleTake, whereTheyWait } from '../domain/day';
import { undoMove, writeMove, writeSlots } from './moves';
import { WeekEventCard } from './WeekEvent';
import { TopBar } from '../ui/TopBar';
import { TaskEditor, type TaskDraft } from './TaskEditor';

// Close the day shows this many rows (and tomorrow's choices) until asked for all.
const CLOSE_ROWS = 6;

type Slot = 'main' | 'frog' | 'steak';
const slotField = { main: 'mainTaskId', frog: 'frogId', steak: 'mainSteakId' } as const;
const slotsList = [{ slot: 'main' }, { slot: 'frog' }, { slot: 'steak' }] as const;

export function Plan({ data }: { data: AllData }) {
  const { t, fmt, lang } = useI18n();
  const tick = useTick();
  const [now, setNow] = useState(() => new Date());
  const realToday = todayOf(now);
  const [day, setDay] = useState<ISODate>(realToday);
  const lastToday = useRef(realToday);

  // iOS keeps the app in memory overnight. When it comes back (or a minute
  // passes while it is open), whoever was looking at the old today sees the
  // new today; a date chosen on purpose stays.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      const next = new Date();
      const prev = lastToday.current;
      const nextToday = todayOf(next);
      lastToday.current = nextToday;
      setNow(next);
      setDay((d) => followToday(d, prev, nextToday));
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, []);
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [picking, setPicking] = useState<Slot | null>(null);
  const [sorting, setSorting] = useState(false);
  const dateInput = useRef<HTMLInputElement>(null);

  // Everything below is worked out from the data only when the data or the
  // day changes, not on every keystroke or tick of a sheet.
  const days = useMemo(() => (mode === 'day' ? [day] : weekOf(day)), [mode, day]);
  const plan = useMemo(() => data.dayPlans.find((p) => p.date === day && alive(p)), [data.dayPlans, day]);
  const hl = useMemo(() => highlights(plan, data.tasks), [plan, data.tasks]);
  // The main task, frog and steak sit in the top card on a day; the lists
  // below leave them out so each shows once. The week has no top card, so
  // there they stay in the lists.
  const { rigid, flexible } = useMemo(() => {
    const all = tasksForDays(data.tasks, days);
    if (mode !== 'day') return all;
    const chosen = chosenIds(hl);
    return { rigid: all.rigid.filter((x) => !chosen.has(x.id)), flexible: all.flexible.filter((x) => !chosen.has(x.id)) };
  }, [data.tasks, days, mode, hl]);
  const daily = useMemo(() => dailyFor(data.dailyItems, data.dailyChecks, day), [data.dailyItems, data.dailyChecks, day]);
  const showsToday = days.includes(realToday);
  // The day the evening card is about: today after 6 PM, and still the day
  // that just ended until 4 AM.
  const eveningDay = eveningDayOf(now);
  // In the evening the day's question comes first, with what got done, and
  // Close the day takes over from the banner: the evening is calm.
  const showEvening = mode === 'day' && day === realToday && eveningDay !== undefined;
  const behind = useMemo(() => (showsToday ? leftBehind(data.tasks, realToday) : []), [showsToday, data.tasks, realToday]);
  // Taken from the fresh start in the evening, a task is for tomorrow.
  const takeFor = eveningDay ? shiftDays(eveningDay, 1) : realToday;
  const savedTonight = useMemo(
    () => (showEvening ? data.memoir.filter((m) => alive(m) && m.date === eveningDay).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : []),
    [showEvening, data.memoir, eveningDay],
  );
  const doneSoFar = useMemo(() => {
    if (!showEvening || !eveningDay) return undefined;
    const eveningHl = eveningDay === day ? hl : highlights(data.dayPlans.find((p) => p.date === eveningDay && alive(p)), data.tasks);
    return doneOn(data.tasks, eveningDay, eveningHl);
  }, [showEvening, eveningDay, day, hl, data.tasks, data.dayPlans]);
  const dailyDone = useMemo(
    () => (showEvening && eveningDay ? dailyFor(data.dailyItems, data.dailyChecks, eveningDay).filter((d) => d.done).length : 0),
    [showEvening, eveningDay, data.dailyItems, data.dailyChecks],
  );
  const emptySlots = slotsList.filter(({ slot }) => !hl[slot]);

  const title =
    mode === 'day'
      ? fmt(day, t.dates.title)
      : `${fmt(days[0], t.dates.weekFrom)} – ${fmt(days[6], t.dates.weekTo)}`;

  const open = (task: Task) => setDraft({ task });
  const newTask = (fields: TaskDraft = {}) => setDraft({ date: day, ...fields });

  const slots: { slot: Slot; task?: Task; choose: string; label: string }[] = [
    { slot: 'main', task: hl.main, choose: t.chooseMain, label: t.mainOfDay },
    { slot: 'frog', task: hl.frog, choose: t.chooseFrog, label: t.frogOfDay },
    { slot: 'steak', task: hl.steak, choose: t.chooseSteak, label: t.steakOfDay },
  ];

  return (
    <>
      <TopBar
        left={
          <label className="icon-btn" aria-label={t.pickDate}>
            <IconCalendar />
            <input
              ref={dateInput}
              type="date"
              className="hidden-date"
              value={day}
              onChange={(e) => e.target.value && setDay(e.target.value)}
              onClick={(e) => {
                try {
                  (e.target as HTMLInputElement).showPicker();
                } catch {
                  /* older browsers open it themselves */
                }
              }}
            />
          </label>
        }
        center={
          <Segmented
            label={t.day + ' / ' + t.week}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'day', label: t.day },
              { value: 'week', label: t.week },
            ]}
          />
        }
        right={
          <button type="button" className="icon-btn" aria-label={t.newTask} onClick={() => newTask()}>
            <IconPlus />
          </button>
        }
      />
      <main className="screen">
        <nav className="date-nav">
          <button type="button" className="arrow" aria-label={t.prev} onClick={() => setDay(shiftDays(day, mode === 'day' ? -1 : -7))}>
            <IconLeft />
          </button>
          <button type="button" className="date-title" onClick={() => setDay(realToday)} title={t.today}>
            {title}
          </button>
          <button type="button" className="arrow" aria-label={t.next} onClick={() => setDay(shiftDays(day, mode === 'day' ? 1 : 7))}>
            <IconRight />
          </button>
        </nav>

        {showEvening && eveningDay && doneSoFar && (
          <EveningCard
            key={eveningDay}
            day={eveningDay}
            yesterday={eveningDay !== realToday}
            saved={savedTonight}
            done={doneSoFar}
            dailyDone={dailyDone}
            data={data}
            nowMinutes={eveningDay === realToday ? now.getHours() * 60 + now.getMinutes() : 24 * 60}
            behind={behind.filter((x) => x.date !== eveningDay).length}
            onSortBehind={() => setSorting(true)}
          />
        )}

        {/* On Sunday evening, once the day's line is saved: the week's event.
            Only for the week that is ending; it is gone the next day. */}
        {showEvening && eveningDay === realToday && savedTonight.length > 0 && <WeekEventCard day={realToday} data={data} />}

        {behind.length > 0 && !showEvening && (
          <div className="banner">
            <span>{t.leftBehind(behind.length)}</span>
            <button type="button" className="pill tall" onClick={() => setSorting(true)}>
              {t.chooseWhatToTake}
            </button>
          </div>
        )}

        {mode === 'day' && (
          <section className="card highlights" aria-label={t.mainOfDay}>
            {slots.map(({ slot, task, choose, label }) =>
              // In the evening an empty slot is not a request: the empty ones
              // share one gray line below.
              !task && showEvening ? null : task ? (
                <div key={slot} className={`row hl hl-${slot}${isDone(task) ? ' done' : ''}`}>
                  <Badge kind={slot} />
                  <button type="button" className="row-main" onClick={() => setPicking(slot)}>
                    <span className="row-text">
                      <span className="row-label">{label}</span>
                      <span className="row-title">{task.title}</span>
                    </span>
                    {task.kind === 'rigid' && task.time && <span className="row-when">{task.time}</span>}
                  </button>
                  <Check checked={isDone(task)} onChange={(v) => void tick(task, v)} label={task.title} />
                </div>
              ) : (
                <button key={slot} type="button" className={`row hl hl-${slot} choose`} onClick={() => setPicking(slot)}>
                  <Badge kind={slot} />
                  <span className="row-title">{choose}</span>
                </button>
              ),
            )}
            {showEvening && emptySlots.length > 0 && (
              <button type="button" className="row hl choose plan-hl-quiet" onClick={() => setPicking(emptySlots[0].slot)}>
                <span className="row-title">{t.notChosenYet(emptySlots.map(({ slot }) => t.doneParts[slot]))}</span>
              </button>
            )}
          </section>
        )}

        <Card title={t.rigidTasks}>
          {rigid.map((task) => (
            <TaskRow key={task.id} task={task} showDate={mode === 'week'} onOpen={open} />
          ))}
          {rigid.length === 0 && (
            <button type="button" className="row placeholder" onClick={() => newTask({ kind: 'rigid' })}>
              {t.rigidHint}
            </button>
          )}
        </Card>

        <Card title={t.flexibleTasks}>
          {flexible.map((task) => (
            <TaskRow key={task.id} task={task} showDate={mode === 'week'} onOpen={open} />
          ))}
          {flexible.length === 0 && (
            <button type="button" className="row placeholder" onClick={() => newTask({ kind: 'flexible' })}>
              {t.flexibleHint}
            </button>
          )}
        </Card>

        {mode === 'day' && (
          <Card title={t.dailyTasks}>
            {daily.map(({ item, done }) => (
              <div key={item.id} className={`row${done ? ' done' : ''}`}>
                <Check checked={done} onChange={(v) => void toggleDaily(item.id, day, v)} label={item.title} />
                <span className="row-main static"><span className="row-title">{item.title}</span></span>
              </div>
            ))}
            {daily.length === 0 && <p className="row placeholder static">{t.dailyHint}</p>}
          </Card>
        )}

        {mode === 'day' && day === realToday && tips.length > 0 && (
          <aside className="tip">
            <strong>{t.tipOfDay}</strong>
            <p>{tips[tipIndexFor(day, tips.length)][lang]}</p>
          </aside>
        )}
      </main>

      <FreshStart
        open={sorting && behind.length > 0}
        behind={behind}
        target={takeFor}
        tomorrow={takeFor !== realToday}
        data={data}
        onClose={() => setSorting(false)}
      />
      <TaskEditor draft={draft} data={data} onClose={() => setDraft(null)} />
      <Picker
        slot={picking}
        day={day}
        data={data}
        current={picking ? hl[picking] : undefined}
        onClose={() => setPicking(null)}
        onEdit={(task) => {
          setPicking(null);
          open(task);
        }}
      />
    </>
  );
}

type EveningProps = {
  day: ISODate;
  yesterday?: boolean;
  saved: MemoirEntry[];
  done: ReturnType<typeof doneOn>;
  dailyDone: number;
  data: AllData;
  nowMinutes: number;
  behind: number;
  onSortBehind: () => void;
};

function readDraft(day: ISODate) {
  try {
    return draftFor(localStorage.getItem(EVENING_DRAFT_KEY), day);
  } catch {
    return ''; // private mode
  }
}

function keepDraft(day: ISODate, text: string) {
  try {
    const rec = draftRecord(day, text);
    if (rec) localStorage.setItem(EVENING_DRAFT_KEY, rec);
    else localStorage.removeItem(EVENING_DRAFT_KEY);
  } catch {
    /* private mode */
  }
}

function EveningCard({ day, yesterday, saved, done, dailyDone, data, nowMinutes, behind, onSortBehind }: EveningProps) {
  const { t, fmt } = useI18n();
  const [text, setTextState] = useState(() => readDraft(day));
  const setText = (v: string) => {
    setTextState(v);
    keepDraft(day, v);
  };
  const prompt = yesterday ? t.eveningPromptYesterday(fmt(day, t.eveningDate)) : t.eveningPrompt;
  const [adding, setAdding] = useState(false);
  const [closingAsked, setClosing] = useState(false);
  // Once the good thing is saved, Close the day follows by itself.
  const closing = closingAsked || saved.length > 0;
  const parts = (['main', 'frog', 'steak'] as const).filter((k) => done[k]).map((k) => t.doneParts[k]);
  const writing = adding || saved.length === 0;
  return (
    <section className="card evening plan-evening" aria-label={prompt}>
      <h2 className="evening-q">{saved.length > 0 ? t.savedToMemoir : prompt}</h2>
      {(done.count > 0 || dailyDone > 0) && <p className="plan-done-line">{t.doneToday(done.count, dailyDone, parts)}</p>}
      {saved.length > 0 && (
        <ul className="plan-saved">
          {saved.map((m) => (
            <li key={m.id}>{m.text}</li>
          ))}
        </ul>
      )}
      {writing && (
        <form
          className="quick-add"
          onSubmit={(e) => {
            e.preventDefault();
            const v = text.trim();
            if (!v) return;
            void create<MemoirEntry>('memoir', { date: day, text: v });
            setText('');
            setAdding(false);
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t.eveningPlaceholder} aria-label={prompt} enterKeyHint="done" />
          <button type="submit" className="link-btn">{t.save}</button>
        </form>
      )}
      {(!writing || !closing) && (
        <div className="plan-evening-more">
          {!closing && (
            <button type="button" className="link-btn" onClick={() => setClosing(true)}>
              {t.closeDay}
            </button>
          )}
          {!writing && (
            <button type="button" className="link-btn" onClick={() => setAdding(true)}>
              {t.addAnother}
            </button>
          )}
        </div>
      )}
      {closing && <CloseTheDay day={day} data={data} nowMinutes={nowMinutes} behind={behind} onSortBehind={onSortBehind} />}
    </section>
  );
}

// Close the day: each task still open today goes to tomorrow, to the inbox,
// or is let go (deleted, with Undo). Then one tap chooses tomorrow's main
// task. Every change says what happened and can be undone.
function CloseTheDay({ day, data, nowMinutes, behind, onSortBehind }: Omit<EveningProps, 'saved' | 'done' | 'dailyDone'>) {
  const { t } = useI18n();
  const toast = useToast();
  const letGo = useDelete();
  const [all, setAll] = useState(false);
  const tomorrow = shiftDays(day, 1);
  const { open, passed } = useMemo(() => closeTheDay(data.tasks, day, nowMinutes), [data.tasks, day, nowMinutes]);
  const choices = useMemo(() => mainChoices(data.tasks, tomorrow), [data.tasks, tomorrow]);
  const plans = useMemo(() => plansByDate(data.dayPlans), [data.dayPlans]);
  const tomorrowMain = plans.get(tomorrow)?.mainTaskId;
  const rows = [...passed.map((task) => ({ task, passed: true })), ...open.map((task) => ({ task, passed: false }))];
  const shown = all ? rows : rows.slice(0, CLOSE_ROWS);

  async function send(task: Task, to: ISODate | undefined) {
    const move = planMoves([{ task, to, keepRole: true }], plans, byId(data.tasks), new Date().toISOString());
    await writeMove(move, plans);
    toast(to ? t.movedTomorrow : t.freshSent(whereTheyWait([task])), { label: t.undo, run: undoMove([task], move) });
  }

  return (
    <div className="plan-close">
      <h3 className="plan-close-head">{t.closeDay}</h3>
      {shown.map(({ task, passed: gone }) => (
        <div key={task.id} className="plan-close-row">
          <span className="plan-close-title">
            <TagMark task={task} />
            {task.title}
            {gone && <span className="plan-close-passed"> {task.time}, {t.passed}</span>}
          </span>
          <span className="plan-close-actions">
            <button type="button" aria-label={t.closeAction(t.toTomorrow, task.title)} onClick={() => void send(task, tomorrow)}>
              {t.toTomorrow}
            </button>
            {!gone && (
              <button type="button" aria-label={t.closeAction(t.toInbox, task.title)} onClick={() => void send(task, undefined)}>
                {t.toInbox}
              </button>
            )}
            <button type="button" aria-label={t.closeAction(t.letGo, task.title)} onClick={() => void letGo('tasks', task.id, task.title)}>
              {t.letGo}
            </button>
          </span>
        </div>
      ))}
      {!all && rows.length > CLOSE_ROWS && (
        <button type="button" className="row link-row" onClick={() => setAll(true)}>
          <span className="row-title">{t.showAll(rows.length)}</span>
        </button>
      )}
      {rows.length === 0 && <p className="plan-close-note">{t.allClosed}</p>}
      {behind > 0 && (
        <button type="button" className="row link-row" onClick={onSortBehind}>
          <span className="row-title">{t.moreFromEarlier(behind)}</span>
        </button>
      )}
      {choices.length > 0 && (
        <div className="plan-close-main" role="group" aria-label={t.tomorrowMain}>
          <span className="plan-close-label">{t.tomorrowMain}</span>
          <span className="plan-close-choices">
            {choices.slice(0, CLOSE_ROWS).map((task) => (
              <button
                key={task.id}
                type="button"
                aria-pressed={task.id === tomorrowMain}
                onClick={() => void writeSlots(chooseSlot(plans.get(tomorrow), tomorrow, 'mainTaskId', task.id === tomorrowMain ? undefined : task.id))}
              >
                {task.title}
              </button>
            ))}
          </span>
        </div>
      )}
    </div>
  );
}

// The fresh start: tasks left behind on earlier days, newest first. Take up
// to three for the day; one button takes them and sends the rest to wait
// without a day, and the message after it says where they are, with Undo.
function FreshStart({ open, behind, target, tomorrow, data, onClose }: { open: boolean; behind: Task[]; target: ISODate; tomorrow: boolean; data: AllData; onClose: () => void }) {
  const { t, fmt } = useI18n();
  const toast = useToast();
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [all, setAll] = useState(false);
  const list = useMemo(() => newestFirst(behind), [behind]);
  const shown = all ? list : list.slice(0, FIRST_ROWS);
  const close = () => {
    setPicked(new Set());
    setAll(false);
    onClose();
  };

  // One write for the whole sort, so 400 tasks don't mean 400 saves.
  async function apply() {
    const taken = list.filter((x) => picked.has(x.id));
    const rest = list.filter((x) => !picked.has(x.id));
    const plans = plansByDate(data.dayPlans);
    const move = planMoves(
      [...taken.map((task) => ({ task, to: target, keepRole: true })), ...rest.map((task) => ({ task, to: undefined }))],
      plans,
      byId(data.tasks),
      new Date().toISOString(),
    );
    // A copy of everything as it was, kept in More, besides the Undo below.
    if (rest.length > 0) await takeSnapshot('before-fresh-start');
    await writeMove(move, plans);
    close();
    const text = rest.length > 0 ? t.freshSent(whereTheyWait(rest)) : t.freshTaken(taken.length, tomorrow);
    toast(text, { label: t.undo, run: undoMove(list, move) });
  }

  return (
    <Sheet open={open} onClose={close} title={t.freshTitle}>
      <p className="plan-fresh-hint">{tomorrow ? t.freshHintTomorrow : t.freshHint}</p>
      <p className="plan-fresh-count" aria-live="polite">{t.freshPicked(picked.size)}</p>
      <div className="card">
        {shown.map((task) => {
          const on = picked.has(task.id);
          const full = !on && picked.size >= TAKE_AT_MOST;
          return (
            <button
              key={task.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              aria-disabled={full}
              className={`row pick${full ? ' plan-fresh-full' : ''}`}
              onClick={() => setPicked((p) => toggleTake(p, task.id))}
            >
              <span className={`check${on ? ' on' : ''}`} aria-hidden="true">{on && <IconCheck width={16} height={16} />}</span>
              <span className="row-text">
                <span className="row-title">
                  <TagMark task={task} />
                  {task.title}
                </span>
                {task.date && <span className="row-sub">{fmt(task.date, t.dates.shortYear)}</span>}
              </span>
            </button>
          );
        })}
        {!all && list.length > FIRST_ROWS && (
          <button type="button" className="row link-row" onClick={() => setAll(true)}>
            <span className="row-title">{t.showAll(list.length)}</span>
          </button>
        )}
      </div>
      <div className="plan-fresh-go">
        <button type="button" className="wide-btn primary" onClick={() => void apply()}>
          {t.freshGo(picked.size, list.length - picked.size, tomorrow)}
        </button>
      </div>
    </Sheet>
  );
}

type PickerProps = { day: ISODate; data: AllData; current?: Task; onClose: () => void; onEdit: (task: Task) => void };

function Picker({ slot, ...rest }: PickerProps & { slot: Slot | null }) {
  const { t } = useI18n();
  const title = slot === 'main' ? t.mainOfDay : slot === 'frog' ? t.frogOfDay : slot === 'steak' ? t.steakOfDay : '';
  return (
    <Sheet open={Boolean(slot)} onClose={rest.onClose} title={title}>
      {slot && <PickerBody key={slot} slot={slot} {...rest} />}
    </Sheet>
  );
}

function PickerBody({ slot, day, data, current, onClose, onEdit }: PickerProps & { slot: Slot }) {
  const { t } = useI18n();
  const [text, setText] = useState('');

  // Worked out once per opening (and per data change), not per keystroke.
  const candidates = useMemo(() => {
    const { rigid, flexible } = tasksForDays(data.tasks, [day]);
    const onDay = [...rigid, ...flexible].filter((x) => !isDone(x));
    if (slot === 'main') return [...onDay, ...inbox(data.tasks)].map((task) => ({ task, note: undefined as string | undefined }));
    if (slot === 'frog') return frogs(data.tasks).map((task) => ({ task, note: t.waiting(frogAgeDays(task, day)) }));
    const goals = new Map(data.elephants.map((e) => [e.id, e]));
    return steaksForDay(onDay, steakChoices(data.elephants, data.tasks), goals).map((task) => ({
      task,
      note: task.elephantId ? goals.get(task.elephantId)?.title : undefined,
    }));
  }, [slot, day, data.tasks, data.elephants, t]);

  // A flexible task chosen from another day moves here and leaves its old
  // day's slots; on this day it leaves the other two slots.
  async function choose(task: Task) {
    const plans = plansByDate(data.dayPlans);
    if (task.date !== day && task.kind === 'flexible') await writeMove(planMoves([{ task, to: day }], plans, byId(data.tasks), new Date().toISOString()), plans);
    await writeSlots(chooseSlot(plans.get(day), day, slotField[slot], task.id));
    onClose();
  }

  async function addNew() {
    const title = text.trim();
    if (!title) return;
    const task = await create<Task>('tasks', {
      title,
      kind: 'flexible',
      date: day,
      tag: slot === 'frog' ? 'frog' : slot === 'steak' ? 'steak' : undefined,
    });
    await setHighlight(day, slotField[slot], task.id);
    setText('');
    onClose();
  }

  return (
    <>
      {slot === 'main' && <p className="plan-picker-why">{t.mainWhy}</p>}
      <form
        className="quick-add boxed"
        onSubmit={(e) => {
          e.preventDefault();
          void addNew();
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t.titlePlaceholder} aria-label={t.titlePlaceholder} autoFocus />
        <button type="submit" className="link-btn">{t.add}</button>
      </form>
      <div className="card">
        {candidates.map(({ task, note }) => (
          <button key={task.id} type="button" className={`row pick${current?.id === task.id ? ' current' : ''}`} onClick={() => void choose(task)}>
            <span className="row-text">
              <span className="row-title">{task.title}</span>
              {note && <span className="row-sub">{note}</span>}
            </span>
          </button>
        ))}
        {candidates.length === 0 && slot !== 'steak' && <p className="row placeholder static">{t.nothingToChoose}</p>}
        {candidates.length === 0 && slot === 'steak' && (
          <div className="plan-empty-steak">
            <p>{t.steaksFromGoals}</p>
            <a
              className="pill"
              href="#/goals"
              onClick={() => onClose()}
            >
              {t.openGoals}
            </a>
          </div>
        )}
      </div>
      {current && (
        <button type="button" className="wide-btn" onClick={() => onEdit(current)}>
          {t.editTask}
        </button>
      )}
      {current && (
        <button
          type="button"
          className="wide-btn"
          onClick={() => {
            void setHighlight(day, slotField[slot], undefined);
            onClose();
          }}
        >
          {t.unpin}
        </button>
      )}
    </>
  );
}
