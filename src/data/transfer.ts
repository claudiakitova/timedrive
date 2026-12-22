// Export to a file and import from one, without any screen: More uses these,
// and so can the error screen when a screen has thrown.

import { backupTextFrom, parseBackup, type Skipped } from '../domain/backup';
import { today } from '../domain/dates';
import { readablePage, type PageLang } from '../domain/readable';
import { importBackup, readRaw, setMeta } from './store';

// How a file leaves the device. The browser's own in normal use; tests pass
// their own.
export interface Saver {
  canShare?: (data: ShareData) => boolean;
  share?: (data: ShareData) => Promise<void>;
  download: (blob: Blob, name: string) => void;
}

function browserSaver(): Saver {
  return {
    canShare: navigator.canShare ? (data) => navigator.canShare(data) : undefined,
    share: navigator.share ? (data) => navigator.share(data) : undefined,
    download: (blob, name) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      // Revoked later: some browsers start reading the file after click returns.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
  };
}

export interface ExportOutcome {
  how: 'shared' | 'downloaded' | 'cancelled';
  name: string;
}

// The language the person chose (the same key as src/i18n/index.tsx), for
// callers outside the screens' language context such as the error screen.
function storedLang(): PageLang {
  try {
    return localStorage.getItem('timedrive.lang') === 'ru' ? 'ru' : 'en';
  } catch {
    return 'en';
  }
}

// Saves everything the database holds (damaged records too) as
// timedrive-YYYY-MM-DD.html, a page that reads like the planner in any
// browser and carries the whole backup inside (src/domain/readable.ts), so
// Import loads it back. Google Drive sync keeps its own JSON file. The share
// sheet where there is one (on iPhone
// the way into Files or iCloud Drive), otherwise a download. The download is
// only for browsers without a share sheet: when sharing fails for any reason
// but the person closing it, this throws, so nothing says "saved" when
// nothing was (Dec 2026: a failed share used to fall through to a download
// that iOS ignored, and More still said the copy was made).
export async function exportToFile(saver: Saver = browserSaver(), lang: PageLang = storedLang()): Promise<ExportOutcome> {
  const all = await readRaw();
  const now = new Date().toISOString();
  const type = 'text/html';
  const blob = new Blob([readablePage(all, lang, now)], { type });
  const name = `timedrive-${today()}.html`;
  const file = new File([blob], name, { type });
  if (saver.share && saver.canShare?.({ files: [file] })) {
    try {
      await saver.share({ files: [file], title: name });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return { how: 'cancelled', name };
      throw e;
    }
    await setMeta('lastExportAt', now);
    return { how: 'shared', name };
  }
  saver.download(blob, name);
  await setMeta('lastExportAt', now);
  return { how: 'downloaded', name };
}

export interface ImportOutcome {
  added: number;
  updated: number;
  skipped: Skipped[]; // damaged records left out, in file order
}

// Merges a backup into what is here, after taking a copy. The file is either
// the page Export saves or an older .json backup. Throws BackupError when it
// is refused whole (not ours, not JSON, too new).
export async function importFromFile(file: Blob): Promise<ImportOutcome> {
  const parsed = parseBackup(backupTextFrom(await file.text()));
  const r = await importBackup(parsed, undefined, file instanceof File ? file.name : undefined);
  return { added: r.added, updated: r.updated, skipped: parsed.skipped };
}
