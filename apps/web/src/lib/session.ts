import { ACCENTS, mergeSettings, type AuthResponse, type MeResponse, type ServerInfo, type Settings, type User } from '@aidenlive/scape-core';
import { api, getToken, serverUrl, setToken, ApiRequestError } from './api';
import { closeLocal, deleteLocal, openLocal } from './db';
import { loadOfflineIndex } from './offline';
import { installLibraryPlayback } from './playback';
import { store } from './store';
import { loadLocal, startSync, stopSync } from './sync';
import { resumeUploads } from './uploads';
import { engine } from '../audio/engine';

const ME_KEY = 'scape.me';
let playbackInstalled = false;

function serverKey(): string {
  return serverUrl() || location.host;
}

export async function fetchServerInfo(): Promise<ServerInfo | null> {
  try {
    const info = await api.get<ServerInfo>('/api/info', { auth: false });
    store.setSession({ serverFeatures: info.features });
    return info;
  } catch {
    return null;
  }
}

export async function boot() {
  applyAppearance(cachedSettings());
  const token = getToken();
  if (!token) { store.setSession({ status: 'signedOut' }); void fetchServerInfo(); return; }
  let me: MeResponse | null = null;
  try {
    me = await api.get<MeResponse>('/api/me');
    localStorage.setItem(ME_KEY, JSON.stringify(me));
  } catch (e) {
    if (e instanceof ApiRequestError && (e.status === 401 || e.status === 403)) {
      setToken(null);
      store.setSession({ status: 'signedOut' });
      return;
    }
    // Offline: start from the last known account.
    try { me = JSON.parse(localStorage.getItem(ME_KEY) ?? 'null'); } catch { me = null; }
    store.setSession({ online: false });
    if (!me) { store.setSession({ status: 'signedOut' }); return; }
  }
  await enter(me.user, me.settings);
}

async function enter(user: User, settings: Settings) {
  const merged = mergeSettings(settings);
  await openLocal(serverKey(), user.id);
  store.clear();
  store.setSession({ user, settings: merged });
  applyAppearance(merged);
  applyEngineOptions(merged);
  await loadLocal();
  await loadOfflineIndex();
  if (!playbackInstalled) {
    installLibraryPlayback();
    engine.installMediaSession(() => store.session().settings.playback.skipSeconds);
    playbackInstalled = true;
  }
  store.setSession({ status: 'ready' });
  void fetchServerInfo();
  void startSync();
  void resumeUploads();
}

export async function signIn(email: string, password: string) {
  const r = await api.post<AuthResponse>('/api/auth/login', { email, password }, { auth: false });
  await afterAuth(r);
}

export async function register(email: string, name: string, password: string, inviteCode?: string) {
  const r = await api.post<AuthResponse>('/api/auth/register', { email, name, password, inviteCode }, { auth: false });
  await afterAuth(r);
}

async function afterAuth(r: AuthResponse) {
  setToken(r.token);
  const me = await api.get<MeResponse>('/api/me');
  localStorage.setItem(ME_KEY, JSON.stringify(me));
  await enter(me.user, me.settings);
}

export async function signOut(opts: { wipe?: boolean } = { wipe: true }) {
  const user = store.session().user;
  try { await api.post('/api/auth/logout'); } catch { /* offline */ }
  stopSync();
  engine.stop();
  setToken(null);
  localStorage.removeItem(ME_KEY);
  store.clear();
  if (user && opts.wipe) await deleteLocal(serverKey(), user.id);
  else await closeLocal();
  store.setSession({ status: 'signedOut', user: null });
}

export function setUser(user: User) {
  store.setSession({ user });
  try {
    const me = JSON.parse(localStorage.getItem(ME_KEY) ?? 'null');
    if (me) localStorage.setItem(ME_KEY, JSON.stringify({ ...me, user }));
  } catch { /* ignore */ }
}

let settingsTimer: ReturnType<typeof setTimeout> | null = null;

/** Apply immediately, persist to the server shortly after (debounced). */
export function updateSettings<K extends keyof Settings>(section: K, patch: Partial<Settings[K]>) {
  const cur = store.session().settings;
  const next = { ...cur, [section]: { ...cur[section], ...patch } } as Settings;
  store.setSession({ settings: next });
  applyAppearance(next);
  applyEngineOptions(next);
  try {
    const me = JSON.parse(localStorage.getItem(ME_KEY) ?? 'null');
    if (me) localStorage.setItem(ME_KEY, JSON.stringify({ ...me, settings: next }));
  } catch { /* ignore */ }
  if (settingsTimer) clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => { void api.put('/api/me/settings', store.session().settings).catch(() => {}); }, 600);
}

if (typeof window !== 'undefined') {
  window.addEventListener('scape:settings-changed', async () => {
    try {
      const me = await api.get<MeResponse>('/api/me');
      store.setSession({ settings: mergeSettings(me.settings), user: me.user });
      applyAppearance(store.session().settings);
    } catch { /* offline */ }
  });
  window.addEventListener('scape:unauthorized', () => {
    if (store.session().status === 'ready') void signOut({ wipe: false });
  });
  window.addEventListener('online', () => {
    if (store.session().status === 'ready') void api.put('/api/me/settings', store.session().settings).catch(() => {});
  });
}

function cachedSettings(): Settings {
  try { return mergeSettings(JSON.parse(localStorage.getItem(ME_KEY) ?? 'null')?.settings); } catch { return mergeSettings(null); }
}

function applyEngineOptions(s: Settings) {
  engine.setOptions({
    gapless: s.playback.gapless,
    crossfade: s.playback.crossfadeSeconds,
    resumePosition: s.playback.resumePosition,
    autoplayNext: s.playback.autoplayNext,
    preservePitch: s.playback.preservePitchOnTempo,
    normalize: s.playback.volumeNormalization,
  });
}

const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: light)') : null;
media?.addEventListener('change', () => applyAppearance(store.session().settings));

export function applyAppearance(s: Settings) {
  const root = document.documentElement;
  const a = s.appearance;
  const theme = a.theme === 'system' ? (media?.matches ? 'light' : 'dark') : a.theme;
  root.dataset.theme = theme;
  root.dataset.contrast = a.contrast;
  root.dataset.density = a.density;
  root.dataset.motion = a.reduceMotion === 'system' ? (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduce' : 'full') : a.reduceMotion === 'on' ? 'reduce' : 'full';
  const accent = a.accent in ACCENTS ? a.accent : 'lime';
  root.style.setProperty('--accent', `var(--color-product-accent-${accent})`);
  root.style.setProperty('--text-inverse', `var(--color-product-on-accent-${accent})`);
  root.style.setProperty('--text-scale', String(Math.max(0.875, Math.min(1.5, a.textScale))));
  const meta = document.querySelector('meta[name="theme-color"]:not([media])') ?? (() => { const m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); return m; })();
  meta.setAttribute('content', getComputedStyle(root).getPropertyValue('--color-background').trim());
}
