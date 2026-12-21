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
// Red only once a month of plans has no copy off this device: before that a
// warning on every visit to More is noise, and a person learns to skip it.
const MONTH_MS = 30 * 86_400_000;

export function safety({ records, firstAt, lastExportAt, drive, lastSyncAt, now }: SafetyInput): Safety {
  if (drive === 'reconnect' || drive === 'error') return { say: 'driveStuck', at: lastSyncAt, warn: true };
  if (drive === 'synced' && lastSyncAt) return { say: 'drive', at: lastSyncAt, warn: false };
  if (drive !== 'off') return lastSyncAt ? { say: 'drive', at: lastSyncAt, warn: false } : { say: 'driveNow', warn: false };
  if (records === 0) return { say: 'empty', warn: false };
  const age = firstAt ? now - Date.parse(firstAt) : 0;
  if (lastExportAt) {
    const since = now - Date.parse(lastExportAt);
    return { say: since > WEEK_MS ? 'exportOld' : 'exported', at: lastExportAt, warn: since > MONTH_MS && age > MONTH_MS };
  }
  // Until there is a week of plans, there is little to lose: say it calmly.
  return age < WEEK_MS ? { say: 'new', warn: false } : { say: 'onlyHere', warn: age > MONTH_MS };
}
