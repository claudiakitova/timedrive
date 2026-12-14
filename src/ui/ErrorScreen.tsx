import { Component, type ReactNode } from 'react';
import { makeBackup } from '../domain/backup';
import { readAll } from '../data/store';
import { useI18n } from '../i18n';
import { Card } from './parts';

// If a screen breaks (for example on a record it can't read), only that screen
// is replaced by this message: the tab bar stays, so More (export, copies,
// import) can still be reached, and the data can be saved right here.
export class ScreenGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    return this.state.failed ? <ScreenFailed /> : this.props.children;
  }
}

async function saveCopy() {
  const data = await readAll();
  const file = makeBackup(data, new Date().toISOString());
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `timedrive-${file.exportedAt.slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function ScreenFailed() {
  const { t } = useI18n();
  return (
    <main className="screen">
      <Card>
        <p className="prose">{t.screenFailed}</p>
        <button type="button" className="row link-row" onClick={() => void saveCopy()}>
          <span className="row-title">{t.exportData}</span>
        </button>
      </Card>
    </main>
  );
}
