import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import './index.css';
import App from './App.jsx';
import { I18nProvider } from './i18n/I18nContext.tsx';
import { isNativePlatform } from './domain/runtimeConfig.ts';

const isPublicWebHost =
  typeof window !== 'undefined' &&
  !isNativePlatform() &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <I18nProvider>
      <App />
      {isPublicWebHost && <Analytics />}
    </I18nProvider>
  </StrictMode>,
);
