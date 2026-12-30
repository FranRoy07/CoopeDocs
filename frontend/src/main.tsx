import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ToastProvider } from './components/ToastProvider';
import OfflineBanner from './components/OfflineBanner';
import ErrorBoundary from './components/ErrorBoundary';
import { registerSW } from 'virtual:pwa-register';
import { applyThemePrefs, loadThemePrefs } from './lib/themes';
import { getLanguage } from './lib/i18n';
import { queueLaunchFiles, resolveLaunchFiles, type LaunchFileEntry } from './lib/launchFiles';
import { navigateTo } from './lib/navigation';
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
  files?: LaunchFileEntry[];
}

const launchWindow = window as Window & {
  launchQueue?: { setConsumer: (consumer: (params: LaunchParamsLike) => void) => void };
};

if (launchWindow.launchQueue) {
  launchWindow.launchQueue.setConsumer(async (params) => {
    if (!params.files || params.files.length === 0) return;
    const files = await resolveLaunchFiles(params.files);
    if (files.length === 0) return;
    queueLaunchFiles(files);
    if (window.location.pathname !== '/open-file') {
      // Navegación SPA: un reload perdería los File recibidos del sistema operativo.
      navigateTo('/open-file');
      window.setTimeout(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, 0);
    }
  });
}
