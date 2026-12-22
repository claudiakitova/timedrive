import { useState } from 'react';
import { create, setHighlight, update } from '../data/store';
import { addMinutes } from '../domain/dates';
import { byId, chooseSlot, formProblem, plansByDate, slotsHolding, slotsToFill } from '../domain/day';
import { writeSlots } from './moves';
import { alive, steaksOf } from '../domain/plan';
import type { AllData, ISODate, Reward, Task, TaskKind, TaskTag } from '../domain/types';
import { useI18n } from '../i18n';
import { useDelete } from '../ui/data';
import { Segmented, Sheet, Toggle } from '../ui/parts';

export interface TaskDraft {
  task?: Task; // editing an existing task
  date?: ISODate;
  kind?: TaskKind;
  tag?: TaskTag;
  elephantId?: string;
}

export function TaskEditor({ draft, data, onClose }: { draft: TaskDraft | null; data: AllData; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Sheet bare open={Boolean(draft)} onClose={onClose} title={draft?.task ? t.task : t.newTask}>
      {draft && <EditorForm key={draft.task?.id ?? 'new'} draft={draft} data={data} onClose={onClose} />}
    </Sheet>
  );
}

function EditorForm({ draft, data, onClose }: { draft: TaskDraft; data: AllData; onClose: () => void }) {
  const { t } = useI18n();
  const remove = useDelete();
  const existing = draft.task;
  const plan = data.dayPlans.find((p) => p.date === (existing?.date ?? draft.date));
  const existingReward = existing ? data.rewards.find((r) => alive(r) && r.afterTaskId === existing.id) : undefined;

  const [title, setTitle] = useState(existing?.title ?? '');
  const [tag, setTag] = useState<TaskTag | undefined>(existing?.tag ?? draft.tag);
  const [kind, setKind] = useState<TaskKind>(existing?.kind ?? draft.kind ?? 'flexible');
  const [date, setDate] = useState(existing ? existing.date ?? '' : draft.date ?? '');
  const [time, setTime] = useState(existing?.time ?? '09:00');
  const [duration, setDuration] = useState(existing?.durationMin ?? 60);
  const [deadline, setDeadline] = useState(existing?.deadline ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [elephantId, setElephantId] = useState(existing?.elephantId ?? draft.elephantId ?? '');
  const [isMain, setIsMain] = useState(Boolean(existing && plan?.mainTaskId === existing.id));
  const [reward, setReward] = useState(existingReward?.text ?? '');
  const [more, setMore] = useState(Boolean(existing?.notes || existing?.deadline || existingReward || draft.elephantId));
  const [error, setError] = useState('');
  const [timeError, setTimeError] = useState('');

  const elephants = data.elephants.filter((e) => alive(e) && e.status === 'active');

  async function save() {
    const name = title.trim();
    const problem = formProblem({ title, kind, time });
    if (problem === 'title') {
      setError(t.titleRequired);
      return;
    }
    if (problem === 'time') {
      setTimeError(t.timeRequired);
      return;
    }
    const rigid = kind === 'rigid';
    const fields: Partial<Task> = {
      title: name,
      kind,
      tag,
      date: date || undefined,
      time: rigid ? time : undefined,
      durationMin: rigid ? duration : undefined,
      deadline: deadline || undefined,
      notes: notes.trim() || undefined,
      elephantId: tag === 'steak' && elephantId ? elephantId : undefined,
    };
    if (fields.elephantId && fields.elephantId !== existing?.elephantId) {
      fields.order = steaksOf(fields.elephantId, data.tasks).length;
    }
    let id = existing?.id;
    if (existing) await update<Task>('tasks', existing.id, fields);
    else id = (await create<Task>('tasks', fields as Task)).id;

    const day = fields.date;
    const plans = plansByDate(data.dayPlans);
    // A task moved to another day leaves every slot of its old day.
    if (existing?.date && existing.date !== day) {
      await writeSlots(slotsHolding(plans.get(existing.date), existing.id).map((field) => ({ date: existing.date!, field, from: existing.id, to: undefined })));
    }
    const wasMain = Boolean(existing && plan?.mainTaskId === existing.id);
    // The main task of a day is only that: it leaves the frog and steak slots.
    if (day && isMain && id) await writeSlots(chooseSlot(plans.get(day), day, 'mainTaskId', id));
    else if (wasMain && plan && plan.date === day) await setHighlight(plan.date, 'mainTaskId', undefined);

    // A frog or steak for a day whose frog or steak isn't chosen yet becomes
    // that day's choice. A choice already made is never replaced.
    if (day && id && tag) {
      const dayPlan = data.dayPlans.find((p) => p.date === day);
      for (const slot of slotsToFill({ id, tag, date: day, doneAt: existing?.doneAt }, dayPlan, byId(data.tasks), isMain)) {
        await setHighlight(day, slot, id);
      }
    }

    const r = reward.trim();
    if (existingReward && r !== existingReward.text) {
      if (r) await update<Reward>('rewards', existingReward.id, { text: r });
      else await remove('rewards', existingReward.id, existingReward.text);
    } else if (!existingReward && r) {
      await create<Reward>('rewards', { text: r, afterTaskId: id });
    }
    onClose();
  }

  async function del() {
    if (existing) await remove('tasks', existing.id, existing.title);
    onClose();
  }

  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <header className="sheet-bar">
        <div className="sheet-side"><button type="button" className="bar-btn" onClick={onClose}>{t.cancel}</button></div>
        <h2>{existing ? t.task : t.newTask}</h2>
        <div className="sheet-side right"><button type="submit" className="bar-btn primary">{t.done}</button></div>
      </header>
      <div className="sheet-content">
      <div className="group">
        <input
          className="title-input"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setError('');
          }}
          placeholder={t.titlePlaceholder}
          aria-label={t.titlePlaceholder}
          aria-invalid={Boolean(error)}
          autoFocus={!existing}
          enterKeyHint="done"
        />
        {error && <p className="error">{error}</p>}
        <div className="group-row">
          <div className="seg seg-light seg-optional" role="group">
            {(['frog', 'steak'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={tag === v} className={tag === v ? 'on' : ''} onClick={() => setTag(tag === v ? undefined : v)}>
                {v === 'frog' ? t.frog : t.steak}
              </button>
            ))}
          </div>
        </div>
        <label className="group-row between">
          <span>{t.mainOfDay}</span>
          <Toggle checked={isMain} onChange={setIsMain} label={t.mainOfDay} />
        </label>
        <div className="group-row">
          <Segmented
            variant="light"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'rigid', label: t.rigid },
              { value: 'flexible', label: t.flexible },
            ]}
          />
        </div>
      </div>

      <div className="group">
        <label className="group-row between">
          <span>{t.date}</span>
          <span className="inline">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t.date} />
            {date && kind === 'flexible' && (
              <button type="button" className="link-btn small" onClick={() => setDate('')}>{t.clear}</button>
            )}
          </span>
        </label>
        {!date && <p className="row-note">{t.noDate}</p>}
        {kind === 'rigid' && (
          <>
            <label className="group-row between">
              <span>{t.start}</span>
              <input
                type="time"
                value={time}
                onChange={(e) => {
                  setTime(e.target.value);
                  setTimeError('');
                }}
                aria-label={t.start}
                aria-invalid={Boolean(timeError)}
                aria-required="true"
              />
            </label>
            {timeError && <p className="error" role="alert">{timeError}</p>}
            <label className="group-row between">
              <span>{t.duration}</span>
              <span className="inline">
                <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} aria-label={t.duration}>
                  {[15, 30, 45, 60, 90, 120, 180, 240, 480].map((m) => (
                    <option key={m} value={m}>{t.durationLabel(m)}</option>
                  ))}
                </select>
                {time && <span className="muted">→ {addMinutes(time, duration)}</span>}
              </span>
            </label>
          </>
        )}
      </div>

      {more ? (
        <div className="group">
          {tag === 'steak' && (
            <label className="group-row between">
              <span>{t.elephant}</span>
              <select value={elephantId} onChange={(e) => setElephantId(e.target.value)} aria-label={t.elephant}>
                <option value="">{t.noElephant}</option>
                {elephants.map((e) => (
                  <option key={e.id} value={e.id}>{e.title}</option>
                ))}
              </select>
            </label>
          )}
          <label className="group-row between">
            <span>{t.deadline}</span>
            <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} aria-label={t.deadline} />
          </label>
          <label className="group-row column">
            <span>{t.rewardAfter}</span>
            <input value={reward} onChange={(e) => setReward(e.target.value)} placeholder={t.rewardPlaceholder} />
          </label>
          <label className="group-row column">
            <span>{t.note}</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </label>
        </div>
      ) : (
        <button type="button" className="wide-btn" onClick={() => setMore(true)}>{t.moreOptions}</button>
      )}

      {existing && (
        <button type="button" className="wide-btn danger" onClick={() => void del()}>{t.deleteTask}</button>
      )}
      </div>
    </form>
  );
}
