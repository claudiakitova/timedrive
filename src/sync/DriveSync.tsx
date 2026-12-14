import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getMeta, setMeta } from '../data/store';
import { db } from '../data/db';
import { AuthNeeded, currentToken, finishSignIn, googleConfigured, signOut as revoke, startSignIn, whoAmI } from './google';
import { syncWithDrive } from './sync';

export type SyncState = 'off' | 'syncing' | 'synced' | 'reconnect' | 'error';

interface DriveSync {
  available: boolean;
  state: SyncState;
  email?: string;
  lastSyncAt?: string;
  error?: string;
  skipped: number; // damaged records in the Drive file at the last sync
  signIn: () => void;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
}

const Ctx = createContext<DriveSync | null>(null);

// Read the token from the address bar before anything else looks at it.
const returned = finishSignIn();
const SILENT_TRIED = 'timedrive.silentTried';

export function DriveSyncProvider({ children }: { children: ReactNode }) {
  const enabled = useLiveQuery(() => getMeta<boolean>('driveEnabled'), []);
  const email = useLiveQuery(() => getMeta<string>('driveEmail'), []);
  const lastSyncAt = useLiveQuery(() => getMeta<string>('lastSyncAt'), []);
  // Changes whenever any record changes, so a sync can follow local edits.
  const changeMark = useLiveQuery(async () => {
    const tables = [db.tasks, db.elephants, db.dailyItems, db.dailyChecks, db.dayPlans, db.memoir, db.rewards];
    const last = await Promise.all(tables.map((t) => t.orderBy('updatedAt').last()));
    return last.map((r) => r?.updatedAt ?? '').sort().pop() ?? '';
  }, []);
  const [state, setState] = useState<SyncState>('off');
  const [error, setError] = useState<string>();
  const [skipped, setSkipped] = useState(0);
  const running = useRef(false);

  const syncNow = useCallback(async () => {
    if (running.current) return;
    const token = currentToken();
    if (!token) {
      setState('reconnect');
      return;
    }
    running.current = true;
    setState('syncing');
    try {
      const r = await syncWithDrive(token);
      setSkipped(r.skipped);
      setState('synced');
      setError(undefined);
    } catch (e) {
      if (e instanceof AuthNeeded) setState('reconnect');
      else {
        setState('error');
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      running.current = false;
    }
  }, []);

  // Coming back from Google's sign-in page.
  useEffect(() => {
    if (!returned) return;
    if (returned.ok) {
      sessionStorage.removeItem(SILENT_TRIED);
      const token = currentToken();
      void (async () => {
        await setMeta('driveEnabled', true);
        if (token) await setMeta('driveEmail', await whoAmI(token).catch(() => undefined));
        await syncNow();
      })();
    } else if (returned.error !== 'access_denied') {
      setState('reconnect');
    }
  }, [syncNow]);

  // On opening the app: sync, or get a fresh token without asking if the
  // old one ran out (Google sends it straight back when you're signed in).
  useEffect(() => {
    if (!enabled || returned?.ok) return;
    if (currentToken()) {
      void syncNow();
    } else if (!sessionStorage.getItem(SILENT_TRIED)) {
      sessionStorage.setItem(SILENT_TRIED, '1');
      startSignIn({ silent: true, email });
    } else {
      setState('reconnect');
    }
    // Runs once the setting has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // After local changes settle for a few seconds.
  useEffect(() => {
    if (!enabled || !changeMark || !currentToken()) return;
    const timer = window.setTimeout(() => void syncNow(), 4000);
    return () => window.clearTimeout(timer);
  }, [changeMark, enabled, syncNow]);

  // When the app comes back to the screen, to pick up the other device's edits.
  useEffect(() => {
    if (!enabled) return;
    const onShow = () => document.visibilityState === 'visible' && currentToken() && void syncNow();
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [enabled, syncNow]);

  const value: DriveSync = {
    available: googleConfigured,
    state: enabled ? state : 'off',
    email,
    lastSyncAt,
    error,
    skipped,
    signIn: () => startSignIn({ email }),
    signOut: async () => {
      await revoke();
      await setMeta('driveEnabled', false);
      await setMeta('driveFileId', undefined);
      setState('off');
    },
    syncNow,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useDriveSync(): DriveSync {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDriveSync outside DriveSyncProvider');
  return v;
}
