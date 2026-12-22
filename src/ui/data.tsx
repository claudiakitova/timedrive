import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { today } from '../domain/dates';
import type { ISODate } from '../domain/types';
import { useLiveQuery } from 'dexie-react-hooks';
import { putBack, readAll, remove, setDone } from '../data/store';
import { alive } from '../domain/plan';
import { emptyData, type AllData, type TableName, type Task } from '../domain/types';
import { db } from '../data/db';
import { useI18n } from '../i18n';

// The whole planner is small enough to keep in memory: one live query reads
// every table and re-runs whenever anything changes.
export function useData(): AllData & { loaded: boolean } {
  const data = useLiveQuery(() => readAll(), []);
  return { ...(data ?? emptyData()), loaded: Boolean(data) };
}

// A message at the bottom of the screen, optionally with one button (Undo).
// With a button it stays 8 seconds, long enough to read and reach.
export interface ToastAction {
  label: string;
  run: () => void | Promise<void>;
}
type Toast = (msg: string, action?: ToastAction) => void;
const ToastCtx = createContext<Toast>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; action?: ToastAction } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback<Toast>((text, action) => {
    setMsg({ text, action });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), action ? 8000 : 3500);
  }, []);
  const act = () => {
    const a = msg?.action;
    window.clearTimeout(timer.current);
    setMsg(null);
    if (a) void a.run();
  };
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className={`toast${msg ? ' show' : ''}${msg?.action ? ' with-action' : ''}`} role="status" aria-live="polite">
        <span>{msg?.text}</span>
        {msg?.action && (
          <button type="button" className="toast-action" onClick={act}>
            {msg.action.label}
          </button>
        )}
      </div>
    </ToastCtx.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastCtx);

// Deleting anything a person made: it only sets deletedAt (see store.ts), so
// Undo just clears it again, here and, through sync, on every other device.
// eslint-disable-next-line react-refresh/only-export-components
export function useDelete() {
  const toast = useToast();
  const { t } = useI18n();
  return async (table: TableName, id: string, title?: string) => {
    await remove(table, id);
    // A memoir entry can be long: the message names only its start.
    const name = title && title.length > 40 ? `${title.slice(0, 40).trimEnd()}…` : title;
    toast(name ? t.deletedNamed(name) : t.deleted, { label: t.undo, run: () => putBack(table, id) });
  };
}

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
