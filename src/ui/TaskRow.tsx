import { addMinutes } from '../domain/dates';
import { isDone } from '../domain/plan';
import type { Task } from '../domain/types';
import { useI18n } from '../i18n';
import { useTick } from './data';
import { Check } from './parts';

export function TaskRow({ task, showDate, onOpen, extra }: { task: Task; showDate?: boolean; onOpen: (t: Task) => void; extra?: string }) {
  const { t, fmt } = useI18n();
  const tick = useTick();
  const done = isDone(task);
  const when: string[] = [];
  if (showDate && task.date) when.push(fmt(task.date, t.dates.short));
  if (task.kind === 'rigid' && task.time) when.push(task.durationMin ? `${task.time}–${addMinutes(task.time, task.durationMin)}` : task.time);
  if (task.kind === 'flexible' && task.deadline) when.push(`${t.until} ${fmt(task.deadline, t.dates.short)}`);
  const sub = extra ?? task.notes?.split('\n')[0];
  return (
    <div className={`row${done ? ' done' : ''}`}>
      <Check checked={done} onChange={(v) => void tick(task, v)} label={task.title} />
      <button type="button" className="row-main" onClick={() => onOpen(task)}>
        <span className="row-text">
          <span className="row-title">
            <TagMark task={task} />
            {task.title}
          </span>
          {sub && <span className="row-sub">{sub}</span>}
        </span>
        {when.length > 0 && <span className="row-when">{when.map((w) => <span key={w}>{w}</span>)}</span>}
      </button>
    </div>
  );
}

// The frog or steak mark before a title. Told apart by shape as well as
// color: the frog is round, the steak square.
export function TagMark({ task }: { task: Task }) {
  const { t } = useI18n();
  if (task.tag === 'frog') return <span className="dot dot-frog" role="img" aria-label={t.frog} />;
  if (task.tag === 'steak') return <span className="dot dot-steak dot-square" role="img" aria-label={t.steak} />;
  return null;
}
