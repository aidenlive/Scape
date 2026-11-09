import { useSyncExternalStore } from 'react';

export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
  action?: { label: string; run: () => void };
  progress?: number;
}

let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const notify = () => { for (const l of listeners) l(); };

export function toast(message: string, opts: Partial<Omit<Toast, 'id' | 'message'>> & { duration?: number } = {}): number {
  const id = ++seq;
  toasts = [...toasts.slice(-3), { id, message, tone: opts.tone ?? 'info', action: opts.action, progress: opts.progress }];
  notify();
  const duration = opts.duration ?? (opts.tone === 'error' ? 6000 : opts.action ? 6000 : 3200);
  if (duration > 0) setTimeout(() => dismiss(id), duration);
  return id;
}

export function updateToast(id: number, patch: Partial<Omit<Toast, 'id'>>) {
  toasts = toasts.map((t) => (t.id === id ? { ...t, ...patch } : t));
  notify();
}

export function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  notify();
}

export function useToasts(): Toast[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => toasts, () => toasts);
}

export function errorMessage(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as Error).message);
  return 'Something went wrong.';
}
