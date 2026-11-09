import { coverColor, tokenColor } from '../lib/tokens';
import { useEffect, useRef, useState } from 'react';
import { formatTime } from '@aidenlive/scape-core';
import { Dialog, Segmented } from '../components/ui';
import { Icon } from '../components/Icon';
import { engine } from '../audio/engine';
import { useImage } from '../lib/offline';
import { queueItemFor, triggerDownload } from '../lib/playback';
import { store, trackArtwork, useStore } from '../lib/store';
import { errorMessage, toast } from '../lib/toast';
import { createVizState, drawFrame, readPalette, updateBands, VISUALIZER_MODES, type Palette, type VisualizerMode, type VizState } from './draw';

/**
 * Social export: a branded video (Story / Square / Wide) of a segment of the
 * track with artwork, title and a live visualizer, recorded in real time from
 * the engine's mix. Also exports a still PNG of the composition.
 */
type Format = 'story' | 'square' | 'wide';
const SIZES: Record<Format, { w: number; h: number; label: string }> = {
  story: { w: 1080, h: 1920, label: 'Story' },
  square: { w: 1080, h: 1080, label: 'Square' },
  wide: { w: 1920, h: 1080, label: 'Wide' },
};
const LENGTHS = [15, 30, 60] as const;

function pickMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const c = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return c.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

interface Scene { art: HTMLImageElement | null; color: string; title: string; artist: string; label: string; mode: VisualizerMode; pal: Palette }

export function ShareExportDialog({ open, onClose, trackId, versionId }: { open: boolean; onClose: () => void; trackId: string; versionId: string }) {
  const track = useStore(() => store.get('tracks', trackId), [trackId]);
  const version = useStore(() => store.get('versions', versionId), [versionId]);
  const project = useStore(() => (track ? store.get('projects', track.projectId) : undefined), [track?.projectId]);
  const artUrl = useImage(trackArtwork(trackId));
  const [format, setFormat] = useState<Format>('story');
  const [mode, setMode] = useState<VisualizerMode>('horizon');
  const [len, setLen] = useState<(typeof LENGTHS)[number]>(30);
  const [start, setStart] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'recording' | 'done'>('idle');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ url: string; ext: string } | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const out = useRef<HTMLCanvasElement | null>(null);
  const art = useRef<HTMLImageElement | null>(null);
  const viz = useRef<VizState>(createVizState());
  const cancelRef = useRef<(() => void) | null>(null);
  const mime = pickMime();
  const duration = version?.audio.duration ?? 0;
  const segEnd = Math.min(version?.trimEnd ?? duration, start + len);

  // Default segment: the loop region or current position when this version is playing.
  useEffect(() => {
    if (!open || !version) return;
    const playingThis = engine.state.current?.versionId === versionId;
    const s = playingThis ? engine.state.loop?.a ?? engine.position : version.trimStart;
    setStart(Math.max(version.trimStart, Math.min(s, Math.max(version.trimStart, (version.trimEnd ?? duration) - 5))));
    if (playingThis && engine.state.loop) {
      const l = engine.state.loop.b - engine.state.loop.a;
      setLen(l <= 20 ? 15 : l <= 45 ? 30 : 60);
    }
    setPhase('idle');
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, versionId]);

  useEffect(() => {
    if (!artUrl) { art.current = null; return; }
    const img = new Image();
    img.onload = () => { art.current = img; drawStill(); };
    img.src = artUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artUrl]);

  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const scene = (): Scene => ({
    art: art.current, color: coverColor(project?.color), title: track?.title ?? '', artist: project?.artist || store.userName(project?.ownerId),
    label: version?.label ?? '', mode, pal: readPalette(document.documentElement),
  });

  const ensureCanvas = () => {
    const { w, h } = SIZES[format];
    if (!out.current) out.current = document.createElement('canvas');
    if (out.current.width !== w || out.current.height !== h) { out.current.width = w; out.current.height = h; }
    return out.current;
  };

  const blit = () => {
    const p = preview.current;
    const c = out.current;
    if (!p || !c) return;
    const g = p.getContext('2d')!;
    const scale = Math.min(p.clientWidth / c.width, p.clientHeight / c.height) * (window.devicePixelRatio || 1);
    p.width = Math.round(c.width * scale);
    p.height = Math.round(c.height * scale);
    g.drawImage(c, 0, 0, p.width, p.height);
  };

  function drawStill() {
    if (!open) return;
    const c = ensureCanvas();
    const st = createVizState();
    // A resting, gently shaped spectrum so the layout reads before recording.
    for (let i = 0; i < st.bands.length; i++) st.bands[i] = st.peaks[i] = 0.18 + 0.35 * Math.exp(-i / 22) * (0.8 + 0.2 * Math.sin(i * 0.7));
    st.bass = 0.4;
    compose(c.getContext('2d')!, format, scene(), st, start, start, segEnd, performance.now());
    blit();
  }

  useEffect(() => {
    if (!open || phase !== 'idle') return;
    let alive = true;
    void document.fonts.load('600 64px "Geist Variable"').catch(() => {}).then(() => document.fonts.load('500 26px "Geist Mono Variable"').catch(() => {})).then(() => { if (alive) drawStill(); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, format, mode, start, len, phase, track?.title, project?.artist]);

  const record = async () => {
    if (!mime || !version || !track) return;
    setPhase('preparing');
    setProgress(0);
    if (result) { URL.revokeObjectURL(result.url); setResult(null); }
    let canceled = false;
    cancelRef.current = () => { canceled = true; };
    try {
      if (engine.state.current?.versionId !== versionId) {
        const item = queueItemFor(trackId, versionId);
        if (!item) throw new Error('This version is not available.');
        await engine.setQueue([item], 0, { autoplay: false, at: start });
      }
      engine.pause();
      const audioStream = engine.captureStream; // switches playback onto the Web Audio graph
      const t0 = Date.now();
      while ((!engine.state.graph || engine.state.buffering) && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 50));
      if (!engine.state.graph) throw new Error('Could not start audio capture on this device.');
      engine.seek(start);
      const c = ensureCanvas();
      const g = c.getContext('2d')!;
      const video = c.captureStream(30);
      const stream = new MediaStream([...video.getVideoTracks(), ...audioStream.getAudioTracks()]);
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: format === 'wide' ? 10_000_000 : 8_000_000, audioBitsPerSecond: 256_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });
      viz.current = createVizState();
      const sc = scene();
      let freq: Uint8Array<ArrayBuffer> | null = null;
      let raf = 0;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        cancelAnimationFrame(raf);
        engine.pause();
        if (rec.state !== 'inactive') rec.stop();
      };
      const frame = (t: number) => {
        const an = engine.analyser;
        if (an) {
          if (!freq || freq.length !== an.frequencyBinCount) freq = new Uint8Array(an.frequencyBinCount);
          an.getByteFrequencyData(freq);
        }
        updateBands(viz.current, freq, an?.context.sampleRate ?? 48000, 0.86);
        const pos = engine.position;
        compose(g, format, sc, viz.current, pos, start, segEnd, t);
        blit();
        setProgress(Math.min(1, (pos - start) / Math.max(0.1, segEnd - start)));
        if (canceled || pos >= segEnd - 0.03 || (!engine.state.playing && pos > start + 0.5)) { finish(); return; }
        raf = requestAnimationFrame(frame);
      };
      compose(g, format, sc, viz.current, start, start, segEnd, performance.now());
      rec.start(250);
      setPhase('recording');
      await engine.resume();
      raf = requestAnimationFrame(frame);
      await stopped;
      stream.getVideoTracks().forEach((tr) => tr.stop());
      if (canceled) { setPhase('idle'); return; }
      const type = mime.split(';')[0];
      const blob = new Blob(chunks, { type });
      setResult({ url: URL.createObjectURL(blob), ext: type === 'video/mp4' ? 'mp4' : 'webm' });
      setProgress(1);
      setPhase('done');
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
      setPhase('idle');
    } finally {
      engine.releaseGraph('capture');
      cancelRef.current = null;
    }
  };

  const downloadStill = () => {
    const c = out.current;
    if (!c) return;
    c.toBlob((b) => {
      if (!b) return;
      const url = URL.createObjectURL(b);
      triggerDownload(url, `${track?.title ?? 'Scape'} — ${SIZES[format].label}.png`);
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }, 'image/png');
  };

  const close = () => { cancelRef.current?.(); onClose(); };
  const busy = phase === 'preparing' || phase === 'recording';
  const maxStart = Math.max(version?.trimStart ?? 0, (version?.trimEnd ?? duration) - 1);

  return (
    <Dialog open={open} onClose={close} title="Share a clip" wide footer={<>
      <button className="btn btn-ghost" onClick={downloadStill} disabled={busy}><Icon name="image" size={18} />Download still</button>
      <div className="grow" />
      {result && <button className="btn" onClick={() => triggerDownload(result.url, `${track?.title ?? 'Scape'} — ${SIZES[format].label}.${result.ext}`)}><Icon name="download" size={18} />Download video</button>}
      {busy
        ? <button className="btn btn-danger" onClick={() => cancelRef.current?.()}>Cancel</button>
        : <button className="btn btn-primary" onClick={record} disabled={!mime || !version}><Icon name="film" size={18} />{result ? 'Record again' : 'Record video'}</button>}
    </>}>
      <div className="dialog-body export-body">
        <div className={`export-preview ${format}`}>
          {result && phase === 'done'
            ? <video src={result.url} controls playsInline className="export-video" aria-label="Exported video preview" />
            : <canvas ref={preview} aria-label={`${SIZES[format].label} preview`} role="img" />}
          {busy && (
            <div className="export-progress" role="status" aria-live="polite">
              <div className="progress"><i style={{ width: `${progress * 100}%` }} /></div>
              <span className="mono faint">{phase === 'preparing' ? 'Preparing…' : `Recording ${formatTime(progress * (segEnd - start))} / ${formatTime(segEnd - start)}`}</span>
            </div>
          )}
        </div>
        <div className="export-controls col gap-4">
          <div className="field"><span className="label">Format</span>
            <Segmented label="Format" value={format} onChange={(f) => { setFormat(f); setResult(null); setPhase('idle'); }} options={(Object.keys(SIZES) as Format[]).map((f) => ({ value: f, label: SIZES[f].label, title: `${SIZES[f].w}×${SIZES[f].h}` }))} />
          </div>
          <div className="field"><span className="label">Visualizer</span>
            <Segmented label="Visualizer" value={mode} onChange={setMode} options={VISUALIZER_MODES} />
          </div>
          <div className="field"><span className="label">Length</span>
            <Segmented label="Length" value={String(len) as '15' | '30' | '60'} onChange={(v) => setLen(Number(v) as 15 | 30 | 60)} options={LENGTHS.map((l) => ({ value: String(l) as '15' | '30' | '60', label: `${l}s` }))} />
          </div>
          <div className="field">
            <label htmlFor="export-start" className="row between"><span>Starts at</span><span className="mono faint">{formatTime(start)} – {formatTime(segEnd)}</span></label>
            <input id="export-start" type="range" className="range accent" min={version?.trimStart ?? 0} max={maxStart} step={0.5} value={start}
              style={{ ['--fill' as string]: `${((start - (version?.trimStart ?? 0)) / Math.max(1, maxStart - (version?.trimStart ?? 0))) * 100}%` }}
              aria-valuetext={formatTime(start)} onChange={(e) => setStart(Number(e.target.value))} disabled={busy} />
          </div>
          {!mime && <p className="error-text">Video recording is not supported in this browser. You can still download a still image.</p>}
          <p className="hint">The clip plays through while it records, so you'll hear it. Recording happens on this device; nothing is uploaded.</p>
        </div>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------ composition */
function compose(g: CanvasRenderingContext2D, format: Format, s: Scene, st: VizState, pos: number, start: number, end: number, t: number) {
  const { w, h } = SIZES[format];
  const pal = s.pal;
  g.save();
  g.fillStyle = pal.bg;
  g.fillRect(0, 0, w, h);
  const pad = Math.round(Math.min(w, h) * 0.07);

  let artBox: { x: number; y: number; size: number };
  let textX: number, textY: number, textW: number, align: CanvasTextAlign;
  let vizArea: { x: number; y: number; w: number; h: number };
  let titleSize: number;
  if (format === 'story') {
    const size = w - pad * 2.6;
    artBox = { x: (w - size) / 2, y: pad * 2.2, size };
    textX = w / 2; textY = artBox.y + size + pad * 1.3; textW = w - pad * 2; align = 'center';
    titleSize = 92;
    vizArea = { x: 0, y: textY + 230, w, h: h - (textY + 230) - pad * 2.2 };
  } else if (format === 'square') {
    const size = Math.round(h * 0.42);
    artBox = { x: pad, y: pad, size };
    textX = pad * 2 + size; textY = pad + 30; textW = w - textX - pad; align = 'left';
    titleSize = 68;
    vizArea = { x: 0, y: pad + size + pad * 0.6, w, h: h - (pad + size + pad * 0.6) - pad * 1.6 };
  } else {
    const size = h - pad * 3.2;
    artBox = { x: pad, y: pad * 1.2, size };
    textX = pad * 2 + size; textY = pad * 1.6; textW = w - textX - pad; align = 'left';
    titleSize = 96;
    vizArea = { x: textX - pad * 0.5, y: textY + 260, w: w - textX + pad * 0.5, h: h - (textY + 260) - pad * 1.8 };
  }

  // Artwork (or the generative scape fallback).
  g.save();
  roundRect(g, artBox.x, artBox.y, artBox.size, artBox.size, artBox.size * 0.035);
  g.clip();
  if (s.art) {
    const ir = s.art.width / s.art.height;
    const sw = ir > 1 ? s.art.height : s.art.width;
    const sh = sw;
    g.drawImage(s.art, (s.art.width - sw) / 2, (s.art.height - sh) / 2, sw, sh, artBox.x, artBox.y, artBox.size, artBox.size);
  } else {
    g.fillStyle = s.color;
    g.fillRect(artBox.x, artBox.y, artBox.size, artBox.size);
    const rest = createVizState();
    for (let i = 0; i < rest.bands.length; i++) rest.bands[i] = 0.3 + 0.4 * Math.exp(-i / 18);
    rest.bass = 0.5;
    drawFrame(g, w, h, 'horizon', rest, { ...pal, bg: s.color, ink: tokenColor('product-art-ink') }, 0, { clear: false, area: { x: artBox.x, y: artBox.y, w: artBox.size, h: artBox.size } });
  }
  g.restore();

  // Title + artist.
  g.textAlign = align;
  g.textBaseline = 'top';
  g.fillStyle = pal.ink;
  g.font = `600 ${Math.round(titleSize * 0.82)}px "Geist Variable", Geist, system-ui, sans-serif`;
  if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${-Math.round(titleSize * 0.035)}px`;
  const lines = wrap(g, s.title, textW, 2);
  lines.forEach((l, i) => g.fillText(l, textX, textY + i * titleSize * 1.02));
  const after = textY + lines.length * titleSize * 1.02 + 18;
  if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  g.globalAlpha = 0.62;
  g.font = `500 ${Math.round(titleSize * 0.34)}px "Geist Variable", Geist, system-ui, sans-serif`;
  g.fillText(fit(g, [s.artist, s.label].filter(Boolean).join('  ·  '), textW), textX, after);
  g.globalAlpha = 1;

  // Visualizer.
  drawFrame(g, w, h, s.mode, st, pal, t, { clear: false, area: vizArea });

  // Progress + timecode.
  const barY = h - pad * 1.15;
  const barX = format === 'wide' ? textX : pad;
  const barW = (format === 'wide' ? w - pad - textX : w - pad * 2);
  const p = Math.max(0, Math.min(1, (pos - start) / Math.max(0.1, end - start)));
  g.fillStyle = pal.ink;
  g.globalAlpha = 0.2;
  g.fillRect(barX, barY, barW, 4);
  g.globalAlpha = 1;
  g.fillStyle = pal.accent;
  g.fillRect(barX, barY, barW * p, 4);
  g.font = `500 26px "Geist Mono Variable", ui-monospace, monospace`;
  g.fillStyle = pal.ink;
  g.globalAlpha = 0.65;
  g.textAlign = 'left';
  g.fillText(formatTime(pos), barX, barY + 18);
  g.textAlign = 'right';
  g.fillText(formatTime(end), barX + barW, barY + 18);
  g.globalAlpha = 1;

  // Wordmark.
  const markSize = 40;
  const mx = format === 'story' ? w / 2 - 70 : w - pad - 140;
  const my = format === 'story' ? pad * 0.9 : format === 'wide' ? pad * 0.45 : pad * 0.35;
  drawMark(g, mx, my, markSize, pal);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = pal.ink;
  g.font = `650 38px "Geist Variable", Geist, system-ui, sans-serif`;
  g.fillText('Scape', mx + markSize + 14, my + markSize / 2 + 2);
  g.restore();
}

function drawMark(g: CanvasRenderingContext2D, x: number, y: number, s: number, pal: Palette) {
  g.save();
  g.fillStyle = pal.ink;
  roundRect(g, x, y, s, s, s * 0.28);
  g.fill();
  const k = s / 32;
  g.strokeStyle = pal.bg;
  g.lineWidth = 2.1 * k;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x + 5.5 * k, y + 16 * k);
  g.lineTo(x + 8.5 * k, y + 16 * k);
  g.bezierCurveTo(x + 11.1 * k, y + 16 * k, x + 11.5 * k, y + 10 * k, x + 14 * k, y + 10 * k);
  g.bezierCurveTo(x + 16.5 * k, y + 10 * k, x + 16.9 * k, y + 22 * k, x + 19.5 * k, y + 22 * k);
  g.bezierCurveTo(x + 22.1 * k, y + 22 * k, x + 22.5 * k, y + 16 * k, x + 25 * k, y + 16 * k);
  g.lineTo(x + 26.5 * k, y + 16 * k);
  g.stroke();
  g.restore();
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrap(g: CanvasRenderingContext2D, text: string, max: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (g.measureText(next).width <= max || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = fit(g, lines.slice(maxLines - 1).join(' '), max);
    return kept;
  }
  return lines.map((l) => fit(g, l, max));
}

function fit(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
