import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { canRestore, getMeta, listSnapshots, putBack, restoreSnapshot } from '../data/store';
import { exportToFile, importFromFile } from '../data/transfer';
import { BackupError } from '../domain/backup';
import { today } from '../domain/dates';
import { tipIndexFor } from '../domain/plan';
import { TABLES, type AllData, type Base } from '../domain/types';
import { safety } from '../domain/safety';
import { recentlyDeleted } from '../domain/deleted';
import { useI18n, type Lang } from '../i18n';
import { tips } from '../i18n/tips';
import { useToast } from '../ui/data';
import { useDriveSync } from '../sync/DriveSync';
import { loadPin } from '../domain/pin';
import { APP_STORE_URL, installHint, isNativeApp, privacyUrl } from '../domain/platform';
import { PinFlow } from '../ui/Pin';
import { Card, Segmented, Sheet } from '../ui/parts';
import { TopBar } from '../ui/TopBar';

const REPO_URL = 'https://github.com/claudiakitova/timedrive';
// Rows drawn at once in Recently deleted; the rest wait until some go back.
const SHOW_DELETED = 200;
// A memoir entry can be a page long; one line of it names it well enough.
const short = (text: string, max = 120) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

export function More({ data, onShowIntro }: { data: AllData; onShowIntro: () => void }) {
  const { t, lang, setLang } = useI18n();
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const snapshots = useLiveQuery(() => listSnapshots(), []) ?? [];
  const lastExport = useLiveQuery(() => getMeta<string>('lastExportAt'), []);
  const [hint] = useState(() => installHint());
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const drive = useDriveSync();
  const [pinOn, setPinOn] = useState(() => loadPin() !== null);
  const [pinMode, setPinMode] = useState<'on' | 'change' | 'off' | null>(null);
  const [now] = useState(() => Date.now());
  // How many records there are, and when the oldest was made.
  const kept = useMemo(() => {
    let records = 0;
    let firstAt: string | undefined;
    for (const table of TABLES) {
      for (const r of data[table] as Base[]) {
        if (r.deletedAt) continue;
        records++;
        if (!firstAt || r.createdAt < firstAt) firstAt = r.createdAt;
      }
    }
    return { records, firstAt };
  }, [data]);

  const deleted = useMemo(() => recentlyDeleted(data, now), [data, now]);
  const [deletedOpen, setDeletedOpen] = useState(false);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null));
  }, []);

  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  const when = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  // "today at 10:42", "yesterday at 21:05", or the date.
  const whenShort = (iso: string) => {
    const d = new Date(iso);
    const time = d.toLocaleTimeString(locale, { timeStyle: 'short' });
    const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
    if (days === 0) return t.todayAt(time);
    if (days === 1) return t.yesterdayAt(time);
    return d.toLocaleDateString(locale, { dateStyle: 'medium' });
  };

  async function importFile(file: File) {
    try {
      const r = await importFromFile(file);
      const first = r.skipped[0];
      toast(first ? t.importSkipped(r.added, r.updated, r.skipped.length, t.recordIn(t.recordKinds[first.table], first.index + 1)) : t.importDone(r.added, r.updated));
    } catch (e) {
      toast(t.importFailed(e instanceof BackupError ? t.importErrors[e.code] : String(e)));
    }
  }

  const safe = safety({ ...kept, lastExportAt: lastExport, drive: drive.available ? drive.state : 'off', lastSyncAt: drive.lastSyncAt, now });
  const glance = (() => {
    const at = safe.at ? whenShort(safe.at) : '';
    switch (safe.say) {
      case 'exported':
      case 'exportOld':
      case 'drive':
        return t.safe[safe.say](at);
      case 'driveStuck':
        return t.safe.driveStuck(safe.at && at);
      default:
        return t.safe[safe.say];
    }
  })();

  return (
    <>
      <TopBar center={<h1 className="topbar-title">{t.tabs.more}</h1>} />
      <main className="screen">
        <Card title={t.backup} hint={<span className={safe.warn ? 'warn' : undefined} data-testid="safe-glance">{glance}</span>}>
          <button type="button" className="row link-row" onClick={() => void exportToFile(undefined, lang).then((r) => r.how === 'downloaded' && toast(t.exportDownloaded(r.name)), () => toast(t.exportFailed))}>
            <span className="row-text">
              <span className="row-title">{t.exportData}</span>
              <span className="row-sub">{t.exportHint}</span>
            </span>
          </button>
          <button type="button" className="row link-row" onClick={() => fileInput.current?.click()}>
            <span className="row-text">
              <span className="row-title">{t.importData}</span>
              <span className="row-sub">{t.importHint}</span>
            </span>
          </button>
          <button type="button" className="row link-row" onClick={() => setDeletedOpen(true)} data-testid="recently-deleted">
            <span className="row-text">
              <span className="row-title">{t.recentlyDeleted}</span>
              <span className="row-sub">{t.recentlyDeletedCount(deleted.length)}</span>
            </span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="text/html,.html,.htm,application/json,.json"
            hidden
            data-testid="import-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = '';
            }}
          />
        </Card>

        <Sheet open={deletedOpen} onClose={() => setDeletedOpen(false)} title={t.recentlyDeleted}>
          <p className="card-hint">{t.recentlyDeletedHint}</p>
          {deleted.length === 0 && <p className="row placeholder static">{t.recentlyDeletedCount(0)}</p>}
          {deleted.slice(0, SHOW_DELETED).map((item) => (
            <div key={`${item.table}-${item.id}`} className="row">
              <span className="row-main static">
                <span className="row-text">
                  <span className="row-title">{short(item.text)}</span>
                  <span className="row-sub">{t.recordKinds[item.table]} · {whenShort(item.deletedAt)}</span>
                </span>
              </span>
              <button
                type="button"
                className="pill small"
                aria-label={`${t.putBack}: ${short(item.text)}`}
                onClick={async () => {
                  await putBack(item.table, item.id);
                  toast(t.putBackDone(short(item.text, 40)));
                }}
              >
                {t.putBack}
              </button>
            </div>
          ))}
          {deleted.length > SHOW_DELETED && <p className="prose muted small">{t.recentlyDeletedShown(SHOW_DELETED)}</p>}
        </Sheet>

        {drive.available && (
          <Card title={t.drive} hint={drive.state === 'off' ? t.driveHint : undefined}>
            {drive.state === 'off' ? (
              <button type="button" className="row link-row" onClick={drive.signIn}>
                <span className="google-g" aria-hidden="true">G</span>
                <span className="row-title">{t.driveSignIn}</span>
              </button>
            ) : (
              <>
                <div className="row">
                  <span className="row-main static">
                    <span className="row-text">
                      <span className="row-title">{drive.email ? t.driveAs(drive.email) : t.driveSignedIn}</span>
                      <span className={`row-sub${drive.state === 'error' || drive.state === 'reconnect' ? ' warn' : ''}`}>
                        {drive.state === 'syncing'
                          ? t.driveSyncing
                          : drive.state === 'reconnect'
                            ? t.driveReconnect
                            : drive.state === 'error'
                              ? t.driveError(drive.error ?? '')
                              : drive.lastSyncAt
                                ? t.driveSynced(when(drive.lastSyncAt))
                                : t.driveNever}
                      </span>
                      {drive.skipped > 0 && <span className="row-sub warn">{t.driveSkipped(drive.skipped)}</span>}
                    </span>
                  </span>
                  {drive.state === 'reconnect' ? (
                    <button type="button" className="pill small" onClick={drive.signIn}>{t.driveReconnectBtn}</button>
                  ) : (
                    <button type="button" className="pill small" disabled={drive.state === 'syncing'} onClick={() => void drive.syncNow()}>
                      {t.driveSyncNow}
                    </button>
                  )}
                </div>
                <p className="prose muted small">{t.driveFile}</p>
                <button type="button" className="row link-row" onClick={() => void drive.signOut()}>
                  <span className="row-text">
                    <span className="row-title">{t.driveSignOut}</span>
                    <span className="row-sub">{t.driveSignOutHint}</span>
                  </span>
                </button>
              </>
            )}
          </Card>
        )}

        <Card title={t.tipOfDay}>
          <p className="prose">{tips[tipIndexFor(today(), tips.length)][lang]}</p>
        </Card>

        <Card title={t.settings}>
          <div className="group-row between">
            <span>{t.language}</span>
            <Segmented<Lang>
              variant="light"
              value={lang}
              onChange={setLang}
              label={t.language}
              options={[
                { value: 'en', label: 'English' },
                { value: 'ru', label: 'Русский' },
              ]}
            />
          </div>
          <button type="button" className="row link-row" onClick={onShowIntro}>{t.showIntro}</button>
        </Card>

        <Card title={t.pin} hint={t.pinHint}>
          {pinOn ? (
            <>
              <button type="button" className="row link-row" onClick={() => setPinMode('change')}>{t.pinChange}</button>
              <button type="button" className="row link-row" onClick={() => setPinMode('off')}>{t.pinOff}</button>
            </>
          ) : (
            <button type="button" className="row link-row" onClick={() => setPinMode('on')}>{t.pinOn}</button>
          )}
        </Card>
        <Sheet className="sheet-center" open={pinMode !== null} onClose={() => setPinMode(null)} title={pinMode === 'off' ? t.pinOff : pinMode === 'change' ? t.pinChange : t.pinOn}>
          {pinMode && (
            <PinFlow
              mode={pinMode}
              onDone={(msg) => {
                setPinMode(null);
                setPinOn(loadPin() !== null);
                if (msg) toast(msg);
              }}
            />
          )}
        </Sheet>

        <Card title={t.snapshots} hint={t.snapshotsHint}>
          {snapshots.map((s) => (
            <div key={s.id} className="row">
              <span className="row-main static">
                <span className="row-text">
                  <span className="row-title">{when(s.takenAt)}</span>
                  <span className="row-sub">{[t.reason[s.reason] ?? s.reason, s.file, t.records(s.records)].filter(Boolean).join(' · ')}</span>
                </span>
              </span>
              {canRestore(s) && <button
                type="button"
                className="pill small"
                onClick={async () => {
                  if (!window.confirm(drive.state === 'off' ? t.restoreQ : `${t.restoreQ} ${t.restoreQDrive}`)) return;
                  await restoreSnapshot(s.id);
                  toast(t.restored);
                }}
              >
                {t.restore}
              </button>}
            </div>
          ))}
          {snapshots.length === 0 && <p className="row placeholder static">{t.noSnapshots}</p>}
        </Card>

        <Card title={t.storage}>
          <p className="prose">{isNativeApp() ? t.storedInApp : persisted ? t.persisted : t.notPersisted}{drive.state !== 'off' && ' ' + t.persistedDrive}</p>
          {hint && (
            <p className="prose muted">
              {hint === 'ios' && <><a href={APP_STORE_URL} target="_blank" rel="noreferrer">{t.appStoreLink}</a>. </>}
              {hint === 'ios' ? t.installHintIos : hint === 'android' ? t.installHintAndroid : t.installHintDesktop}
            </p>
          )}
        </Card>

        <footer className="about">
          <p>{t.notAffiliated}</p>
          <p>
            <a href={REPO_URL} target="_blank" rel="noreferrer">{t.sourceCode}</a> · <a href={privacyUrl(lang, import.meta.env.BASE_URL)} target="_blank" rel="noreferrer">{t.privacy}</a> · {t.version} {__APP_VERSION__}
          </p>
        </footer>
      </main>
    </>
  );
}
