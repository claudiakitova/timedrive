import { useState } from 'react';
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

export function Intro({ onDone }: { onDone: () => void }) {
  const { t, lang, setLang } = useI18n();
  const [i, setI] = useState(0);
  const slide = t.intro[i];
  const last = i === t.intro.length - 1;
  return (
    <div className="fullscreen" role="dialog" aria-label={t.aboutMethod}>
      <ScreenBar>
        <button type="button" className="bar-btn" onClick={() => setLang(lang === 'en' ? 'ru' : 'en')}>
          {lang === 'en' ? 'Русский' : 'English'}
        </button>
        <button type="button" className="bar-btn" onClick={onDone}>{t.introSkip}</button>
      </ScreenBar>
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
      <button type="button" className="wide-btn primary" onClick={() => (last ? onDone() : setI(i + 1))}>
        {last ? t.introStart : t.introNext}
      </button>
      </div>
    </div>
  );
}
