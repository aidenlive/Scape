import type { CSSProperties } from 'react';

/** Scape icon set — 24px grid, 1.6 stroke, round joins. Drawn for this app. */
const P: Record<string, string> = {
  play: 'M8 5.5v13a.6.6 0 0 0 .9.5l10.4-6.5a.6.6 0 0 0 0-1L8.9 5a.6.6 0 0 0-.9.5Z',
  pause: 'M8 5h2.4v14H8zM13.6 5H16v14h-2.4z',
  next: 'M6 6.5v11l8-5.5-8-5.5ZM17 6v12',
  prev: 'M18 6.5v11l-8-5.5 8-5.5ZM7 6v12',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  upload: 'M12 15V4m0 0-4 4m4-4 4 4M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3',
  download: 'M12 4v11m0 0-4-4m4 4 4-4M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.8-4.8',
  menu: 'M4 7h16M4 12h16M4 17h10',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  'chevron-right': 'm9.5 6 6 6-6 6',
  'chevron-left': 'm14.5 6-6 6 6 6',
  'chevron-down': 'm6 9.5 6 6 6-6',
  'chevron-up': 'm6 14.5 6-6 6 6',
  folder: 'M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V7.5Z',
  disc: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  list: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01',
  playlist: 'M4 6.5h12M4 11.5h12M4 16.5h7M17 14.5v-8l4-1M17 14.5a2 2 0 1 1-2-2 2 2 0 0 1 2 2Z',
  stack: 'M4 9.5 12 5l8 4.5-8 4.5-8-4.5ZM4 14l8 4.5 8-4.5',
  share: 'M12 15V4m0 0L8 8m4-4 4 4M7 11H6a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2h-1',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
  unlock: 'M7 11V8a5 5 0 0 1 9.6-2M6 11h12v9H6z',
  'cloud-off': 'M4 4l16 16M8.5 8.4A5.5 5.5 0 0 0 7 18.5h10.5M19.8 16.2A3.5 3.5 0 0 0 17 10h-.3A5.5 5.5 0 0 0 11 6.6',
  'arrow-down-circle': 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 8v8m0 0-3-3m3 3 3-3',
  'check-circle': 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM8.5 12.2l2.4 2.4 4.8-4.8',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 10.5v5.5M13.5 10.5v5.5',
  restore: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9M4.5 4.5V9H9',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 12l1.8-1-1-3.2-2-.1-1.3-1.5.3-2L15 3.3l-1.6 1.2h-2.8L9 3.3 6.2 4.2l.3 2-1.3 1.5-2 .1-1 3.2L4 12l-1.8 1 1 3.2 2 .1 1.3 1.5-.3 2 2.8.9 1.6-1.2h2.8l1.6 1.2 2.8-.9-.3-2 1.3-1.5 2-.1 1-3.2L19 12Z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16ZM10 20.5h4',
  activity: 'M3.5 12h4l2.5-6 4 12 2.5-6h4',
  loop: 'M17 4.5 19.5 7 17 9.5M19.5 7H8a4 4 0 0 0-4 4v.5M7 19.5 4.5 17 7 14.5M4.5 17H16a4 4 0 0 0 4-4v-.5',
  shuffle: 'M16.5 4.5 19.5 7.5l-3 3M4 7.5h3.5c4.5 0 4.5 9 9 9h3M16.5 13.5l3 3-3 3M4 16.5h3.5c1.3 0 2.2-.8 2.9-1.9M13.6 9.4c.7-1.1 1.6-1.9 2.9-1.9h3',
  repeat: 'M17 4.5 19.5 7 17 9.5M19.5 7H8a4 4 0 0 0-4 4v.5M7 19.5 4.5 17 7 14.5M4.5 17H16a4 4 0 0 0 4-4v-.5',
  'repeat-one': 'M17 4.5 19.5 7 17 9.5M19.5 7H8a4 4 0 0 0-4 4v.5M7 19.5 4.5 17 7 14.5M4.5 17H16a4 4 0 0 0 4-4v-.5M11.5 10.5l1-.5v4.5',
  volume: 'M4.5 9.5h3L12 6v12l-4.5-3.5h-3v-5ZM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
  'volume-off': 'M4.5 9.5h3L12 6v12l-4.5-3.5h-3v-5ZM16 9.5l5 5M21 9.5l-5 5',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3ZM6 11.5a6 6 0 0 0 12 0M12 17.5V21',
  wave: 'M3 12h1.5M6.5 8v8M10 5v14M13.5 9v6M17 7v10M20.5 11v2',
  layers: 'M12 4 3.5 8.5 12 13l8.5-4.5L12 4ZM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5',
  sliders: 'M6 4v6M6 14v6M12 4v2M12 10v10M18 4v10M18 18v2M4 12h4M10 8h4M16 16h4',
  star: 'm12 4.5 2.3 4.7 5.2.8-3.8 3.6.9 5.1L12 16.3l-4.6 2.4.9-5.1-3.8-3.6 5.2-.8L12 4.5Z',
  edit: 'M14.5 6.5 17.5 9.5M5 19l1-4 9.5-9.5a2.1 2.1 0 0 1 3 3L9 18l-4 1Z',
  note: 'M5 5.5h14v10H10l-4 3v-3H5v-10Z',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  'eye-off': 'M4 4l16 16M10 6a9 9 0 0 1 2-.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.6 7.6C4 9.3 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.2-1M10 10a3 3 0 0 0 4 4',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20a7.5 7.5 0 0 1 15 0',
  users: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 19.5a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14a6.5 6.5 0 0 1 3 5.5',
  logout: 'M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M10 16l-4-4 4-4M6 12h10',
  sparkle: 'M12 3.5c.5 4.3 2.2 6 6.5 6.5-4.3.5-6 2.2-6.5 6.5-.5-4.3-2.2-6-6.5-6.5 4.3-.5 6-2.2 6.5-6.5ZM18.5 15.5c.2 1.6.9 2.3 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5Z',
  record: 'M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z',
  scissors: 'M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8.6 8 20 18M8.6 16 20 6',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z',
  grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  rows: 'M4.5 6h15M4.5 12h15M4.5 18h15',
  sort: 'M7 4.5v15m0 0-3-3m3 3 3-3M17 19.5v-15m0 0-3 3m3-3 3 3',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  external: 'M14 4.5h5.5V10M19.5 4.5 11 13M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10',
  clock: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 7.5V12l3 2',
  info: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 11v5.5M12 7.5h.01',
  home: 'M4.5 10.5 12 4.5l7.5 6V19a1 1 0 0 1-1 1H14v-5.5h-4V20H5.5a1 1 0 0 1-1-1v-8.5Z',
  inbox: 'M4 13.5 6.5 5.5h11l2.5 8M4 13.5V18a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 18v-4.5M4 13.5h4.5l1 2h5l1-2H20',
  visualizer: 'M4 12c2-6 4-6 6 0s4 6 6 0 3-5 4-3M4 17h16M4 7h16',
  pitch: 'M5 18V9M10 18V5M15 18v-6M20 18v-9M3.5 18h18',
  tempo: 'M12 20.5a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 8.5v4l3-2M10 2.5h4',
  flag: 'M5.5 20.5v-16M5.5 4.5h11l-2.5 4 2.5 4h-11',
  undo: 'M9 14 4.5 9.5 9 5M4.5 9.5H15a4.5 4.5 0 0 1 0 9h-3',
  redo: 'M15 14l4.5-4.5L15 5M19.5 9.5H9a4.5 4.5 0 0 0 0 9h3',
  split: 'M12 4v16M8 8l-4 4 4 4M16 8l4 4-4 4',
  metronome: 'M8 20.5 10.5 4h3L16 20.5H8ZM12 15l5-9.5M7 16.5h10',
  magnet: 'M6 4.5v7a6 6 0 0 0 12 0v-7h-4v7a2 2 0 0 1-4 0v-7H6ZM6 8.5h4M14 8.5h4',
  zoomin: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.8-4.8M8 10.5h5M10.5 8v5',
  zoomout: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.8-4.8M8 10.5h5',
  film: 'M4.5 5.5h15v13h-15zM8 5.5v13M16 5.5v13M4.5 9h3.5M4.5 15h3.5M16 9h3.5M16 15h3.5',
  image: 'M4.5 5.5h15v13h-15zM4.5 15l4-4 4 4 2.5-2.5 4.5 4.5M15 9.5h.01',
  key: 'M14.5 13.5a5 5 0 1 0-4.6-3L3.5 17v3.5H7v-2h2v-2h2l1-1',
  server: 'M4.5 4.5h15v6h-15zM4.5 13.5h15v6h-15zM8 7.5h.01M8 16.5h.01',
  fade: 'M3.5 19 20.5 5v14h-17Z',
  normalize: 'M4 8V16M8 5v14M12 8v8M16 5v14M20 8v8M2.5 4.5h19M2.5 19.5h19',
  headphones: 'M4.5 15v-3a7.5 7.5 0 0 1 15 0v3M4.5 15h3v5h-1.5a1.5 1.5 0 0 1-1.5-1.5V15ZM19.5 15h-3v5H18a1.5 1.5 0 0 0 1.5-1.5V15Z',
};

const FILLED = new Set(['play', 'pause', 'record', 'star-filled']);

export type IconName = keyof typeof P | 'star-filled';

export function Icon({ name, size = 20, style, className, label }: { name: IconName; size?: number; style?: CSSProperties; className?: string; label?: string }) {
  const d = P[name === 'star-filled' ? 'star' : name];
  const filled = FILLED.has(name);
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke={filled && name !== 'star-filled' ? 'none' : 'currentColor'}
      strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" style={style} className={className}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false"
    >
      <path d={d} />
    </svg>
  );
}

/** The Scape mark: a line that swells and dips, in ink on the inverse surface. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--color-inverse-surface)" />
      <path d="M5.5 16h3c2.6 0 3-6 5.5-6s2.9 12 5.5 12 3-6 5.5-6h1.5" fill="none" stroke="var(--color-on-inverse-surface)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
