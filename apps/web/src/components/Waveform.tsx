import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatTime, resamplePeaks } from '@aidenlive/scape-core';
import { engine, onPosition } from '../audio/engine';
import { useSettings } from '../lib/store';

export interface WaveMarker { id: string; at: number; end?: number | null; label?: string; color?: string; active?: boolean }

interface Props {
  peaks: number[];
  duration: number;
  /** When set, position follows the engine while this version is the current one. */
  versionId?: string;
  position?: number;
  height?: number;
  markers?: WaveMarker[];
  loop?: { a: number; b: number; enabled: boolean } | null;
  trim?: { start: number; end: number | null } | null;
  onSeek?: (t: number) => void;
  onRegion?: (a: number, b: number) => void;
  onMarker?: (m: WaveMarker) => void;
  interactive?: boolean;
  label?: string;
  variant?: 'hairline' | 'bars' | 'mirror';
  className?: string;
  style?: CSSProperties;
  accentPlayed?: boolean;
  dim?: boolean;
}

/**
 * The Scape waveform: hairline bars drawn on canvas, played region in full
 * ink, playhead in accent. Drag to scrub; Shift-drag (or two-finger hold)
 * selects a region for looping or region notes. Keyboard accessible as a slider.
 */
export function Waveform({
  peaks, duration, versionId, position, height = 72, markers = [], loop, trim, onSeek, onRegion, onMarker,
  interactive = true, label = 'Seek', variant, className = '', style, accentPlayed, dim,
}: Props) {
  const settings = useSettings();
  const v = variant ?? settings.appearance.waveformStyle;
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ start: number; region: boolean; moved: boolean } | null>(null);
  const [region, setRegion] = useState<{ a: number; b: number } | null>(null);
  const posRef = useRef(position ?? 0);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const draw = () => {
    const c = canvas.current;
    if (!c || !width) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (c.width !== width * dpr || c.height !== height * dpr) { c.width = width * dpr; c.height = height * dpr; }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);
    const css = getComputedStyle(c);
    const rest = css.getPropertyValue('--wave-rest').trim() || 'rgba(255,255,255,0.3)';
    const played = accentPlayed ? css.getPropertyValue('--accent').trim() : css.getPropertyValue('--wave-played').trim() || '#fff';
    const accent = css.getPropertyValue('--accent').trim() || '#f63';
    const gap = v === 'bars' ? 3 : 2;
    const barW = v === 'bars' ? 2 : 1;
    const n = Math.max(1, Math.floor(width / gap));
    const amps = resamplePeaks(peaks, n);
    const pos = posRef.current;
    const playedX = duration ? (pos / duration) * width : 0;
    const mid = v === 'mirror' ? height / 2 : height;

    // Regions (trimmed-out area, loop) under the bars.
    if (trim && duration) {
      g.fillStyle = css.getPropertyValue('--bg-sunken').trim();
      if (trim.start > 0) g.fillRect(0, 0, (trim.start / duration) * width, height);
      if (trim.end) g.fillRect((trim.end / duration) * width, 0, width, height);
    }
    const sel = region ?? (loop ? { a: loop.a, b: loop.b } : null);
    if (sel && duration) {
      g.fillStyle = accent;
      g.globalAlpha = loop?.enabled || region ? 0.14 : 0.06;
      g.fillRect((sel.a / duration) * width, 0, ((sel.b - sel.a) / duration) * width, height);
      g.globalAlpha = 1;
    }

    for (let i = 0; i < n; i++) {
      const x = i * gap;
      const a = peaks.length ? Math.max(0.025, amps[i]) : 0.04;
      const h = v === 'mirror' ? a * height * 0.92 : Math.max(1, a * height * 0.96);
      const isTrimmed = trim && duration && ((x / width) * duration < trim.start || (trim.end && (x / width) * duration > trim.end));
      g.fillStyle = x < playedX ? played : rest;
      g.globalAlpha = (isTrimmed ? 0.35 : 1) * (dim ? 0.6 : 1);
      if (v === 'mirror') g.fillRect(x, mid - h / 2, barW, h);
      else g.fillRect(x, mid - h, barW, h);
    }
    g.globalAlpha = 1;

    // Playhead.
    if (duration && pos > 0) {
      g.fillStyle = accent;
      g.fillRect(Math.round(playedX) - 0.5, 0, 1.5, height);
    }
    if (hover !== null && duration && interactive) {
      g.fillStyle = css.getPropertyValue('--text').trim();
      g.globalAlpha = 0.5;
      g.fillRect(Math.round((hover / duration) * width), 0, 1, height);
      g.globalAlpha = 1;
    }
  };

  // Follow the engine imperatively — no React re-render per frame.
  useEffect(() => {
    if (position !== undefined) { posRef.current = position; draw(); return; }
    if (!versionId) { draw(); return; }
    const update = () => {
      const p = engine.state.current?.versionId === versionId ? engine.position : 0;
      if (p !== posRef.current) { posRef.current = p; draw(); }
    };
    update();
    draw();
    return onPosition(update);
  });

  const timeAt = (clientX: number) => {
    const r = wrap.current!.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((clientX - r.left) / r.width) * duration));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!interactive || !duration || e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { start: timeAt(e.clientX), region: e.shiftKey && !!onRegion, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!interactive || !duration) return;
    const t = timeAt(e.clientX);
    setHover(t);
    const d = drag.current;
    if (!d) return;
    if (Math.abs(t - d.start) > duration * 0.004) d.moved = true;
    if (d.region) setRegion({ a: Math.min(d.start, t), b: Math.max(d.start, t) });
    else if (d.moved) { posRef.current = t; draw(); }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !duration) return;
    const t = timeAt(e.clientX);
    if (d.region && region && region.b - region.a > 0.2) { onRegion?.(region.a, region.b); setRegion(null); return; }
    setRegion(null);
    onSeek?.(d.moved ? t : t);
  };

  const shownPos = position ?? (versionId && engine.state.current?.versionId === versionId ? engine.position : 0);
  return (
    <div
      ref={wrap} className={`waveform ${className}`}
      style={{ position: 'relative', height, touchAction: interactive ? 'none' : undefined, cursor: interactive ? 'pointer' : undefined, ...style }}
      role={interactive ? 'slider' : 'img'} aria-label={label} tabIndex={interactive ? 0 : -1}
      aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(shownPos)} aria-valuetext={`${formatTime(shownPos)} of ${formatTime(duration)}`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={() => setHover(null)}
      onKeyDown={(e) => {
        if (!interactive || !onSeek) return;
        const step = e.shiftKey ? 15 : 5;
        if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); onSeek(Math.min(duration, shownPos + step)); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); onSeek(Math.max(0, shownPos - step)); }
        if (e.key === 'Home') { e.preventDefault(); onSeek(0); }
      }}
    >
      <canvas ref={canvas} style={{ width: '100%', height }} aria-hidden="true" />
      {hover !== null && interactive && duration > 0 && (
        <span className="mono" style={{ position: 'absolute', top: -22, left: `clamp(0px, calc(${(hover / duration) * 100}% - 20px), calc(100% - 44px))`, fontSize: 10.5, color: 'var(--text-2)', pointerEvents: 'none' }}>
          {formatTime(hover)}
        </span>
      )}
      {duration > 0 && markers.map((m) => (
        <button
          key={m.id} className="wave-marker" title={m.label} aria-label={`Note at ${formatTime(m.at)}${m.label ? ': ' + m.label : ''}`}
          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onMarker?.(m); }}
          style={{
            position: 'absolute', bottom: -9, left: `calc(${(m.at / duration) * 100}% - 5px)`, width: 10, height: 10, borderRadius: '50%',
            background: m.color ?? 'var(--accent)', boxShadow: m.active ? '0 0 0 3px color-mix(in srgb, var(--accent) 35%, transparent)' : '0 0 0 2px var(--bg)',
          }}
        />
      ))}
    </div>
  );
}
