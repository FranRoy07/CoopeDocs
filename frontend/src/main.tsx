import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ToastProvider } from './components/ToastProvider';
import OfflineBanner from './components/OfflineBanner';
import ErrorBoundary from './components/ErrorBoundary';
import { registerSW } from 'virtual:pwa-register';
import { applyThemePrefs, loadThemePrefs } from './lib/themes';
import { getLanguage } from './lib/i18n';
import './styles/index.css';

applyThemePrefs(loadThemePrefs());
document.documentElement.lang = getLanguage();

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <ToastProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <OfflineBanner />
    </ToastProvider>
  </StrictMode>,
);

registerSW({ immediate: true });

interface LaunchParamsLike {
  files?: File[];
}

const launchWindow = window as Window & {
  launchQueue?: { setConsumer: (consumer: (params: LaunchParamsLike) => void) => void };
  __coopedocsPendingFiles?: File[];
};

if (launchWindow.launchQueue) {
  launchWindow.launchQueue.setConsumer((params) => {
    if (!params.files || params.files.length === 0) return;
    launchWindow.__coopedocsPendingFiles = params.files;
    if (window.location.pathname !== '/open-file') {
      window.location.assign('/open-file');
    }
  });
}
