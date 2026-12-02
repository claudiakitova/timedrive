import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { I18nProvider } from './i18n';
import { ToastProvider } from './ui/data';
import { DriveSyncProvider } from './sync/DriveSync';
import './index.css';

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
