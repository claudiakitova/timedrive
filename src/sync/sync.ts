// One round of syncing with Google Drive: read the file there, merge it with
// this device's data, and write whichever side is missing something.

import { getMeta, putAll, readAll, setMeta, syncSnapshot } from '../data/store';
import { makeBackup, parseBackup, reconcile, withSkipped, type ParsedBackup } from '../domain/backup';
import { emptyData } from '../domain/types';
import { findDataFile, readDataFile, writeDataFile } from './google';

export interface SyncResult {
  pulled: number;
  pushed: boolean;
  // Damaged records in the Drive file. They never reach this device; the
  // file keeps them as they are, so nothing in Drive is ever lost to a sync.
  skipped: number;
}

export async function syncWithDrive(token: string): Promise<SyncResult> {
  let fileId = (await getMeta<string>('driveFileId')) ?? (await findDataFile(token));
  let remote: ParsedBackup | undefined;
  if (fileId) {
    try {
      remote = parseBackup(await readDataFile(token, fileId));
    } catch (e) {
      // The file was deleted from Drive since: start a new one.
      if (String(e).includes(' 404')) fileId = await findDataFile(token);
      else throw e;
      if (fileId) remote = parseBackup(await readDataFile(token, fileId));
    }
  }

  // Good records only, on both sides: what is damaged here stays here, and
  // what is damaged in Drive stays out.
  const local = await readAll();
  const r = reconcile(local, remote?.data ?? emptyData());
  if (r.localChanged) {
    await syncSnapshot();
    await putAll(r.data);
  }
  if (r.remoteChanged || !fileId) {
    const data = withSkipped(r.data, remote?.skipped ?? []);
    fileId = await writeDataFile(token, fileId, JSON.stringify(makeBackup(data, new Date().toISOString())));
  }
  await setMeta('driveFileId', fileId);
  await setMeta('lastSyncAt', new Date().toISOString());
  return { pulled: r.pulled, pushed: r.remoteChanged, skipped: remote?.skipped.length ?? 0 };
}
