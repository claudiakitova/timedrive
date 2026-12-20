import { Component, useState, type ReactNode } from 'react';
import { exportToFile } from '../data/transfer';
import { useI18n } from '../i18n';
import { Card } from './parts';
import { TopBar } from './TopBar';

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

function ScreenFailed() {
  const { t } = useI18n();
  const [exportFailed, setExportFailed] = useState(false);
  // Saving can fail too (the database may be what broke). Say so, instead of
  // leaving a button that does nothing.
  const save = () => exportToFile().then(() => setExportFailed(false), () => setExportFailed(true));
  return (
    <>
      <TopBar center={<span className="topbar-title">{t.appName}</span>} />
      <main className="screen">
      <Card>
        <p className="prose">{t.screenFailed}</p>
        <button type="button" className="row link-row" onClick={() => void save()}>
          <span className="row-title">{t.exportData}</span>
        </button>
        {exportFailed && <p className="error" role="alert">{t.exportFailed}</p>}
      </Card>
      </main>
    </>
  );
}
