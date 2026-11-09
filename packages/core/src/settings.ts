/** User settings. Stored server-side per user (synced) and cached locally. */
export interface Settings {
  appearance: {
    theme: 'system' | 'dark' | 'light';
    accent: 'lime' | 'sky' | 'violet' | 'pink' | 'mono';
    contrast: 'standard' | 'high';
    reduceMotion: 'system' | 'on' | 'off';
    textScale: number; // 0.875 .. 1.5
    density: 'comfortable' | 'compact';
    waveformStyle: 'hairline' | 'bars' | 'mirror';
  };
  playback: {
    streamingQuality: 'lossless' | 'high';
    gapless: boolean;
    crossfadeSeconds: number;
    resumePosition: boolean;
    autoplayNext: boolean;
    skipSeconds: number;
    preservePitchOnTempo: boolean;
    volumeNormalization: boolean;
    pitchStep: 'semitone' | 'cent';
  };
  recording: {
    format: 'wav24' | 'wav16' | 'wav32f' | 'flac';
    inputDeviceId: string | null;
    latencyCompensationMs: number;
    countInBars: number;
    metronomeDefault: boolean;
    echoCancellation: boolean;
    noiseSuppression: boolean;
    autoGainControl: boolean;
  };
  library: {
    defaultSort: SortKey;
    sortDirection: 'asc' | 'desc';
    showFileExtensions: boolean;
    confirmDeletes: boolean;
    trashRetentionDays: number;
    defaultView: 'grid' | 'list';
  };
  offline: {
    autoDownloadStarred: boolean;
    autoDownloadPlayed: boolean;
    downloadOnCellular: boolean;
    storageLimitMb: number;
  };
  sharing: {
    defaultExpiryDays: number | null;
    defaultAllowDownload: boolean;
    defaultAllowComments: boolean;
    defaultShowVersions: boolean;
    defaultRequireName: boolean;
  };
  notifications: {
    comments: boolean;
    plays: boolean;
    downloads: boolean;
    collaboration: boolean;
    stems: boolean;
    system: boolean; // OS-level notifications when the app is in background
  };
  shortcuts: Record<string, string>;
}

export type SortKey = 'manual' | 'title' | 'created' | 'updated' | 'duration' | 'bpm' | 'key' | 'artist' | 'releaseDate';

export const DEFAULT_SHORTCUTS: Record<string, string> = {
  playPause: 'Space',
  seekBack: 'ArrowLeft',
  seekForward: 'ArrowRight',
  previous: 'Shift+ArrowLeft',
  next: 'Shift+ArrowRight',
  volumeUp: 'ArrowUp',
  volumeDown: 'ArrowDown',
  mute: 'm',
  loop: 'l',
  loopIn: '[',
  loopOut: ']',
  clearLoop: '\\',
  pitchUp: 'Shift+=',
  pitchDown: 'Shift+-',
  tempoUp: '=',
  tempoDown: '-',
  resetPlayback: '0',
  addNote: 'n',
  search: 'Mod+k',
  upload: 'Mod+u',
  nowPlaying: 'f',
  visualizer: 'v',
  help: '?',
};

export const DEFAULT_SETTINGS: Settings = {
  appearance: {
    theme: 'system',
    accent: 'lime',
    contrast: 'standard',
    reduceMotion: 'system',
    textScale: 1,
    density: 'comfortable',
    waveformStyle: 'hairline',
  },
  playback: {
    streamingQuality: 'lossless',
    gapless: true,
    crossfadeSeconds: 0,
    resumePosition: true,
    autoplayNext: true,
    skipSeconds: 5,
    preservePitchOnTempo: true,
    volumeNormalization: false,
    pitchStep: 'semitone',
  },
  recording: {
    format: 'wav24',
    inputDeviceId: null,
    latencyCompensationMs: 0,
    countInBars: 1,
    metronomeDefault: false,
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  },
  library: {
    defaultSort: 'updated',
    sortDirection: 'desc',
    showFileExtensions: false,
    confirmDeletes: true,
    trashRetentionDays: 30,
    defaultView: 'grid',
  },
  offline: {
    autoDownloadStarred: true,
    autoDownloadPlayed: false,
    downloadOnCellular: false,
    storageLimitMb: 8192,
  },
  sharing: {
    defaultExpiryDays: null,
    defaultAllowDownload: false,
    defaultAllowComments: true,
    defaultShowVersions: false,
    defaultRequireName: false,
  },
  notifications: {
    comments: true,
    plays: true,
    downloads: true,
    collaboration: true,
    stems: true,
    system: false,
  },
  shortcuts: DEFAULT_SHORTCUTS,
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

/** Merge stored settings over defaults so new settings keys appear automatically. */
export function mergeSettings(stored: DeepPartial<Settings> | null | undefined): Settings {
  const out = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, Record<string, unknown>>;
  if (stored && typeof stored === 'object') {
    for (const [section, values] of Object.entries(stored)) {
      if (!(section in out) || !values || typeof values !== 'object') continue;
      for (const [k, v] of Object.entries(values)) {
        if (k in out[section] || section === 'shortcuts') out[section][k] = v as unknown;
      }
    }
  }
  // Accents retired in 1.0's neutral redesign fall back to the default.
  const ap = out.appearance as { accent: string };
  if (!(ap.accent in ACCENTS)) ap.accent = DEFAULT_SETTINGS.appearance.accent;
  return out as unknown as Settings;
}

/** Selectable accents. Values are design tokens: `--color-product-accent-<key>`. */
export const ACCENTS: Record<Settings['appearance']['accent'], { name: string }> = {
  lime: { name: 'Lime' },
  sky: { name: 'Sky' },
  violet: { name: 'Violet' },
  pink: { name: 'Pink' },
  mono: { name: 'Mono' },
};
