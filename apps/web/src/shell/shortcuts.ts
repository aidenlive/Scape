import { useEffect } from 'react';
import { engine } from '../audio/engine';
import { store } from '../lib/store';
import { platform } from '../lib/platform';
import { announce } from '../components/ui';
import { formatTime } from '@aidenlive/scape-core';

export const SHORTCUT_LABELS: Record<string, string> = {
  playPause: 'Play / pause', seekBack: 'Seek back', seekForward: 'Seek forward', previous: 'Previous track', next: 'Next track',
  volumeUp: 'Volume up', volumeDown: 'Volume down', mute: 'Mute', loop: 'Toggle loop', loopIn: 'Set loop start', loopOut: 'Set loop end',
  clearLoop: 'Clear loop', pitchUp: 'Pitch up', pitchDown: 'Pitch down', tempoUp: 'Tempo up', tempoDown: 'Tempo down',
  resetPlayback: 'Reset pitch / tempo / speed', addNote: 'Add note at playhead', search: 'Search', upload: 'Upload', nowPlaying: 'Now playing',
  visualizer: 'Visualizer', help: 'Keyboard shortcuts',
};

const CODE: Record<string, string> = { Equal: '=', Minus: '-', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Slash: '/', Space: 'Space', Comma: ',', Period: '.' };

export function comboFromEvent(e: KeyboardEvent): string {
  const mod = platform.isApple ? e.metaKey : e.ctrlKey;
  let base = CODE[e.code] ?? (/^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.key);
  if (base === ' ') base = 'Space';
  const parts = [mod ? 'Mod' : '', e.shiftKey ? 'Shift' : '', e.altKey ? 'Alt' : '', base].filter(Boolean);
  return parts.join('+');
}

export function prettyCombo(c: string): string {
  return c.split('+').map((p) => ({ Mod: platform.modKey, Shift: '⇧', Alt: platform.isApple ? '⌥' : 'Alt', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space' }[p] ?? p.toUpperCase())).join(platform.isApple ? '' : '+');
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

export function useShortcuts(handlers: { openSearch: () => void; toggleNowPlaying: () => void; upload: () => void; openHelp?: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const combo = comboFromEvent(e);
      const map = store.session().settings.shortcuts;
      const action = Object.entries(map).find(([, c]) => c === combo || (c === '?' && e.key === '?'))?.[0];
      if (!action) return;
      // Search works everywhere; the rest stay out of the way while typing.
      if (action !== 'search' && isTyping(e.target)) return;
      // Let focused sliders / buttons keep their own arrow & space behaviour.
      const focused = e.target as HTMLElement;
      if ((action === 'seekBack' || action === 'seekForward' || action === 'volumeUp' || action === 'volumeDown') && focused?.getAttribute?.('role') === 'slider') return;
      if (action === 'playPause' && (focused?.tagName === 'BUTTON' || focused?.getAttribute?.('role') === 'tab')) return;
      const s = engine.state;
      const skip = store.session().settings.playback.skipSeconds;
      const run: Record<string, () => void> = {
        playPause: () => engine.toggle(),
        seekBack: () => engine.skip(-skip),
        seekForward: () => engine.skip(skip),
        previous: () => void engine.previous(),
        next: () => void engine.next(),
        volumeUp: () => engine.setVolume(s.volume + 0.05),
        volumeDown: () => engine.setVolume(s.volume - 0.05),
        mute: () => engine.toggleMute(),
        loop: () => { engine.toggleLoop(); announce(engine.state.loop?.enabled ? 'Loop on' : 'Loop off'); },
        loopIn: () => { engine.setLoopIn(); announce(`Loop start ${formatTime(engine.position)}`); },
        loopOut: () => { engine.setLoopOut(); announce(`Loop end ${formatTime(engine.position)}`); },
        clearLoop: () => { engine.setLoop(null); announce('Loop cleared'); },
        pitchUp: () => { engine.setPitch(s.pitch + pitchStep()); announce(`Pitch ${signed(engine.state.pitch)} semitones`); },
        pitchDown: () => { engine.setPitch(s.pitch - pitchStep()); announce(`Pitch ${signed(engine.state.pitch)} semitones`); },
        tempoUp: () => { engine.setTempo(s.tempo + 0.05); announce(`Tempo ${Math.round(engine.state.tempo * 100)} percent`); },
        tempoDown: () => { engine.setTempo(s.tempo - 0.05); announce(`Tempo ${Math.round(engine.state.tempo * 100)} percent`); },
        resetPlayback: () => { engine.resetPlayback(); announce('Playback reset'); },
        addNote: () => window.dispatchEvent(new CustomEvent('scape:add-note', { detail: { at: engine.position, versionId: s.current?.versionId } })),
        search: handlers.openSearch,
        upload: handlers.upload,
        nowPlaying: handlers.toggleNowPlaying,
        visualizer: () => window.dispatchEvent(new CustomEvent('scape:visualizer')),
        help: () => window.dispatchEvent(new CustomEvent('scape:shortcuts-help')),
      };
      const fn = run[action];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handlers]);
}

function pitchStep() { return store.session().settings.playback.pitchStep === 'cent' ? 0.1 : 1; }
function signed(n: number) { return (n > 0 ? '+' : '') + n.toFixed(Number.isInteger(n) ? 0 : 1); }
