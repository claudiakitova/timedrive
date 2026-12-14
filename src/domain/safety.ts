// The first line of More: where the person's plans exist besides this
// device, in one plain sentence. Only copies off the device count; the
// automatic copies live in the same browser and go when it goes.

export type SafetySay = 'empty' | 'new' | 'onlyHere' | 'exported' | 'exportOld' | 'drive' | 'driveNow' | 'driveStuck';

export interface Safety {
  say: SafetySay;
  at?: string; // ISO timestamp the sentence names
  warn: boolean;
}

export interface SafetyInput {
  records: number; // records not deleted
  firstAt?: string; // when the oldest of them was made
  lastExportAt?: string;
  drive: 'off' | 'syncing' | 'synced' | 'reconnect' | 'error';
  lastSyncAt?: string;
  now: number;
}

const WEEK_MS = 7 * 86_400_000;

export function safety({ records, firstAt, lastExportAt, drive, lastSyncAt, now }: SafetyInput): Safety {
  if (drive === 'reconnect' || drive === 'error') return { say: 'driveStuck', at: lastSyncAt, warn: true };
  if (drive === 'synced' && lastSyncAt) return { say: 'drive', at: lastSyncAt, warn: false };
  if (drive !== 'off') return lastSyncAt ? { say: 'drive', at: lastSyncAt, warn: false } : { say: 'driveNow', warn: false };
  if (records === 0) return { say: 'empty', warn: false };
  // Until there is a week of plans, there is little to lose: say it calmly.
  const young = !firstAt || now - Date.parse(firstAt) < WEEK_MS;
  if (lastExportAt) {
    const old = now - Date.parse(lastExportAt) > WEEK_MS;
    return { say: old ? 'exportOld' : 'exported', at: lastExportAt, warn: old && !young };
  }
  return young ? { say: 'new', warn: false } : { say: 'onlyHere', warn: true };
}
