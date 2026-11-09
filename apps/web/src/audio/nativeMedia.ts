import { engine } from './engine';

/**
 * Bridges the engine to the Android `ScapeMedia` Capacitor plugin, which runs
 * a foreground media service so playback continues with the screen off and
 * exposes notification / headset controls. No-op everywhere else (iOS uses
 * UIBackgroundModes=audio; browsers and macOS use the Media Session API).
 */
interface ScapeMediaPlugin {
  start(o: { title: string; artist: string; album: string; playing: boolean }): Promise<void>;
  update(o: { title: string; artist: string; album: string; playing: boolean }): Promise<void>;
  stop(): Promise<void>;
  addListener(ev: 'action', fn: (d: { action: string }) => void): Promise<{ remove: () => void }> | { remove: () => void };
}

export function installNativeMedia(subscribe: (fn: () => void) => () => void) {
  const plugin = (window as unknown as { Capacitor?: { Plugins?: { ScapeMedia?: ScapeMediaPlugin } } }).Capacitor?.Plugins?.ScapeMedia;
  if (!plugin) return;
  let started = false;
  let last = '';
  void plugin.addListener('action', ({ action }) => {
    if (action === 'play') void engine.resume();
    else if (action === 'pause') engine.pause();
    else if (action === 'next') void engine.next();
    else if (action === 'previous') void engine.previous();
    else if (action === 'stop') engine.pause();
  });
  subscribe(() => {
    const s = engine.state;
    const c = s.current;
    if (!c) {
      if (started) { started = false; last = ''; void plugin.stop().catch(() => {}); }
      return;
    }
    const meta = { title: c.title, artist: c.artist, album: c.context?.title ?? c.versionLabel, playing: s.playing };
    const key = JSON.stringify(meta);
    if (key === last) return;
    last = key;
    if (!started && s.playing) { started = true; void plugin.start(meta).catch(() => {}); }
    else if (started) void plugin.update(meta).catch(() => {});
  });
}
