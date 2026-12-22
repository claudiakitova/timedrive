import { useMemo, useState, type ReactNode } from 'react';
import { create, update } from '../data/store';
import { shiftDays, today } from '../domain/dates';
import { MEMOIR_PAGE, memoirPage, memoirWeeks, weekEventIds, weeksByYear, weekStartOf, type MemoirWeek } from '../domain/memoir';
import { groupMemoir, type MemoirGrouping } from '../domain/plan';
import type { AllData, ISODate, MemoirEntry } from '../domain/types';
import { useI18n } from '../i18n';
import { IconPlus } from '../ui/icons';
import { useDelete } from '../ui/data';
import { Empty, Segmented, Sheet } from '../ui/parts';
import { TopBar } from '../ui/TopBar';
import { WeekChoice } from './WeekEvent';

export function Memoir({ data }: { data: AllData }) {
  const { t, fmt } = useI18n();
  const [by, setBy] = useState<MemoirGrouping>('day');
  const [editing, setEditing] = useState<MemoirEntry | 'new' | null>(null);
  const [shown, setShown] = useState(MEMOIR_PAGE);
  const [choosing, setChoosing] = useState<ISODate | null>(null);

  // Grouped once per change of the memoir, not on every tick elsewhere; only
  // the newest groups are drawn, more on request.
  const days = useMemo(() => (by === 'day' ? groupMemoir(data.memoir, 'day', weekStartOf) : []), [data.memoir, by]);
  const weeks = useMemo(() => memoirWeeks(data.memoir), [data.memoir]);
  const events = useMemo(() => weekEventIds(weeks), [weeks]);
  const visibleDays = memoirPage(days, shown);
  // Weeks and Years both draw weeks: 260 of them after five years, so they
  // come in pages too.
  const visibleWeeks = memoirPage(weeks, shown);
  const years = by === 'year' ? weeksByYear(visibleWeeks.shown) : [];
  const hidden = by === 'day' ? visibleDays.hidden : visibleWeeks.hidden;
  const weekHeading = (start: ISODate) => t.weekLabel(fmt(start, t.dates.weekFrom), fmt(shiftDays(start, 6), t.dates.weekTo));
  const choiceWeek = choosing ? weeks.find((w) => w.start === choosing) : undefined;
  const more = (
    <button type="button" className="lists-more" onClick={() => setShown((n) => n + MEMOIR_PAGE)}>
      {t.memoirEarlier}
    </button>
  );

  return (
    <>
      <TopBar
        center={
          <Segmented
            value={by}
            onChange={(v) => {
              setBy(v);
              setShown(MEMOIR_PAGE);
            }}
            options={[
              { value: 'day', label: t.memoirDays },
              { value: 'week', label: t.memoirWeeks },
              { value: 'year', label: t.memoirYears },
            ]}
          />
        }
        right={
          <button type="button" className="icon-btn" aria-label={t.add} onClick={() => setEditing('new')}>
            <IconPlus />
          </button>
        }
      />
      <main className="screen">
        <section className="card evening" aria-labelledby="memoir-q">
        <h2 className="evening-q" id="memoir-q">{t.memoirPrompt}</h2>
        <form
          className="quick-add"
          onSubmit={(e) => {
            e.preventDefault();
            const input = e.currentTarget.elements.namedItem('text') as HTMLInputElement;
            const text = input.value.trim();
            if (text) void create<MemoirEntry>('memoir', { date: today(), text });
            input.value = '';
          }}
        >
          <input name="text" placeholder={t.memoirPlaceholder} aria-labelledby="memoir-q" enterKeyHint="done" />
          <button type="submit" className="link-btn">{t.add}</button>
        </form>
        </section>

        {by === 'day' &&
          visibleDays.shown.map((g, gi) => (
            <section key={g.key} className="card">
              <header className="card-head"><h2>{fmt(g.key, t.dates.full)}</h2></header>
              {g.entries.map((e) => (
                <button key={e.id} type="button" className="row memoir-row" onClick={() => setEditing(e)}>
                  <span className="memoir-text">
                    {events.has(e.id) && <Star label={t.weekEventStar} />}
                    {e.text}
                  </span>
                </button>
              ))}
              {gi === visibleDays.shown.length - 1 && hidden > 0 && more}
            </section>
          ))}

        {by === 'week' &&
          visibleWeeks.shown.map((w, wi) => (
            <WeekCard key={w.start} week={w} title={weekHeading(w.start)} onEdit={setEditing} onChoose={() => setChoosing(w.start)}>
              {wi === visibleWeeks.shown.length - 1 && hidden > 0 && more}
            </WeekCard>
          ))}

        {by === 'year' &&
          years.map((y, yi) => (
            <section key={y.key} className="card">
              <header className="card-head"><h2>{y.key}</h2></header>
              {y.weeks.map((w) => (
                <button
                  key={w.start}
                  type="button"
                  className="row memoir-row week-year-row"
                  onClick={() => (w.lines.length === 1 ? setEditing(w.lines[0]) : setChoosing(w.start))}
                >
                  <span className="memoir-date week-year-dates">{t.weekLabel(fmt(w.start, t.dates.short), fmt(shiftDays(w.start, 6), t.dates.short))}</span>
                  {w.event ? <span className="memoir-text">{w.event.text}</span> : <span className="memoir-text week-none">{t.weekEventNone}</span>}
                </button>
              ))}
              {yi === years.length - 1 && hidden > 0 && more}
            </section>
          ))}
        {weeks.length === 0 && <Empty>{t.noMemoir}</Empty>}
      </main>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={t.tabs.memoir}>
        {editing && <EntryForm key={editing === 'new' ? 'new' : editing.id} entry={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      </Sheet>

      <Sheet open={choiceWeek !== undefined} onClose={() => setChoosing(null)} title={choiceWeek ? weekHeading(choiceWeek.start) : ''}>
        {choiceWeek && (
          <div className="group week-choice-sheet">
            <h2 className="week-choice-q">{t.weekEventQuestion}</h2>
            <WeekChoice lines={choiceWeek.lines} all={data.memoir} />
          </div>
        )}
      </Sheet>
    </>
  );
}

function Star({ label }: { label: string }) {
  return (
    <span className="week-star" role="img" aria-label={label}>
      ★
    </span>
  );
}

// Memoir, Weeks: the week's event large with a small star, the other lines
// small under it. A week with a real choice and no event says so, quietly,
// and opens the choice.
function WeekCard({
  week,
  title,
  onEdit,
  onChoose,
  children,
}: {
  week: MemoirWeek;
  title: string;
  onEdit: (e: MemoirEntry) => void;
  onChoose: () => void;
  children?: ReactNode;
}) {
  const { t, fmt } = useI18n();
  const { event } = week;
  const rest = week.lines.filter((e) => e !== event);
  return (
    <section className="card">
      <header className="card-head"><h2>{title}</h2></header>
      {event ? (
        <div className="week-event">
          {week.lines.length > 1 ? (
            <button type="button" className="week-star-btn on" aria-label={t.weekEventChange} onClick={onChoose}>
              <span aria-hidden="true">★</span>
            </button>
          ) : (
            <span className="week-star-btn on static">
              <Star label={t.weekEventStar} />
            </span>
          )}
          <button type="button" className="week-event-main" onClick={() => onEdit(event)}>
            <span className="week-event-date">{fmt(event.date, t.weekEventDay)}</span>
            <span className="week-event-text">{event.text}</span>
          </button>
        </div>
      ) : (
        <button type="button" className="row week-none-row" aria-label={t.weekEventNoneName} onClick={onChoose}>
          <span aria-hidden="true">☆</span>
          <span className="week-none">{t.weekEventNone}</span>
        </button>
      )}
      {rest.map((e) => (
        <button key={e.id} type="button" className="row memoir-row week-line" onClick={() => onEdit(e)}>
          <span className="memoir-date">{fmt(e.date, t.dates.short)}</span>
          <span className="memoir-text">{e.text}</span>
        </button>
      ))}
      {children}
    </section>
  );
}

function EntryForm({ entry, onClose }: { entry?: MemoirEntry; onClose: () => void }) {
  const { t } = useI18n();
  const del = useDelete();
  const [date, setDate] = useState(entry?.date ?? today());
  const [text, setText] = useState(entry?.text ?? '');
  async function save() {
    if (!text.trim()) return;
    // A line moved to another week is no longer this week's event.
    const moved = entry?.weekEvent && weekStartOf(date) !== weekStartOf(entry.date);
    if (entry) await update<MemoirEntry>('memoir', entry.id, { date, text: text.trim(), ...(moved ? { weekEvent: false } : {}) });
    else await create<MemoirEntry>('memoir', { date, text: text.trim() });
    onClose();
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="group">
        <label className="group-row between">
          <span>{t.date}</span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t.date} />
        </label>
        <label className="group-row column">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={t.memoirPlaceholder} aria-label={t.memoirPlaceholder} autoFocus />
        </label>
      </div>
      <button type="submit" className="wide-btn primary" disabled={!text.trim()}>{t.save}</button>
      {entry && (
        <button
          type="button"
          className="wide-btn danger"
          onClick={() => {
            onClose();
            void del('memoir', entry.id, entry.text);
          }}
        >
          {t.delete}
        </button>
      )}
    </form>
  );
}
