import { useEffect, useMemo, useRef, useState } from 'react';
import { create, remove, reorder, setHighlight, update } from '../data/store';
import { today } from '../domain/dates';
import { dayPlanFor, steakSlotIsEmpty, steaksByElephant, summarize } from '../domain/goals';
import { alive, isDone } from '../domain/plan';
import type { AllData, Elephant, ElephantStatus, Task } from '../domain/types';
import { useI18n } from '../i18n';
import { useTick } from '../ui/data';
import { IconDown, IconPlus, IconTrash, IconUp } from '../ui/icons';
import { Check, Empty, QuickAdd, Segmented, Sheet } from '../ui/parts';
import { TopBar } from '../ui/TopBar';

export function Goals({ data }: { data: AllData }) {
  const { t, fmt } = useI18n();
  const [tab, setTab] = useState<'current' | 'reached'>('current');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const list = data.elephants
    .filter(alive)
    .filter((e) => (tab === 'current' ? e.status === 'active' : e.status === 'done'))
    .sort((a, b) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999') || a.createdAt.localeCompare(b.createdAt));
  const opened = data.elephants.find((e) => e.id === openId);
  const steaksOfGoal = useMemo(() => steaksByElephant(data.tasks), [data.tasks]);

  return (
    <>
      <TopBar
        center={
          <Segmented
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
          {list.map((e) => {
            const p = summarize(steaksOfGoal.get(e.id) ?? [], '');
            return (
              <div key={e.id} className={`row${e.status === 'done' ? ' done' : ''}`}>
                <Check
                  checked={e.status === 'done'}
                  onChange={(v) => void update<Elephant>('elephants', e.id, { status: v ? 'done' : 'active' })}
                  label={e.title}
                />
                <button type="button" className="row-main" onClick={() => setOpenId(e.id)}>
                  <span className="row-text">
                    <span className="row-title">{e.title}</span>
                    {p.total > 0 && (
                      <span className="progress" aria-label={t.progress(p.done, p.total)}>
                        <span className="bar"><span style={{ width: `${(100 * p.done) / p.total}%` }} /></span>
                        <span className="row-sub">{t.progress(p.done, p.total)}</span>
                      </span>
                    )}
                  </span>
                  {e.targetDate && <span className="row-when">{fmt(e.targetDate, t.dates.shortYear)}</span>}
                </button>
              </div>
            );
          })}
          {list.length === 0 && <Empty>{tab === 'current' ? t.noElephants : t.noReached}</Empty>}
        </section>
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
  const day = today();
  const p = summarize(steaks, day);
  const titleField = useCommit(elephant.title, (v) => v.trim() && void update<Elephant>('elephants', elephant.id, { title: v.trim() }));
  const whyField = useCommit(elephant.why ?? '', (v) => void update<Elephant>('elephants', elephant.id, { why: v.trim() || undefined }));
  const dateField = useCommit(elephant.targetDate ?? '', (v) => void update<Elephant>('elephants', elephant.id, { targetDate: v || undefined }));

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

      {elephant.status === 'active' ? (
        <>
          <button type="button" className="wide-btn primary" onClick={() => void setStatus('done')}>{t.markReached}</button>
          <button type="button" className="wide-btn danger" onClick={() => void setStatus('dropped')}>{t.dropElephant}</button>
        </>
      ) : (
        <button type="button" className="wide-btn" onClick={() => void setStatus('active')}>{t.markActive}</button>
      )}
    </>
  );
}
