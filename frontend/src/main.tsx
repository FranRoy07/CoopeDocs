import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ToastProvider } from './components/ToastProvider';
import OfflineBanner from './components/OfflineBanner';
import { registerSW } from 'virtual:pwa-register';
import { applyThemePrefs, loadThemePrefs } from './lib/themes';
import './styles/index.css';

applyThemePrefs(loadThemePrefs());

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <ToastProvider>
      <App />
      <OfflineBanner />
    </ToastProvider>
  </StrictMode>,
);

registerSW({ immediate: true });
