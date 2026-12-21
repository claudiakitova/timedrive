import { describe, expect, it } from 'vitest';
import { safety, type SafetyInput } from './safety';

const now = Date.parse('2026-12-14T12:00:00.000Z');
const daysAgo = (n: number) => new Date(now - n * 86_400_000).toISOString();
const at = (over: Partial<SafetyInput>) => safety({ records: 40, firstAt: daysAgo(30), drive: 'off', now, ...over });

describe('safe at a glance', () => {
  it('is calm before there is anything worth keeping', () => {
    expect(at({ records: 0, firstAt: undefined })).toEqual({ say: 'empty', warn: false });
    expect(at({ records: 3, firstAt: daysAgo(1) })).toEqual({ say: 'new', warn: false });
    // An old export on a young planner is not a worry either.
    expect(at({ firstAt: daysAgo(2), lastExportAt: daysAgo(10) }).warn).toBe(false);
  });

  it('turns red only once a month of plans has no copy off this device', () => {
    expect(at({ firstAt: daysAgo(31) })).toEqual({ say: 'onlyHere', warn: true });
    expect(at({ firstAt: daysAgo(29) })).toEqual({ say: 'onlyHere', warn: false });
    expect(at({ firstAt: daysAgo(200), lastExportAt: daysAgo(9) })).toEqual({ say: 'exportOld', at: daysAgo(9), warn: false });
    expect(at({ firstAt: daysAgo(200), lastExportAt: daysAgo(31) })).toEqual({ say: 'exportOld', at: daysAgo(31), warn: true });
  });

  it('names the last export when it is recent', () => {
    expect(at({ lastExportAt: daysAgo(2) })).toEqual({ say: 'exported', at: daysAgo(2), warn: false });
  });

  it('puts Google Drive first when it is on', () => {
    expect(at({ drive: 'synced', lastSyncAt: daysAgo(0) })).toEqual({ say: 'drive', at: daysAgo(0), warn: false });
    expect(at({ drive: 'syncing' })).toEqual({ say: 'driveNow', warn: false });
    expect(at({ drive: 'syncing', lastSyncAt: daysAgo(1) }).say).toBe('drive');
    expect(at({ drive: 'error', lastSyncAt: daysAgo(3), lastExportAt: daysAgo(1) })).toEqual({ say: 'driveStuck', at: daysAgo(3), warn: true });
    expect(at({ drive: 'reconnect', records: 0 }).say).toBe('driveStuck');
  });
});
