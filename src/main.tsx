import { configure } from 'mobx';
import { App, restoreView } from './app/App';
import { backFromSwitch, CLASSIC, startLook } from './app/look';
import { startSize } from './app/size';
import { startFollow } from './features/combat/follow';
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

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// The sheet is a mutable store by design: rules and handlers write fields directly.
configure({ enforceActions: 'never' });

// Each design brings its own stylesheets, so only the one in use may load. Two separate functions, not one `a ? import() :
// import()`: the bundler would preload the styles of both.
const DESIGNS = {
  new: () => import('./app/design'),
  old: () => import('./classic'),
};

async function boot() {
  const [{ design }] = await Promise.all([DESIGNS[CLASSIC ? 'old' : 'new'](), initI18n()]);
  initRoster();
  load();
  startLook();
  startSize();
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
  const switched = backFromSwitch();
  // A reload in the middle of a fight lands back in it.
  if (!back && !switched && dmWasOpen()) ui.dm = true;
  else if (back === 'settings') ui.settings = true;
  else if (switched) ui.look = true;
  else if (back === 'chars' || ROSTER.list.length > 1) ui.charSelect = true;
  initParty();
  startLink();
  startFollow();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App design={design} />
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
