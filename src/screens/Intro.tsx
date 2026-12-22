import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getMeta, setMeta } from '../data/store';
import { today } from '../domain/dates';
import { anyAnswer, nextStep, saveFirstDay, type FirstDayAnswers, type FirstDayStep } from '../domain/firstDay';
import { useI18n } from '../i18n';
import { Badge, IconGoals, IconMemoir, IconPlan } from '../ui/icons';
import { ScreenBar } from '../ui/parts';

const art = [
  <IconPlan key="0" width={64} height={64} />,
  <span key="1" className="intro-times">09:00<br /><small>…</small></span>,
  <Badge key="2" kind="frog" />,
  <IconGoals key="3" width={64} height={64} />,
  <IconMemoir key="4" width={64} height={64} />,
  <svg key="5" width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <rect x="5" y="10.5" width="14" height="10" rx="2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    <circle cx="12" cy="15.5" r="1.3" fill="currentColor" />
  </svg>,
];

// The pages, then, for a new person only, the first day made of questions.
// "Show the introduction again" in More (introSeen already set) shows the
// pages alone.
export function Intro({ onDone }: { onDone: () => void }) {
  const { t, lang, setLang } = useI18n();
  const seen = useLiveQuery(() => getMeta<boolean>('introSeen').then((v) => v ?? false), []);
  // The first day was already made (the app was closed on its last screen):
  // go straight to the plan instead of asking again.
  const saved = useLiveQuery(() => getMeta<boolean>('firstDaySaved').then((v) => v ?? false), []);
  const [i, setI] = useState(0);
  const [asking, setAsking] = useState(false);
  const slide = t.intro[i];
  const last = i === t.intro.length - 1;
  const endPages = () => (seen === false && !saved ? setAsking(true) : onDone());

  return (
    <div className="fullscreen" role="dialog" aria-label={asking ? t.firstDay.title : t.aboutMethod}>
      <ScreenBar>
        <button type="button" className="bar-btn" onClick={() => setLang(lang === 'en' ? 'ru' : 'en')}>
          {lang === 'en' ? 'Русский' : 'English'}
        </button>
        {!asking && <button type="button" className="bar-btn" onClick={endPages}>{t.introSkip}</button>}
      </ScreenBar>
      {asking ? (
        <FirstDay onDone={onDone} />
      ) : (
        <div className="intro">
          <div className="intro-art">{art[i]}</div>
          {/* A fixed-height text area, so the picture doesn't jump between slides. */}
          <div className="intro-text">
            <h1>{slide.title}</h1>
            <p>{slide.body}</p>
          </div>
          <div className="intro-dots" aria-hidden="true">
            {t.intro.map((_, k) => <span key={k} className={k === i ? 'on' : ''} />)}
          </div>
          <button type="button" className="wide-btn primary" onClick={() => (last ? endPages() : setI(i + 1))}>
            {last ? t.introStart : t.introNext}
          </button>
        </div>
      )}
    </div>
  );
}

const stepArt: Record<Exclude<FirstDayStep, 'done'>, ReactNode> = {
  main: <Badge kind="main" />,
  frog: <Badge kind="frog" />,
  elephant: <IconGoals width={64} height={64} />,
  step: <Badge kind="steak" />,
};

// Three short questions, one at a time. Answers are saved together at the
// end, so leaving halfway and coming back never makes the same task twice.
function FirstDay({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const q = t.firstDay;
  const [step, setStep] = useState<FirstDayStep>('main');
  const [answers, setAnswers] = useState<FirstDayAnswers>({});
  const [saving, setSaving] = useState(false);

  async function advance(next: FirstDayAnswers) {
    setAnswers(next);
    if (step === 'done') return;
    const to = nextStep(step, next);
    if (to === 'done') {
      if (!anyAnswer(next)) return finish();
      setSaving(true);
      await saveFirstDay(next, today());
      // Remember the answers are saved: leaving on the last screen and coming
      // back must not ask, and save, the same answers again.
      await setMeta('firstDaySaved', true);
      setSaving(false);
    }
    setStep(to);
  }

  function finish() {
    // Plan on today: App follows the address, so no change to App is needed.
    if (location.hash !== '#/plan') location.replace('#/plan');
    onDone();
  }

  if (step === 'done') {
    const rows = [
      { label: q.labels.main, text: answers.main?.trim() },
      { label: q.labels.frog, text: answers.frog?.trim() },
      { label: q.labels.elephant, text: answers.elephant?.trim() },
      { label: q.labels.steak, text: answers.elephant?.trim() ? answers.step?.trim() : undefined },
    ].filter((r) => r.text);
    return (
      <div className="intro">
        <div className="intro-art"><IconPlan width={64} height={64} /></div>
        <div className="intro-text">
          <h1>{q.done}</h1>
          {rows.length > 0 && (
            <ul className="intro-day">
              {rows.map((r) => (
                <li key={r.label}><span>{r.label}</span> {r.text}</li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" className="wide-btn primary" onClick={finish} autoFocus>{q.open}</button>
      </div>
    );
  }

  const field = step;
  const question = q[step];
  const note = { main: q.mainNote, frog: q.frogNote, elephant: q.elephantNote, step: q.stepNote(answers.elephant?.trim() ?? '') }[step];
  return (
    <form
      className="intro"
      onSubmit={(e) => {
        e.preventDefault();
        const value = (e.currentTarget.elements.namedItem('answer') as HTMLInputElement).value;
        void advance({ ...answers, [field]: value });
      }}
    >
      <div className="intro-art">{stepArt[step]}</div>
      <div className="intro-text">
        <h1 id="first-day-q">{question}</h1>
        <p>{note}</p>
        {/* key: a fresh, empty field for each question */}
        <input key={step} name="answer" className="intro-answer" aria-labelledby="first-day-q" placeholder={q.answer} autoFocus enterKeyHint="next" maxLength={400} />
      </div>
      <button type="submit" className="wide-btn primary" disabled={saving}>{q.next}</button>
      <button type="button" className="link-btn intro-skip" disabled={saving} onClick={() => void advance({ ...answers, [field]: '' })}>{q.skip}</button>
    </form>
  );
}
