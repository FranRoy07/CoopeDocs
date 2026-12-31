import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { saveSharedFiles } from './lib/shareTargetStore';

interface SwExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwFetchEvent extends SwExtendableEvent {
  request: Request;
  respondWith(response: Response | Promise<Response>): void;
}

declare global {
  interface Window {
    __WB_MANIFEST: Array<string | { url: string; revision?: string | null }>;
  }
}

interface SwScope {
  location: Location;
  skipWaiting: () => Promise<void>;
  addEventListener: {
    (type: 'install' | 'activate', listener: (event: SwExtendableEvent) => void): void;
    (type: 'fetch', listener: (event: SwFetchEvent) => void): void;
  };
  clients: { claim: () => Promise<void> };
}

const sw = self as unknown as SwScope;

// Precache del shell de la PWA (el manifiesto lo inyecta vite-plugin-pwa en build).
// La referencia literal `self.__WB_MANIFEST` es el punto de inyección de Workbox.
precacheAndRoute(self.__WB_MANIFEST ?? []);
cleanupOutdatedCaches();

// Fallback SPA offline: cualquier navegación sirve index.html desde caché.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

sw.addEventListener('install', (event) => {
  event.waitUntil(sw.skipWaiting());
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(sw.clients.claim());
});

/**
 * Web Share Target con archivos (Android): el sistema envía un POST
 * multipart/form-data a /share-target. Guardamos los archivos en IndexedDB y
 * redirigimos a /open-file, que los toma con takeSharedTargetFiles().
 */
async function handleShareTarget(request: Request): Promise<Response> {
  try {
    const formData = await request.formData();
    const sharedFiles = formData
      .getAll('files')
      .filter((entry): entry is File => typeof entry !== 'string');
    await saveSharedFiles(sharedFiles);
    if (sharedFiles.length > 0) {
      return Response.redirect(new URL('/open-file?shared=1', sw.location.href).href, 303);
    }
    const redirect = new URL('/', sw.location.href);
    const title = formData.get('title');
    const text = formData.get('text');
    const sharedUrl = formData.get('url');
    if (typeof title === 'string' && title) redirect.searchParams.set('share_title', title);
    if (typeof text === 'string' && text) redirect.searchParams.set('share_text', text);
    if (typeof sharedUrl === 'string' && sharedUrl) redirect.searchParams.set('share_url', sharedUrl);
    return Response.redirect(redirect.href, 303);
  } catch {
    return Response.redirect(new URL('/open-file?share_error=1', sw.location.href).href, 303);
  }
}

sw.addEventListener('fetch', (event) => {
  if (event.request.method !== 'POST') return;
  const url = new URL(event.request.url);
  if (url.pathname !== '/share-target') return;
  event.respondWith(handleShareTarget(event.request));
});
