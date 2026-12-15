import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import LoadBoundary from './components/LoadBoundary';
import { I18nProvider, useI18n } from './i18n';
import './style.css';

/**
 * Guards the whole application, so an error anywhere shows a notice instead of a blank page.
 * @param props Guarded application.
 * @returns The application, or the notice after an error.
 */
const AppBoundary = ({ children }: { children: React.ReactNode }) => {
  const { t } = useI18n();
  return <LoadBoundary message={t('load.appFailed')} fullPage>{children}</LoadBoundary>;
};

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <AppBoundary>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AppBoundary>
    </I18nProvider>
  </React.StrictMode>,
);
