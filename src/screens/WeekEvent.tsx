import { useMemo, useState } from 'react';
import { db } from '../data/db';
import { asksWeekEvent, chooseWeekEvent, linesOfWeek } from '../domain/memoir';
import type { AllData, ISODate, MemoirEntry } from '../domain/types';
import { useI18n } from '../i18n';

// One write for the whole change: the new event and the lines that lose the
// mark land together, so a week never shows two events or none by accident.
async function chooseEvent(all: MemoirEntry[], id: string) {
  const changed = chooseWeekEvent(all, id, new Date().toISOString());
  if (changed.length) await db.memoir.bulkPut(changed);
}

// A week's lines, newest first, each with a star. Tapping a star makes that
// line the week's event; tapping the filled star clears it.
export function WeekChoice({ lines, all, onChoose }: { lines: MemoirEntry[]; all: MemoirEntry[]; onChoose?: () => void }) {
  const { t, fmt } = useI18n();
  return (
    <>
      {lines.map((e) => {
        const on = Boolean(e.weekEvent);
        return (
          <div key={e.id} className={`row week-choice${on ? ' on' : ''}`}>
            <span className="week-choice-text">
              <span className="week-event-date">{fmt(e.date, t.weekEventDay)}</span>
              <span className="memoir-text">{e.text}</span>
            </span>
            <button
              type="button"
              className="week-star-btn"
              aria-pressed={on}
              aria-label={t.weekEventChoose(e.text)}
              onClick={() => {
                void chooseEvent(all, e.id);
                onChoose?.();
              }}
            >
              <span aria-hidden="true">{on ? '★' : '☆'}</span>
            </button>
          </div>
        );
      })}
    </>
  );
}

// Plan's evening card on Sunday, after the day's line is saved: which of the
// week's lines was its event. Only when there is a real choice; gone on Monday.
export function WeekEventCard({ day, data }: { day: ISODate; data: AllData }) {
  const { t } = useI18n();
  const [tapped, setTapped] = useState(false);
  const ask = useMemo(() => asksWeekEvent(data.memoir, day), [data.memoir, day]);
  const lines = useMemo(() => (ask ? linesOfWeek(data.memoir, day) : []), [ask, data.memoir, day]);
  if (!ask) return null;
  return (
    <section className="card week-event-card" aria-labelledby="week-event-q">
      <header className="card-head">
        <h2 id="week-event-q">{t.weekEventQuestion}</h2>
      </header>
      <WeekChoice lines={lines} all={data.memoir} onChoose={() => setTapped(true)} />
      {tapped && lines.some((e) => e.weekEvent) && <p className="row-note week-event-hint" role="status">{t.weekEventHint}</p>}
    </section>
  );
}
