// Export to a file and import from one, without any screen: More uses these,
// and so can the error screen when a screen has thrown.

import { makeBackup, parseBackup, type Skipped } from '../domain/backup';
import { today } from '../domain/dates';
import { importBackup, readRaw, setMeta } from './store';

// Saves everything the database holds (damaged records too) as
// timedrive-YYYY-MM-DD.json: the share sheet where there is one (on iPhone
// the way into Files or iCloud Drive), otherwise a download. False if the
// person closed the share sheet.
export async function exportToFile(): Promise<boolean> {
  const all = await readRaw();
  const now = new Date().toISOString();
  const blob = new Blob([JSON.stringify(makeBackup(all, now), null, 2)], { type: 'application/json' });
  const name = `timedrive-${today()}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      await setMeta('lastExportAt', now);
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
  await setMeta('lastExportAt', now);
  return true;
}

export interface ImportOutcome {
  added: number;
  updated: number;
  skipped: Skipped[]; // damaged records left out, in file order
}

// Merges a backup file into what is here, after taking a copy. Throws
// BackupError when the file is refused whole (not JSON, not ours, too new).
export async function importFromFile(file: Blob): Promise<ImportOutcome> {
  const parsed = parseBackup(await file.text());
  const r = await importBackup(parsed);
  return { added: r.added, updated: r.updated, skipped: parsed.skipped };
}
