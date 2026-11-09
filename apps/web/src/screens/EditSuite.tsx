import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatTime, parseTime } from '@aidenlive/scape-core';
import { Icon } from '../components/Icon';
import { Waveform } from '../components/Waveform';
import { Empty, Range, Segmented, Switch, announce } from '../components/ui';
import { engine as player } from '../audio/engine';
import { encodeWav, peakOf, bufferChannels, renderEdit, wavFormatFor, type EditSpec } from '../audio/wav';
import { decodeVersion } from '../studio/loadVersion';
import { updateVersion } from '../lib/mutate';
import { addVersionFromFile } from '../lib/uploads';
import { roleFor, store, useSettings, useStore } from '../lib/store';
import { errorMessage, toast } from '../lib/toast';

/**
 * Edit Suite: non-destructive trim for everyday listening, plus rendered
 * edits (trim, fades, gain / normalise, channel conversion) saved as a new
 * lossless version that keeps a link to its parent.
 */
export function EditSuite() {
  const { versionId = '' } = useParams();
  const navigate = useNavigate();
  const settings = useSettings();
  const version = useStore(() => store.get('versions', versionId), [versionId]);
  const track = useStore(() => (version ? store.get('tracks', version.trackId) : undefined), [version?.trackId]);
  const role = useStore(() => (track ? roleFor(track.projectId) : null), [track?.projectId]);
  const canEdit = role === 'owner' || role === 'editor';

  const ctxRef = useRef<AudioContext | null>(null);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const duration = buffer?.duration ?? version?.audio.duration ?? 0;

  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [gainDb, setGainDb] = useState(0);
  const [normalize, setNormalize] = useState(false);
  const [channels, setChannels] = useState<EditSpec['channels']>('keep');
  const [busy, setBusy] = useState<string | null>(null);

  // Preview transport.
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const preview = useRef<{ src: AudioBufferSourceNode; t0: number; from: number } | null>(null);

  useEffect(() => {
    if (!version) return;
    setStart(version.trimStart);
    setEnd(version.trimEnd ?? version.audio.duration);
    setPos(version.trimStart);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version?.id]);

  useEffect(() => {
    if (!versionId) return;
    let alive = true;
    const ctx = new AudioContext();
    ctxRef.current = ctx;
    decodeVersion(versionId, ctx).then((b) => {
      if (!alive) return;
      setBuffer(b);
      setEnd((e) => (e > 0 && e <= b.duration ? e : b.duration));
    }).catch((e) => { if (alive) setLoadError(errorMessage(e)); });
    return () => {
      alive = false;
      try { preview.current?.src.stop(); } catch { /* not started */ }
      void ctx.close();
    };
  }, [versionId]);

  const peakGain = useMemo(() => {
    if (!buffer || !normalize) return null;
    const s = Math.floor(start * buffer.sampleRate);
    const e = Math.floor(end * buffer.sampleRate);
    const chs = bufferChannels(buffer).map((c) => c.subarray(s, e));
    const p = peakOf(chs);
    return p > 0 ? Math.pow(10, -1 / 20) / p : 1;
  }, [buffer, normalize, start, end]);
  const outGain = peakGain ?? Math.pow(10, gainDb / 20);

  const stopPreview = () => {
    const p = preview.current;
    if (p && ctxRef.current) {
      setPos(p.from + (ctxRef.current.currentTime - p.t0));
      try { p.src.stop(); } catch { /* ended */ }
    }
    preview.current = null;
    setPlaying(false);
  };

  const playPreview = (from = pos) => {
    const ctx = ctxRef.current;
    if (!ctx || !buffer) return;
    stopPreview();
    if (player.state.playing) player.pause();
    void ctx.resume();
    const f = Math.max(start, Math.min(end - 0.05, from < start || from >= end - 0.05 ? start : from));
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    const t0 = ctx.currentTime + 0.03;
    const len = end - start;
    const fi = Math.min(fadeIn, len / 2);
    const fo = Math.min(fadeOut, len / 2);
    const env = (t: number) => {
      let v = outGain;
      if (fi > 0 && t < fi) v *= t / fi;
      if (fo > 0 && t > len - fo) v *= Math.max(0, (len - t) / fo);
      return v;
    };
    const rel = f - start;
    g.gain.setValueAtTime(env(rel), t0);
    if (fi > 0 && rel < fi) g.gain.linearRampToValueAtTime(outGain, t0 + (fi - rel));
    if (fo > 0) {
      if (rel < len - fo) g.gain.setValueAtTime(outGain, t0 + (len - fo - rel));
      g.gain.linearRampToValueAtTime(0, t0 + (len - rel));
    }
    src.connect(g);
    if (channels === 'mono' && buffer.numberOfChannels > 1) {
      const m = ctx.createGain();
      m.channelCount = 1; m.channelCountMode = 'explicit'; m.channelInterpretation = 'speakers';
      g.connect(m); m.connect(ctx.destination);
    } else g.connect(ctx.destination);
    src.start(t0, f, end - f);
    src.onended = () => { if (preview.current?.src === src) { preview.current = null; setPlaying(false); setPos(start); } };
    preview.current = { src, t0, from: f };
    setPlaying(true);
  };

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => {
      const p = preview.current;
      if (p && ctxRef.current) setPos(Math.max(p.from, p.from + (ctxRef.current.currentTime - p.t0)));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // Restart preview when parameters change mid-play so what you hear is current.
  useEffect(() => { if (preview.current) playPreview(pos); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [start, end, fadeIn, fadeOut, outGain, channels]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [role=dialog]')) return;
      if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); if (playing) stopPreview(); else playPreview(); }
      if (e.key === '[') { e.stopPropagation(); setStart(Math.min(pos, end - 0.1)); }
      if (e.key === ']') { e.stopPropagation(); setEnd(Math.max(pos, start + 0.1)); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!version || !track) return <div className="page"><Empty title="Version not found" body="It may have been deleted or you no longer have access." action={<Link className="btn" to="/">Library</Link>} /></div>;

  const trimDirty = Math.abs(start - version.trimStart) > 0.005 || Math.abs(end - (version.trimEnd ?? version.audio.duration)) > 0.005;
  const renderDirty = fadeIn > 0 || fadeOut > 0 || gainDb !== 0 || normalize || channels !== 'keep' || start > 0.005 || end < duration - 0.005;
  const { format, fellBack } = wavFormatFor(settings.recording.format);

  const saveTrim = async () => {
    await updateVersion(version.id, { trimStart: start <= 0.005 ? 0 : start, trimEnd: end >= duration - 0.005 ? null : end });
    toast('Trim saved. Playback now uses these points; the file is untouched.', { tone: 'success' });
    announce('Trim saved');
  };

  const exportVersion = async () => {
    if (!buffer) return;
    stopPreview();
    setBusy('Rendering…');
    try {
      const out = await renderEdit(buffer, { start, end, fadeIn, fadeOut, gainDb, normalize, channels });
      const blob = encodeWav(out.channels, out.sampleRate, format);
      setBusy('Saving…');
      const base = version.filename.replace(/\.[^.]+$/, '') || track.title;
      const v = await addVersionFromFile(track.id, blob, `${base} (edit).wav`, { source: 'edit', parentVersionId: version.id, label: `${version.label} edit` });
      toast(`Saved as ${v.label}. It will upload in the background.`, { tone: 'success' });
      navigate(`/track/${track.id}`);
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const reset = () => { setStart(0); setEnd(duration); setFadeIn(0); setFadeOut(0); setGainDb(0); setNormalize(false); setChannels('keep'); };

  return (
    <div className="page edit-suite">
      <header className="page-head">
        <Link to={`/track/${track.id}`} className="icon-btn" aria-label={`Back to ${track.title}`}><Icon name="chevron-left" /></Link>
        <div className="grow">
          <div className="eyebrow">Edit suite · {version.label}</div>
          <h1 className="display display-m ellipsis">{track.title}</h1>
        </div>
        <Link className="btn" to={`/studio?version=${version.id}`}><Icon name="layers" size={18} />Open in Studio</Link>
      </header>

      <section className="panel panel-pad edit-wave" aria-label="Waveform">
        <div className="row between" style={{ marginBottom: 14 }}>
          <div className="row">
            <button className="play-btn" aria-label={playing ? 'Stop preview' : 'Play preview'} onClick={() => (playing ? stopPreview() : playPreview())} disabled={!buffer}>
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
            <span className="mono">{formatTime(pos, { tenths: true })}</span>
            <span className="faint mono">/ {formatTime(end - start, { tenths: true })} selected</span>
          </div>
          {!buffer && !loadError && <span className="row faint" role="status"><span className="spinner" />Decoding audio…</span>}
          {loadError && <span className="error-text" role="alert">{loadError}</span>}
        </div>
        <Waveform
          peaks={version.peaks} duration={duration} position={pos} height={140} label="Preview position"
          trim={{ start, end: end >= duration - 0.005 ? null : end }}
          onSeek={(t) => { setPos(t); if (playing) playPreview(t); }}
          onRegion={(a, b) => { setStart(a); setEnd(b); }}
        />
        <p className="hint" style={{ marginTop: 12 }}>Shift-drag across the waveform to select the part to keep. <span className="kbd">[</span> and <span className="kbd">]</span> set the start and end at the playhead.</p>
        <div className="edit-grid">
          <TimeField label="Start" value={start} onChange={(v) => setStart(Math.max(0, Math.min(v, end - 0.1)))} onHere={() => setStart(Math.min(pos, end - 0.1))} />
          <TimeField label="End" value={end} onChange={(v) => setEnd(Math.min(duration, Math.max(v, start + 0.1)))} onHere={() => setEnd(Math.max(pos, start + 0.1))} />
        </div>
      </section>

      <div className="edit-columns">
        <section className="panel" aria-labelledby="trim-h">
          <div className="panel-pad col" style={{ gap: 12 }}>
            <h2 id="trim-h" className="display display-s">Trim</h2>
            <p className="muted">Changes where this version starts and ends when anyone plays it — including share links. The original file is kept bit-for-bit.</p>
            <div className="row">
              <button className="btn btn-primary" onClick={saveTrim} disabled={!canEdit || !trimDirty}>Save trim</button>
              {(version.trimStart > 0 || version.trimEnd !== null) && (
                <button className="btn btn-ghost" disabled={!canEdit} onClick={async () => { setStart(0); setEnd(duration); await updateVersion(version.id, { trimStart: 0, trimEnd: null }); toast('Trim removed.'); }}>Remove trim</button>
              )}
            </div>
            {!canEdit && <p className="hint">You can preview edits, but only owners and editors can change this version.</p>}
          </div>
        </section>

        <section className="panel" aria-labelledby="render-h">
          <div className="panel-pad col" style={{ gap: 14 }}>
            <h2 id="render-h" className="display display-s">Render a new version</h2>
            <div className="edit-grid">
              <NumberField label="Fade in" unit="s" value={fadeIn} min={0} max={Math.max(0, (end - start) / 2)} step={0.1} onChange={setFadeIn} />
              <NumberField label="Fade out" unit="s" value={fadeOut} min={0} max={Math.max(0, (end - start) / 2)} step={0.1} onChange={setFadeOut} />
            </div>
            <div className="field">
              <div className="row between"><span className="label" id="gain-l">Gain</span><span className="mono faint">{normalize ? `${(20 * Math.log10(outGain)).toFixed(1)} dB (normalised)` : `${gainDb > 0 ? '+' : ''}${gainDb.toFixed(1)} dB`}</span></div>
              <Range label="Gain" min={-24} max={12} step={0.5} value={gainDb} valueText={`${gainDb.toFixed(1)} dB`} onChange={(v) => { setGainDb(v); setNormalize(false); }} accent />
            </div>
            <div className="row between">
              <div className="col" style={{ gap: 2 }}><span className="setting-title">Normalise to −1 dBFS</span><span className="setting-desc">Scales the selection so its loudest peak sits at −1 dBFS.</span></div>
              <Switch checked={normalize} onChange={setNormalize} label="Normalise to −1 dBFS" />
            </div>
            <div className="row between wrap">
              <span className="setting-title">Channels</span>
              <Segmented label="Channels" value={channels} onChange={setChannels} options={[{ value: 'keep', label: 'Keep' }, { value: 'mono', label: 'Mono' }, { value: 'stereo', label: 'Stereo' }]} />
            </div>
            <p className="hint">
              Exports a lossless {format === 'wav16' ? '16-bit' : format === 'wav24' ? '24-bit' : '32-bit float'} WAV at {buffer ? `${buffer.sampleRate / 1000} kHz` : 'the source sample rate'}{fellBack ? ' (FLAC isn’t available in browsers, so 24-bit WAV is used)' : ''}. It becomes a new version linked to {version.label}.
            </p>
            <div className="row">
              <button className="btn btn-primary" onClick={exportVersion} disabled={!buffer || !!busy || !renderDirty || !canEdit}>
                {busy ? <><span className="spinner" />{busy}</> : <><Icon name="scissors" size={18} />Save as new version</>}
              </button>
              <button className="btn btn-ghost" onClick={reset} disabled={!!busy}>Reset</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function TimeField({ label, value, onChange, onHere }: { label: string; value: number; onChange: (v: number) => void; onHere: () => void }) {
  const [text, setText] = useState(formatTime(value, { tenths: true }));
  useEffect(() => { setText(formatTime(value, { tenths: true })); }, [value]);
  const id = `tf-${label}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="row">
        <input id={id} className="input mono" value={text} inputMode="decimal"
          onChange={(e) => setText(e.target.value)}
          onBlur={() => { const t = parseTime(text); if (t === null) setText(formatTime(value, { tenths: true })); else onChange(t); }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        <button className="btn btn-sm" onClick={onHere}>At playhead</button>
      </div>
    </div>
  );
}

function NumberField({ label, unit, value, min, max, step, onChange }: { label: string; unit: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const id = `nf-${label}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label} <span className="faint">({unit})</span></label>
      <input id={id} className="input mono" type="number" min={min} max={max} step={step} value={Number(value.toFixed(2))}
        onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v))); }} />
    </div>
  );
}
