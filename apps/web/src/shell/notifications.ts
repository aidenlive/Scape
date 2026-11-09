import { useEffect, useSyncExternalStore } from 'react';
import type { Notification } from '@aidenlive/scape-core';
import { api } from '../lib/api';
import { onNotification } from '../lib/sync';
import { store } from '../lib/store';
import { toast } from '../lib/toast';

/** Notification centre state: list + unread count, live via the event stream. */
let items: Notification[] = [];
let unread = 0;
let loaded = false;
const listeners = new Set<() => void>();
let snap = { items, unread };
const publish = () => { snap = { items, unread }; for (const l of listeners) l(); };

export async function loadNotifications() {
  try {
    const r = await api.get<{ items: Notification[]; unread: number }>('/api/notifications');
    items = r.items;
    unread = r.unread;
    loaded = true;
    publish();
  } catch { /* offline */ }
}

export async function markRead(ids?: string[]) {
  const now = Date.now();
  items = items.map((n) => (!ids || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? now } : n));
  unread = ids ? Math.max(0, unread - ids.length) : 0;
  publish();
  try { await api.post('/api/notifications/read', ids ? { ids } : { all: true }); } catch { /* offline */ }
}

export async function clearRead() {
  items = items.filter((n) => !n.readAt);
  publish();
  try { await api.del('/api/notifications'); } catch { /* offline */ }
}

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  onNotification((n) => {
    if (!n) { void loadNotifications(); return; }
    items = [n, ...items.filter((x) => x.id !== n.id)].slice(0, 200);
    unread++;
    publish();
    if (document.visibilityState === 'visible') toast(n.title);
    else if (store.session().settings.notifications.system && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification(n.title, { body: n.body, tag: n.id, icon: '/icon-192.png' }); } catch { /* unsupported */ }
    }
  });
}

export function useNotifications() {
  useEffect(() => { wire(); if (!loaded) void loadNotifications(); }, []);
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => snap);
}

export function useNotificationCount(): number {
  return useNotifications().unread;
}
