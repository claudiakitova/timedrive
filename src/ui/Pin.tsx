import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import {
  checkPin, clearFails, clearPin, loadFails, loadPin, makePin, PIN_LENGTH, RESET_DELAY_MS,
  resetDue, saveFails, savePin, waitLeftMs,
} from '../domain/pin';
import { ScreenBar } from './parts';

// Four dots and a number pad. Also takes digits from a keyboard.
function PinPad({ title, error, disabled, onDone }: { title: string; error?: string; disabled?: boolean; onDone: (pin: string) => void }) {
  const { t } = useI18n();
  const [pin, setPinState] = useState('');
  const current = useRef('');
  const setPin = (p: string) => {
    current.current = p;
    setPinState(p);
  };

  const press = useCallback(
    (d: string) => {
      const p = current.current;
      if (disabled || p.length >= PIN_LENGTH) return;
      const next = p + d;
      setPin(next);
      if (next.length === PIN_LENGTH) {
        setTimeout(() => {
          setPin('');
          onDone(next);
        }, 120);
      }
    },
    [disabled, onDone],
  );
  const back = () => setPin(current.current.slice(0, -1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [press]);

  return (
    <div className="pinpad">
      <p className="pin-title">{title}</p>
      <div className={`pin-dots${error ? ' shake' : ''}`} aria-label={`${pin.length} / ${PIN_LENGTH}`} data-testid="pin-dots">
        {Array.from({ length: PIN_LENGTH }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}
      </div>
      <p className="pin-error" role="alert">{error ?? ''}</p>
      <div className="pin-keys">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0'].map((d, i) =>
          d ? (
            <button key={i} type="button" className="pin-key" disabled={disabled} onClick={() => press(d)}>{d}</button>
          ) : (
            <span key={i} />
          ),
        )}
        <button type="button" className="pin-key pin-del" aria-label={t.pinDelete} onClick={back}>⌫</button>
      </div>
    </div>
  );
}

// The screen shown instead of the app while it is locked.
export function PinLock({ onUnlock }: { onUnlock: () => void }) {
  const { t, lang, setLang } = useI18n();
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const [forgot, setForgot] = useState(false);
  const [rec, setRec] = useState(loadPin);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // A forgotten PIN whose 24 hours are up is removed.
  useEffect(() => {
    if (!rec || resetDue(rec, now)) {
      clearPin();
      onUnlock();
    }
  }, [rec, now, onUnlock]);

  const wait = Math.ceil(waitLeftMs(loadFails(), now) / 1000);

  async function tryPin(pin: string) {
    if (!rec || waitLeftMs(loadFails(), Date.now()) > 0) return;
    if (await checkPin(pin, rec)) {
      clearFails();
      if (rec.resetAt) savePin({ ...rec, resetAt: undefined });
      onUnlock();
      return;
    }
    const f = loadFails();
    saveFails({ count: (f?.count ?? 0) + 1, lastAt: Date.now() });
    setError(t.pinWrong);
    setNow(Date.now());
  }

  const when = (ms: number) =>
    new Date(ms).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });

  return (
    <div className="fullscreen">
      <ScreenBar>
        <button type="button" className="bar-btn" onClick={() => setLang(lang === 'en' ? 'ru' : 'en')}>
          {lang === 'en' ? 'Русский' : 'English'}
        </button>
      </ScreenBar>
      <main className="lock" aria-label={t.pinEnter}>
        <p className="lock-name">{t.appName}</p>
        <PinPad title={t.pinEnter} disabled={wait > 0} error={wait > 0 ? t.pinWait(wait) : error} onDone={(p) => void tryPin(p)} />
        {rec?.resetAt ? (
          <p className="lock-note">{t.pinResetAt(when(rec.resetAt))}</p>
        ) : forgot ? (
          <div className="lock-note">
            <p>{t.pinForgotBody}</p>
            <button
              type="button"
              className="wide-btn"
              onClick={() => {
                if (!rec) return;
                const next = { ...rec, resetAt: Date.now() + RESET_DELAY_MS };
                savePin(next);
                setRec(next);
              }}
            >
              {t.pinForgotGo}
            </button>
            <button type="button" className="link-btn" onClick={() => setForgot(false)}>{t.cancel}</button>
          </div>
        ) : (
          <>
            <button type="button" className="link-btn" onClick={() => setForgot(true)}>{t.pinForgot}</button>
            <p className="lock-note">{t.pinForgotLine}</p>
          </>
        )}
      </main>
    </div>
  );
}

type Step = 'current' | 'new' | 'repeat';

// Turning the PIN on, changing it or turning it off, inside a sheet.
export function PinFlow({ mode, onDone }: { mode: 'on' | 'change' | 'off'; onDone: (message?: string) => void }) {
  const { t } = useI18n();
  const [step, setStep] = useState<Step>(mode === 'on' ? 'new' : 'current');
  const [first, setFirst] = useState('');
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const wait = Math.ceil(waitLeftMs(loadFails(), now) / 1000);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  async function done(pin: string) {
    setError(undefined);
    if (step === 'current') {
      const rec = loadPin();
      if (!rec || waitLeftMs(loadFails(), Date.now()) > 0) return;
      if (!(await checkPin(pin, rec))) {
        const f = loadFails();
        saveFails({ count: (f?.count ?? 0) + 1, lastAt: Date.now() });
        setNow(Date.now());
        setError(t.pinWrong);
        return;
      }
      clearFails();
      if (mode === 'off') {
        clearPin();
        onDone(t.pinRemoved);
      } else setStep('new');
    } else if (step === 'new') {
      setFirst(pin);
      setStep('repeat');
    } else if (pin === first) {
      savePin(await makePin(pin));
      clearFails();
      onDone(mode === 'on' ? t.pinSet : t.pinChanged);
    } else {
      setFirst('');
      setStep('new');
      setError(t.pinMismatch);
    }
  }

  const title = step === 'current' ? t.pinCurrent : step === 'new' ? t.pinNew : t.pinRepeat;
  return (
    <div className="pin-sheet">
      <PinPad key={step} title={title} disabled={wait > 0} error={wait > 0 ? t.pinWait(wait) : error} onDone={(p) => void done(p)} />
    </div>
  );
}
