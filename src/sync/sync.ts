// One round of syncing with Google Drive: read the file there, merge it with
// this device's data, and write whichever side is missing something.

import { getMeta, readAll, setMeta, syncSnapshot, writeAll } from '../data/store';
import { makeBackup, parseBackup, reconcile } from '../domain/backup';
import { emptyData } from '../domain/types';
import { findDataFile, readDataFile, writeDataFile } from './google';

export interface SyncResult {
  pulled: number;
  pushed: boolean;
}

export async function syncWithDrive(token: string): Promise<SyncResult> {
  let fileId = (await getMeta<string>('driveFileId')) ?? (await findDataFile(token));
  let remote = emptyData();
  if (fileId) {
    try {
      remote = parseBackup(await readDataFile(token, fileId)).data;
    } catch (e) {
      // The file was deleted from Drive since: start a new one.
      if (String(e).includes(' 404')) fileId = await findDataFile(token);
      else throw e;
      if (fileId) remote = parseBackup(await readDataFile(token, fileId)).data;
    }
  }

  const local = await readAll();
  const r = reconcile(local, remote);
  if (r.localChanged) {
    await syncSnapshot();
    await writeAll(r.data);
  }
  if (r.remoteChanged || !fileId) {
    fileId = await writeDataFile(token, fileId, JSON.stringify(makeBackup(r.data, new Date().toISOString())));
  }
  await setMeta('driveFileId', fileId);
  await setMeta('lastSyncAt', new Date().toISOString());
  return { pulled: r.pulled, pushed: r.remoteChanged };
}
