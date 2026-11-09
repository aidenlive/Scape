/**
 * Platform detection. The same web build runs in browsers, in Capacitor
 * (iOS, iPadOS, Android) and in Tauri (macOS). UI adapts conventions —
 * modifier keys, safe areas, titlebar drag regions — from this.
 */
type W = Window & { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string }; __TAURI_INTERNALS__?: unknown };

const w = (typeof window !== 'undefined' ? window : {}) as W;
const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';

const capacitor = !!w.Capacitor?.isNativePlatform?.();
const capPlatform = w.Capacitor?.getPlatform?.() ?? 'web';
const tauri = !!w.__TAURI_INTERNALS__;

const isIOS = capPlatform === 'ios' || /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
const isAndroid = capPlatform === 'android' || /Android/.test(ua);
const isMac = !isIOS && /Macintosh|Mac OS X/.test(ua);

export const platform = {
  isNative: capacitor || tauri,
  shell: (capacitor ? 'capacitor' : tauri ? 'tauri' : 'web') as 'capacitor' | 'tauri' | 'web',
  os: (isIOS ? 'ios' : isAndroid ? 'android' : isMac ? 'macos' : /Windows/.test(ua) ? 'windows' : 'linux') as 'ios' | 'android' | 'macos' | 'windows' | 'linux',
  isApple: isIOS || isMac,
  isTouch: typeof window !== 'undefined' && matchMedia?.('(pointer: coarse)').matches,
  get clientName() {
    return `scape-${capacitor ? capPlatform : tauri ? 'macos' : 'web'}/1.0`;
  },
  modKey: isIOS || isMac ? '⌘' : 'Ctrl',
};

if (typeof document !== 'undefined') {
  document.documentElement.dataset.os = platform.os;
  document.documentElement.dataset.shell = platform.shell;
}

/** Light haptic tick where supported (Android vibrate; iOS via Capacitor plugin if present). */
export function haptic(kind: 'light' | 'medium' | 'success' = 'light') {
  const cap = (w as unknown as { Capacitor?: { Plugins?: { Haptics?: { impact?: (o: { style: string }) => void; notification?: (o: { type: string }) => void } } } }).Capacitor;
  const h = cap?.Plugins?.Haptics;
  if (h) {
    if (kind === 'success') h.notification?.({ type: 'SUCCESS' });
    else h.impact?.({ style: kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
    return;
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator && platform.os === 'android') navigator.vibrate(kind === 'medium' ? 12 : 6);
}
