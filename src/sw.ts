/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

// Keeps the same file name (sw.js) as the original app's worker, so installed binders update onto this one by themselves.
self.skipWaiting();
clientsClaim();

// The app itself (code, styles, fonts, icons) is precached and works offline from the first visit on.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

// Class and heritage art is large: kept once seen, rather than downloaded up front.
registerRoute(
  ({ url }) => /\/(class|race)-art\/|\/spell-[a-z]+-[^/]+\.webp$/.test(url.pathname),
  new CacheFirst({ cacheName: 'binder-art', plugins: [new ExpirationPlugin({ maxEntries: 200 })] }),
);

// The stage spells are cast on (PixiJS): a name of its own for every version, so the last few are enough.
registerRoute(
  ({ url }) => /\/cast-stage-[^/]+\.js$/.test(url.pathname),
  new CacheFirst({ cacheName: 'binder-cast', plugins: [new ExpirationPlugin({ maxEntries: 4 })] }),
);

// Monster pictures have a cache of their own, so a DM's hundreds of faces never push a hero's art out. The DM Screen asks for
// the faces when the monster list is opened (keepFaces in features/dm/library.ts): players never download them.
registerRoute(
  ({ url }) => /\/monster-art\//.test(url.pathname),
  new CacheFirst({ cacheName: 'binder-monsters', plugins: [new ExpirationPlugin({ maxEntries: 800 })] }),
);

// The original app's hand-rolled caches.
self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('dnd-5e-binder-')).map(k => caches.delete(k)))),
  );
});
