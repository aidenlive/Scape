import { openDB, type IDBPDatabase } from 'idb';
import { SYNC_TABLES, type SyncOp } from '@aidenlive/scape-core';

/**
 * Local database (IndexedDB). One database per server + account so switching
 * accounts never mixes libraries. Everything the UI shows comes from here
 * first; the network only fills it in.
 */
export interface OutboxEntry { seq?: number; op: SyncOp }

export interface PendingUpload {
  id: string; // local id
  versionId: string;
  trackId: string;
  file: Blob;
  filename: string;
  size: number;
  uploadId: string | null;
  createdAt: number;
  error: string | null;
}

export interface CachedAudio {
  key: string; // blob id
  iv: Uint8Array;
  data: ArrayBuffer; // AES-GCM ciphertext
  mime: string;
  size: number;
  at: number;
  lastPlayed: number;
  pinned: boolean; // explicitly downloaded vs. opportunistic cache
}

export type LocalDB = IDBPDatabase;

let current: { name: string; db: LocalDB } | null = null;

export async function openLocal(serverKey: string, userId: string): Promise<LocalDB> {
  const name = `scape:${serverKey || 'local'}:${userId}`;
  if (current?.name === name) return current.db;
  current?.db.close();
  const db = await openDB(name, 2, {
    upgrade(d, old) {
      if (old < 1) {
        for (const t of SYNC_TABLES) d.createObjectStore(t, { keyPath: 'id' });
        d.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
        d.createObjectStore('meta');
        d.createObjectStore('audio', { keyPath: 'key' });
        d.createObjectStore('images');
        d.createObjectStore('pending', { keyPath: 'id' });
        d.createObjectStore('keys');
      }
      if (old < 2) {
        d.createObjectStore('studio', { keyPath: 'id' });
        d.createObjectStore('studioClips');
      }
    },
  });
  current = { name, db };
  return db;
}

export function localDB(): LocalDB {
  if (!current) throw new Error('local database not open');
  return current.db;
}

export function hasLocalDB(): boolean {
  return !!current;
}

export async function closeLocal() {
  current?.db.close();
  current = null;
}

export async function deleteLocal(serverKey: string, userId: string) {
  await closeLocal();
  indexedDB.deleteDatabase(`scape:${serverKey || 'local'}:${userId}`);
}

/**
 * Device-bound AES-GCM key for offline audio. Non-extractable: the raw key
 * material never leaves the browser's key store, so copying the IndexedDB
 * files off the device does not yield playable audio.
 */
export async function deviceKey(): Promise<CryptoKey> {
  const db = localDB();
  let key = (await db.get('keys', 'audio')) as CryptoKey | undefined;
  if (!key) {
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await db.put('keys', key, 'audio');
  }
  return key;
}
