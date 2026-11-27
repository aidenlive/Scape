import { platform } from './platform';

/**
 * Ways audio reaches Scape from outside the app:
 *  - Web Share Target (Android / desktop PWA): the service worker stores shared
 *    files in the `scape-inbox` IndexedDB and redirects to /import?shared=1.
 *  - File Handling API (installed desktop PWA): `window.launchQueue`.
 *  - Capacitor (Android): "Open in Scape" / share intents via appUrlOpen.
 */

// --------------------------------------------------------- service worker
let waiting: ServiceWorker | null = null;

export function registerServiceWorker(onUpdate?: () => void): void {
  if (!import.meta.env.PROD || platform.isNative || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const check = (w: ServiceWorker | null) => {
        if (w && navigator.serviceWorker.controller) { waiting = w; onUpdate?.(); }
      };
      check(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => { if (nw.state === 'installed') check(nw); });
      });
      // Look for updates when the app returns to the foreground.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => {}); });
    } catch (e) {
      console.warn('[sw] registration failed', e);
    }
  });
}

export function applyUpdate(): void {
  if (!waiting) { location.reload(); return; }
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    location.reload();
  });
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

// ---------------------------------------------------------- share inbox
function openInbox(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('scape-inbox', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files', { autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Read and clear files handed to the share target. */
export async function consumeSharedFiles(): Promise<File[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openInbox();
  try {
    const rows = await new Promise<{ name: string; type: string; blob: Blob; at: number }[]>((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      const store = tx.objectStore('files');
      const all = store.getAll();
      all.onsuccess = () => { store.clear(); };
      tx.oncomplete = () => resolve(all.result ?? []);
      tx.onerror = () => reject(tx.error);
    });
    return rows.map((r) => (r.blob instanceof File ? r.blob : new File([r.blob], r.name, { type: r.type, lastModified: r.at })));
  } finally {
    db.close();
  }
}

// ------------------------------------------------------- file handling API
interface LaunchParams { files: { getFile(): Promise<File> }[] }
type LaunchQueue = { setConsumer(cb: (p: LaunchParams) => void): void };

/** Files the installed PWA was launched with (resolves once, may be empty). */
export function consumeLaunchFiles(): Promise<File[]> {
  const lq = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue;
  if (!lq) return Promise.resolve([]);
  return new Promise((resolve) => {
    let done = false;
    lq.setConsumer(async (params) => {
      if (done) return;
      done = true;
      const files = await Promise.all((params.files ?? []).map((h) => h.getFile().catch(() => null)));
      resolve(files.filter((f): f is File => !!f));
    });
    // No launch params: the consumer is never called.
    setTimeout(() => { if (!done) { done = true; resolve([]); } }, 1500);
  });
}

// ----------------------------------------------------------- native shells
interface CapListenerHandle { remove: () => void | Promise<void> }
interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  convertFileSrc?: (url: string) => string;
  Plugins?: { App?: { addListener?: (ev: string, cb: (e: { url: string }) => void) => Promise<CapListenerHandle> | CapListenerHandle } };
}
function basename(p: string): string {
  const clean = decodeURIComponent(p.split('?')[0]);
  return clean.split(/[\\/]/).pop() || 'Audio';
}

/**
 * Receive files opened with / shared to the native app. Returns a disposer.
 * No-ops on the plain web build.
 */
export function installNativeFileOpen(onFiles: (files: File[]) => void): () => void {
  const w = window as unknown as { Capacitor?: CapacitorGlobal };
  const disposers: (() => void)[] = [];

  const cap = w.Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.App?.addListener) {
    const handle = cap.Plugins.App.addListener('appUrlOpen', async ({ url }) => {
      if (!url || !/^(file|content):/i.test(url)) return; // deep links are routed elsewhere
      try {
        const src = cap.convertFileSrc ? cap.convertFileSrc(url) : url;
        const res = await fetch(src);
        const blob = await res.blob();
        onFiles([new File([blob], basename(url), { type: blob.type })]);
      } catch (e) {
        console.warn('[inbox] could not read opened file', e);
      }
    });
    disposers.push(() => { void Promise.resolve(handle).then((h) => h?.remove?.()); });
  }

  return () => { for (const d of disposers) d(); };
}
