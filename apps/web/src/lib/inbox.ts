import { platform } from './platform';

/**
 * Ways audio reaches Scape from outside the app:
 *  - Web Share Target (Android / desktop PWA): the service worker stores shared
 *    files in the `scape-inbox` IndexedDB and redirects to /import?shared=1.
 *  - File Handling API (installed desktop PWA): `window.launchQueue`.
 *  - Capacitor (iOS / Android): "Open in Scape" / share intents via appUrlOpen.
 *  - Tauri (macOS): Finder "Open With" → `scape://open-files` event.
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
interface TauriGlobal {
  event?: { listen?: <T>(ev: string, cb: (e: { payload: T }) => void) => Promise<() => void> };
  core?: { invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T> };
}

function basename(p: string): string {
  const clean = decodeURIComponent(p.split('?')[0]);
  return clean.split(/[\\/]/).pop() || 'Audio';
}

type Bytes = ArrayBuffer | Uint8Array | number[] | string;

function decodeBytes(data: Bytes): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data instanceof Uint8Array) return data;
  if (typeof data === 'string') {
    const bin = atob(data);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return Uint8Array.from(data);
}

/**
 * Receive files opened with / shared to the native app. Returns a disposer.
 * No-ops on the plain web build.
 */
export function installNativeFileOpen(onFiles: (files: File[]) => void): () => void {
  const w = window as unknown as { Capacitor?: CapacitorGlobal; __TAURI__?: TauriGlobal };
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

  const tauri = w.__TAURI__;
  if (tauri?.event?.listen && tauri.core?.invoke) {
    const invoke = tauri.core.invoke;
    const unlisten = tauri.event.listen<string[]>('scape://open-files', async ({ payload }) => {
      const files: File[] = [];
      for (const path of payload ?? []) {
        try {
          const bytes = decodeBytes(await invoke<Bytes>('read_file', { path }));
          files.push(new File([bytes as BlobPart], basename(path)));
        } catch (e) {
          console.warn('[inbox] could not read', path, e);
        }
      }
      if (files.length) onFiles(files);
    });
    disposers.push(() => { void unlisten.then((u) => u()); });
    // Files passed on first launch were queued before the webview loaded.
    void invoke<string[]>('pending_open_files').then(async (paths) => {
      if (!paths?.length) return;
      const files: File[] = [];
      for (const path of paths) {
        try { files.push(new File([decodeBytes(await invoke<Bytes>('read_file', { path })) as BlobPart], basename(path))); } catch { /* skip */ }
      }
      if (files.length) onFiles(files);
    }).catch(() => {});
  }

  return () => { for (const d of disposers) d(); };
}
