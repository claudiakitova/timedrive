import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { isNativeApp } from './domain/platform';
import App from './App';
import { I18nProvider } from './i18n';
import { ToastProvider } from './ui/data';
import { DriveSyncProvider } from './sync/DriveSync';
import './index.css';

// iOS resumes a Home Screen app instead of restarting it, so a check only at
// startup can leave an old version running for weeks. Check again whenever
// the app comes back to the screen; registerSW reloads the page once a new
// version has been installed.
// The App Store app carries its own files and updates through the store.
if (!isNativeApp()) registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && navigator.onLine) registration.update().catch(() => {});
    });
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <ToastProvider>
        <DriveSyncProvider>
          <App />
        </DriveSyncProvider>
      </ToastProvider>
    </I18nProvider>
  </StrictMode>,
);
