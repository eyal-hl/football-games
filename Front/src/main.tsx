import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/global.css';
import { track } from './components/track';
import { startErrorReports } from './components/errorReports';

// Crashes are counted (no details leave the browser), so we notice breakage without waiting for a report.
window.addEventListener('error', () => track('error/crash'));
window.addEventListener('unhandledrejection', (e) => {
  if ((e.reason as Error | undefined)?.name !== 'AbortError') track('error/unhandled');
});
void startErrorReports(); // with the details, to Sentry, once its DSN is set

// Installable as an app (see public/sw.js); not in development, where it would only get in the way.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`));
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
