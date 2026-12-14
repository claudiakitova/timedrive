import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { today } from '../domain/dates';
import type { ISODate } from '../domain/types';
import { useLiveQuery } from 'dexie-react-hooks';
import { readAll, setDone } from '../data/store';
import { alive } from '../domain/plan';
import { emptyData, type AllData, type Task } from '../domain/types';
import { db } from '../data/db';
import { useI18n } from '../i18n';

// The whole planner is small enough to keep in memory: one live query reads
// every table and re-runs whenever anything changes.
export function useData(): AllData & { loaded: boolean } {
  const data = useLiveQuery(() => readAll(), []);
  return { ...(data ?? emptyData()), loaded: Boolean(data) };
}

const ToastCtx = createContext<(msg: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className={`toast${msg ? ' show' : ''}`} role="status" aria-live="polite">{msg}</div>
    </ToastCtx.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastCtx);

// Ticking a task, plus the reward it unlocks, if any.
// eslint-disable-next-line react-refresh/only-export-components
export function useTick() {
  const toast = useToast();
  const { t } = useI18n();
  return async (task: Task, done: boolean) => {
    await setDone(task, done);
    if (!done) return;
    const reward = (await db.rewards.where('afterTaskId').equals(task.id).toArray()).find((r) => alive(r) && !r.claimedAt);
    if (reward) toast(t.rewardEarned(reward.text));
  };
}

// Today's date that moves on by itself: iOS resumes the app instead of
// restarting it, so a screen left open overnight must notice the new day.
// eslint-disable-next-line react-refresh/only-export-components
export function useToday(): ISODate {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const check = () => setDay(today());
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    const timer = window.setInterval(check, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.clearInterval(timer);
    };
  }, []);
  return day;
}
