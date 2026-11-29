/**
 * Service worker (A0). injectManifest strategy: Workbox modules are bundled by name, so builds work from
 * any path (generateSW broke on the apostrophe in the local project path).
 * Precaches the versioned app shell + bundled content/illustrations for offline use. Never touches IndexedDB,
 * so learner data survives updates. Activation of a new version waits for the app's explicit "Update now".
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

type ManifestEntry = { url: string; revision: string | null };
type SW = { __WB_MANIFEST: ManifestEntry[]; skipWaiting(): Promise<void>; addEventListener(t: 'message', fn: (e: { data?: { type?: string } }) => void): void };
declare const self: SW;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }));

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
