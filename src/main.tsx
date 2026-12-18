import { configure } from 'mobx';
import { App, restoreView } from './app/App';
import { startLink } from './features/dm/link';
import { dmWasOpen } from './features/dm/open';
import { initDm } from './features/dm/store';
import { I18N, initI18n } from './i18n/i18n';
import { initParty } from './party/party';
import { startDerived } from './store/migrate';
import {
  flushSave,
  initBackupStore,
  initRoster,
  load,
  ROSTER,
  requestPersistentStorage,
  watchSheet,
} from './store/roster';
import { S } from './store/state';
import { ui } from './store/ui';
import '@fontsource/cinzel/500.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/crimson-pro/400.css';
import '@fontsource/crimson-pro/600.css';
import '@fontsource/crimson-pro/400-italic.css';
import './styles/styles.css';
import './styles/immersive.css';
import './styles/dm.css';
import './styles/print.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// The sheet is a mutable store by design: rules and handlers write fields directly.
configure({ enforceActions: 'never' });

async function boot() {
  await initI18n();
  initRoster();
  load();
  startDerived();
  watchSheet();
  initBackupStore();
  requestPersistentStorage();
  restoreView();
  initDm();
  // For support and the parity checks: the live sheet, from the console.
  Object.assign(window, { binder: { S } });
  // With a real choice to make (2+ heroes), boot lands on the roster; with one, straight to play. The one exception is
  // the reload that follows a language switch: that returns to the screen it was made on.
  const back = I18N.consumeReload();
  // A reload in the middle of a fight lands back in it.
  if (!back && dmWasOpen()) ui.dm = true;
  else if (back === 'settings') ui.settings = true;
  else if (back === 'chars' || ROSTER.list.length > 1) ui.charSelect = true;
  initParty();
  startLink();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  // A pending debounced save must not be lost with the page.
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
}
boot();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));
}
