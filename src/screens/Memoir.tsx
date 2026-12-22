import { useMemo, useState } from 'react';
import { create, update } from '../data/store';
import { today, weekOf } from '../domain/dates';
import { MEMOIR_PAGE, memoirPage } from '../domain/memoir';
import { groupMemoir, type MemoirGrouping } from '../domain/plan';
import type { AllData, MemoirEntry } from '../domain/types';
import { useI18n } from '../i18n';
import { IconPlus } from '../ui/icons';
import { useDelete } from '../ui/data';
import { Empty, Segmented, Sheet } from '../ui/parts';
import { TopBar } from '../ui/TopBar';

export function Memoir({ data }: { data: AllData }) {
  const { t, fmt } = useI18n();
  const [by, setBy] = useState<MemoirGrouping>('day');
  const [editing, setEditing] = useState<MemoirEntry | 'new' | null>(null);
  const [shown, setShown] = useState(MEMOIR_PAGE);

  // Grouped once per change of the memoir, not on every tick elsewhere; only
  // the newest groups are drawn, more on request.
  const groups = useMemo(() => groupMemoir(data.memoir, by, (d) => weekOf(d)[0]), [data.memoir, by]);
  const visible = memoirPage(groups, shown);
  const heading = (key: string) =>
    by === 'day' ? fmt(key, t.dates.full) : by === 'week' ? t.weekLabel(fmt(key, t.dates.weekFrom), fmt(weekOf(key)[6], t.dates.weekTo)) : key;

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

        {visible.shown.map((g, gi) => (
          <section key={g.key} className="card">
            <header className="card-head"><h2>{heading(g.key)}</h2></header>
            {g.entries.map((e) => (
              <button key={e.id} type="button" className="row memoir-row" onClick={() => setEditing(e)}>
                {by !== 'day' && <span className="memoir-date">{fmt(e.date, t.dates.shortYear)}</span>}
                <span className="memoir-text">{e.text}</span>
              </button>
            ))}
            {gi === visible.shown.length - 1 && visible.hidden > 0 && (
              <button type="button" className="lists-more" onClick={() => setShown((n) => n + MEMOIR_PAGE)}>
                {t.memoirEarlier}
              </button>
            )}
          </section>
        ))}
        {groups.length === 0 && <Empty>{t.noMemoir}</Empty>}
      </main>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={t.tabs.memoir}>
        {editing && <EntryForm key={editing === 'new' ? 'new' : editing.id} entry={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      </Sheet>
    </>
  );
}

function EntryForm({ entry, onClose }: { entry?: MemoirEntry; onClose: () => void }) {
  const { t } = useI18n();
  const del = useDelete();
  const [date, setDate] = useState(entry?.date ?? today());
  const [text, setText] = useState(entry?.text ?? '');
  async function save() {
    if (!text.trim()) return;
    if (entry) await update<MemoirEntry>('memoir', entry.id, { date, text: text.trim() });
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
