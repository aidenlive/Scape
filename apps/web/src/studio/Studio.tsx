import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type KeyboardEvent as RKeyboardEvent, type RefObject } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ACCEPT_AUDIO, formatTime, uuid } from '@aidenlive/scape-core';
import { Icon } from '../components/Icon';
import { Dialog, Empty, MenuButton, Range, announce, useConfirm } from '../components/ui';
import { engine as player } from '../audio/engine';
import { encodeWav, wavFormatFor } from '../audio/wav';
import { live, roleFor, store, useSession, useStore } from '../lib/store';
import { createProject, createTrack } from '../lib/mutate';
import { addVersionFromFile } from '../lib/uploads';
import { triggerDownload } from '../lib/playback';
import { errorMessage, toast } from '../lib/toast';
import {
  deleteSession, listSessions, loadSession, newLane, newSession, pruneAudio, putClipAudio, saveSession, sessionEnd,
  type Clip, type Lane, type StudioSession, laneVar } from './model';
import { StudioEngine } from './studioEngine';
import { decodeVersion } from './loadVersion';

/* ======================================================================
 * Route: /studio (session list, ?quick=1, ?version=<id>) and /studio/:id
 * ==================================================================== */
export function StudioScreen() {
  const { sessionId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const quick = params.get('quick');
  const versionParam = params.get('version');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (sessionId || (!quick && !versionParam)) return;
    let alive = true;
    (async () => {
      try {
        if (versionParam) {
          setBusy('Opening version…');
          const v = store.get('versions', versionParam);
          const t = v ? store.get('tracks', v.trackId) : undefined;
          if (!v || !t) throw new Error('That version is not in your library.');
          const ctx = new OfflineAudioContext(2, 1, 48000);
          const buf = await decodeVersion(v.id, ctx);
          const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => new Float32Array(buf.getChannelData(c)));
          const audioId = await putClipAudio({ sampleRate: buf.sampleRate, channels });
          const s = newSession(t.title, { trackId: t.id, bpm: t.bpm ?? 100 });
          s.lanes[0].name = `${t.title} · ${v.label}`;
          s.lanes.push(newLane(1, 'Overdub'));
          s.clips.push({ id: uuid(), laneId: s.lanes[0].id, audioId, name: v.label, start: 0, offset: v.trimStart, duration: (v.trimEnd ?? buf.duration) - v.trimStart, gain: 1, fadeIn: 0, fadeOut: 0, source: 'import' });
          await saveSession(s);
          if (alive) navigate(`/studio/${s.id}`, { replace: true });
        } else {
          const d = new Date();
          const s = newSession(`Idea ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`);
          s.lanes[0].name = 'Idea';
          s.lanes[0].armed = true;
          await saveSession(s);
          if (alive) navigate(`/studio/${s.id}?arm=1`, { replace: true });
        }
      } catch (e) {
        toast(errorMessage(e), { tone: 'error' });
        if (alive) navigate('/studio', { replace: true });
      } finally {
        if (alive) setBusy(null);
      }
    })();
    return () => { alive = false; };
  }, [sessionId, quick, versionParam, navigate]);

  if (busy) return <div className="page"><div className="row muted" role="status"><span className="spinner" />{busy}</div></div>;
  if (sessionId) return <StudioEditor key={sessionId} id={sessionId} />;
  return <SessionList />;
}

/* ------------------------------------------------------------- sessions */
function SessionList() {
  const [sessions, setSessions] = useState<StudioSession[] | null>(null);
  const navigate = useNavigate();
  const { confirm, prompt } = useConfirm();
  const refresh = useCallback(() => { void listSessions().then(setSessions); }, []);
  useEffect(refresh, [refresh]);

  const create = async () => {
    const title = await prompt({ title: 'New session', input: { label: 'Session name', value: 'Untitled session' }, confirm: 'Create' });
    if (!title) return;
    const s = newSession(title);
    await saveSession(s);
    navigate(`/studio/${s.id}`);
  };

  return (
    <div className="page studio-list">
      <header className="page-head">
        <div className="grow">
          <div className="eyebrow">Studio</div>
          <h1 className="display display-m">Sessions</h1>
        </div>
        <Link className="btn" to="/studio?quick=1"><Icon name="mic" size={18} />Capture an idea</Link>
        <button className="btn btn-primary" onClick={create}><Icon name="plus" size={18} />New session</button>
      </header>
      {sessions === null ? <div className="spinner" role="status" aria-label="Loading" /> : sessions.length === 0 ? (
        <Empty icon="layers" title="Nothing recorded yet" body="Sessions are multitrack sketches that live on this device. Record over a version, layer ideas, then bounce the mix back into your library." action={<button className="btn btn-primary" onClick={create}>Start a session</button>} />
      ) : (
        <ul className="panel" aria-label="Sessions">
          {sessions.map((s) => {
            const t = s.trackId ? store.get('tracks', s.trackId) : undefined;
            return (
              <li key={s.id} className="list-row">
                <Link to={`/studio/${s.id}`} className="grow col" style={{ gap: 2 }}>
                  <span className="t-title ellipsis">{s.title}</span>
                  <span className="t-sub">
                    {s.lanes.length} {s.lanes.length === 1 ? 'lane' : 'lanes'} · {s.clips.length} clips · {formatTime(sessionEnd(s))} · {s.bpm} BPM
                    {t && <> · from “{t.title}”</>}
                  </span>
                </Link>
                <span className="faint mono">{new Date(s.updatedAt).toLocaleDateString()}</span>
                <MenuButton label={`Options for ${s.title}`} items={[
                  { label: 'Rename', icon: 'edit', onSelect: async () => {
                    const title = await prompt({ title: 'Rename session', input: { label: 'Session name', value: s.title }, confirm: 'Rename' });
                    if (title) { await saveSession({ ...s, title }); refresh(); }
                  } },
                  { label: 'Delete', icon: 'trash', danger: true, onSelect: async () => {
                    if (await confirm({ title: `Delete “${s.title}”?`, body: 'Recordings in this session that were not saved to your library will be lost.', confirm: 'Delete', danger: true })) { await deleteSession(s); refresh(); }
                  } },
                ]} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- editor */
const LANE_H = 84;
const HEADER_W = 232;
const EDGE = 8;

type DragKind = 'move' | 'trim-l' | 'trim-r' | 'fade-in' | 'fade-out';

function StudioEditor({ id }: { id: string }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const session = useSession();
  const rec = session.settings.recording;
  const [s, setS] = useState<StudioSession | null>(null);
  const [missing, setMissing] = useState(false);
  const eng = useMemo(() => new StudioEngine(), []);
  const [, force] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [pps, setPps] = useState(60);
  const [level, setLevel] = useState<[number, number]>([0, 0]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [counting, setCounting] = useState(false);
  const undo = useRef<StudioSession[]>([]);
  const redo = useRef<StudioSession[]>([]);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const importLane = useRef<string | null>(null);
  const { confirm, prompt } = useConfirm();

  // Load + dispose.
  useEffect(() => {
    let alive = true;
    void loadSession(id).then(async (loaded) => {
      if (!alive) return;
      if (!loaded) { setMissing(true); return; }
      await eng.preload(loaded);
      if (!alive) return;
      setS(loaded);
      if (params.get('arm') && loaded.lanes.some((l) => l.armed)) void openInput();
    });
    eng.onLevel = (p) => setLevel(p);
    return () => {
      alive = false;
      void eng.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, eng]);

  const persist = (next: StudioSession) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { void saveSession(next); }, 300);
  };
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);
  const latest = useRef<StudioSession | null>(null);
  latest.current = s;
  useEffect(() => () => {
    const cur = latest.current;
    if (cur) void saveSession(cur).then(() => pruneAudio(cur));
  }, []);

  /** Apply a change: record undo, save, update mixer. */
  const commit = useCallback((fn: (cur: StudioSession) => StudioSession, opts: { history?: boolean } = {}) => {
    setS((cur) => {
      if (!cur) return cur;
      const next = { ...fn(cur), updatedAt: Date.now() };
      if (opts.history !== false) {
        undo.current.push(cur);
        if (undo.current.length > 100) undo.current.shift();
        redo.current = [];
      }
      eng.applyMix(next.lanes);
      persist(next);
      return next;
    });
  }, [eng]);

  const doUndo = () => setS((cur) => {
    const prev = undo.current.pop();
    if (!cur || !prev) return cur;
    redo.current.push(cur);
    eng.applyMix(prev.lanes);
    persist(prev);
    return prev;
  });
  const doRedo = () => setS((cur) => {
    const next = redo.current.pop();
    if (!cur || !next) return cur;
    undo.current.push(cur);
    eng.applyMix(next.lanes);
    persist(next);
    return next;
  });

  // ---------------------------------------------------------- transport
  const startPlay = async (from = eng.position) => {
    if (!s) return;
    if (player.state.playing) player.pause();
    await eng.play(s, from, { metronome: s.metronome });
    setPlaying(true);
  };
  const stopPlay = () => { eng.stop(); setPlaying(false); force((n) => n + 1); };
  const seek = (t: number) => {
    if (eng.recording) return;
    const wasPlaying = eng.playing;
    eng.stop();
    eng.setPosition(Math.max(0, t));
    if (wasPlaying && !recording) void startPlay(Math.max(0, t));
    force((n) => n + 1);
  };

  async function openInput() {
    try {
      await eng.openInput({ deviceId: rec.inputDeviceId, echoCancellation: rec.echoCancellation, noiseSuppression: rec.noiseSuppression, autoGainControl: rec.autoGainControl });
      force((n) => n + 1);
    } catch (e) {
      const msg = (e as Error).name === 'NotAllowedError' ? 'Microphone access was denied. Allow it in your browser or system settings.' : errorMessage(e);
      toast(msg, { tone: 'error' });
      commit((cur) => ({ ...cur, lanes: cur.lanes.map((l) => ({ ...l, armed: false })) }), { history: false });
    }
  }

  const toggleArm = async (laneId: string) => {
    if (!s) return;
    const willArm = !s.lanes.find((l) => l.id === laneId)?.armed;
    // Single input: arming one lane disarms the others.
    commit((cur) => ({ ...cur, lanes: cur.lanes.map((l) => ({ ...l, armed: l.id === laneId ? willArm : false })) }), { history: false });
    if (willArm) await openInput();
    else { eng.closeInput(); setLevel([0, 0]); force((n) => n + 1); }
  };

  const startRecording = async () => {
    if (!s || recording) return;
    let lane = s.lanes.find((l) => l.armed);
    if (!lane) {
      if (s.lanes.length === 1) { await toggleArm(s.lanes[0].id); lane = { ...s.lanes[0], armed: true }; }
      else { toast('Arm a lane to record into.', { tone: 'error' }); return; }
    }
    if (!eng.hasInput) await openInput();
    if (!eng.hasInput) return;
    if (player.state.playing) player.pause();
    try {
      const countIn = rec.countInBars;
      setCounting(countIn > 0);
      await eng.record(s, eng.position, { countInBars: countIn, metronome: s.metronome || rec.metronomeDefault, armedLane: lane.id });
      setRecording(true);
      setPlaying(true);
      announce(countIn > 0 ? `Count-in, ${countIn} bar${countIn > 1 ? 's' : ''}, then recording` : 'Recording');
      if (countIn > 0) setTimeout(() => setCounting(false), (countIn * s.timeSig[0] * 60_000) / s.bpm);
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    }
  };

  const stopRecording = async () => {
    if (!s) return;
    const laneId = s.lanes.find((l) => l.armed)?.id ?? s.lanes[0].id;
    const r = await eng.stopRecording(rec.latencyCompensationMs);
    setRecording(false);
    setPlaying(false);
    setCounting(false);
    announce('Recording stopped');
    if (!r) return;
    const total = r.audio.channels[0].length / r.audio.sampleRate;
    // Count-in pre-roll stays in the audio; drag the clip's left edge to reveal it.
    const trimLeft = Math.max(0, r.from - r.timelineStart);
    if (total - trimLeft < 0.05) return;
    const audioId = await putClipAudio(r.audio);
    eng.addAudio(audioId, r.audio);
    const n = s.clips.filter((c) => c.source === 'recording').length + 1;
    const clip: Clip = {
      id: uuid(), laneId, audioId, name: `Take ${n}`, start: r.timelineStart + trimLeft, offset: trimLeft,
      duration: total - trimLeft, gain: 1, fadeIn: 0.005, fadeOut: 0.01, source: 'recording',
    };
    commit((cur) => ({ ...cur, clips: [...cur.clips, clip] }));
    setSelected(clip.id);
    force((x) => x + 1);
  };

  // ---------------------------------------------------------- editing
  const selectedClip = s?.clips.find((c) => c.id === selected) ?? null;
  const beat = s ? 60 / s.bpm : 0.6;
  const snapT = (t: number, alt = false) => (s?.snap && !alt ? Math.round(t / beat) * beat : t);

  const splitAt = (clipId: string, t: number) => commit((cur) => {
    const c = cur.clips.find((x) => x.id === clipId);
    if (!c || t <= c.start + 0.02 || t >= c.start + c.duration - 0.02) return cur;
    const left: Clip = { ...c, duration: t - c.start, fadeOut: 0.005 };
    const right: Clip = { ...c, id: uuid(), start: t, offset: c.offset + (t - c.start), duration: c.start + c.duration - t, fadeIn: 0.005, name: `${c.name} (b)` };
    return { ...cur, clips: cur.clips.flatMap((x) => (x.id === clipId ? [left, right] : [x])) };
  });

  const split = () => {
    if (!s) return;
    const t = eng.position;
    const target = selectedClip && t > selectedClip.start && t < selectedClip.start + selectedClip.duration
      ? selectedClip : s.clips.find((c) => t > c.start && t < c.start + c.duration);
    if (target) splitAt(target.id, t);
  };

  const removeClip = (clipId: string | null) => {
    if (!clipId) return;
    commit((cur) => ({ ...cur, clips: cur.clips.filter((c) => c.id !== clipId) }));
    setSelected(null);
  };

  const updateClip = (clipId: string, patch: Partial<Clip>, history = true) => commit((cur) => ({ ...cur, clips: cur.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)) }), { history });
  const updateLane = (laneId: string, patch: Partial<Lane>, history = true) => commit((cur) => ({ ...cur, lanes: cur.lanes.map((l) => (l.id === laneId ? { ...l, ...patch } : l)) }), { history });

  const addLane = () => commit((cur) => ({ ...cur, lanes: [...cur.lanes, newLane(cur.lanes.length)] }));
  const removeLane = async (laneId: string) => {
    if (!s) return;
    const lane = s.lanes.find((l) => l.id === laneId);
    const clips = s.clips.filter((c) => c.laneId === laneId).length;
    if (clips && !(await confirm({ title: `Remove “${lane?.name}”?`, body: `${clips} clip${clips > 1 ? 's' : ''} on this lane will be removed. You can undo this.`, confirm: 'Remove', danger: true }))) return;
    commit((cur) => ({ ...cur, lanes: cur.lanes.filter((l) => l.id !== laneId), clips: cur.clips.filter((c) => c.laneId !== laneId) }));
  };

  const importInto = (laneId: string) => { importLane.current = laneId; fileInput.current?.click(); };
  const onImportFiles = async (files: FileList | null) => {
    const laneId = importLane.current;
    if (!files?.length || !laneId) return;
    for (const f of [...files]) {
      try {
        const buf = await eng.ctx.decodeAudioData(await f.arrayBuffer());
        const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => new Float32Array(buf.getChannelData(c)));
        const audio = { sampleRate: buf.sampleRate, channels };
        const audioId = await putClipAudio(audio);
        eng.addAudio(audioId, audio);
        const at = eng.position;
        commit((cur) => ({ ...cur, clips: [...cur.clips, { id: uuid(), laneId, audioId, name: f.name.replace(/\.[^.]+$/, ''), start: at, offset: 0, duration: buf.duration, gain: 1, fadeIn: 0, fadeOut: 0, source: 'import' }] }));
      } catch {
        toast(`Could not decode ${f.name} on this device.`, { tone: 'error' });
      }
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  // Drag interactions on clips.
  const drag = useRef<{ kind: DragKind; clipId: string; x0: number; y0: number; orig: Clip; snapshot: StudioSession; moved: boolean } | null>(null);
  const onClipDown = (e: RPointerEvent, c: Clip, kind: DragKind) => {
    if (e.button !== 0 || !s) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelected(c.id);
    drag.current = { kind, clipId: c.id, x0: e.clientX, y0: e.clientY, orig: c, snapshot: s, moved: false };
  };
  const onClipMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d || !s) return;
    const dt = (e.clientX - d.x0) / pps;
    if (Math.abs(e.clientX - d.x0) > 2 || Math.abs(e.clientY - d.y0) > 2) d.moved = true;
    if (!d.moved) return;
    const o = d.orig;
    const srcDur = eng.durationOf(o.audioId) || o.offset + o.duration;
    let patch: Partial<Clip> = {};
    if (d.kind === 'move') {
      const start = Math.max(0, snapT(o.start + dt, e.altKey));
      const laneIdx = Math.max(0, Math.min(s.lanes.length - 1, s.lanes.findIndex((l) => l.id === o.laneId) + Math.round((e.clientY - d.y0) / LANE_H)));
      patch = { start, laneId: s.lanes[laneIdx].id };
    } else if (d.kind === 'trim-l') {
      const newStart = Math.max(o.start - o.offset, Math.min(o.start + o.duration - 0.05, snapT(o.start + dt, e.altKey)));
      const delta = newStart - o.start;
      patch = { start: newStart, offset: o.offset + delta, duration: o.duration - delta };
    } else if (d.kind === 'trim-r') {
      const end = Math.min(o.start + (srcDur - o.offset), Math.max(o.start + 0.05, snapT(o.start + o.duration + dt, e.altKey)));
      patch = { duration: end - o.start };
    } else if (d.kind === 'fade-in') {
      patch = { fadeIn: Math.max(0, Math.min(o.duration - o.fadeOut, o.fadeIn + dt)) };
    } else if (d.kind === 'fade-out') {
      patch = { fadeOut: Math.max(0, Math.min(o.duration - o.fadeIn, o.fadeOut - dt)) };
    }
    setS((cur) => (cur ? { ...cur, clips: cur.clips.map((c) => (c.id === d.clipId ? { ...c, ...patch } : c)) } : cur));
  };
  const onClipUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.moved) return;
    setS((cur) => {
      if (!cur) return cur;
      undo.current.push(d.snapshot);
      redo.current = [];
      persist(cur);
      return cur;
    });
  };

  // Keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable=true], [role=dialog]')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (recording && e.code !== 'Space' && e.key.toLowerCase() !== 'r') return;
      if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); if (recording) void stopRecording(); else if (eng.playing) stopPlay(); else void startPlay(); }
      else if (e.key.toLowerCase() === 'r' && !mod) { e.preventDefault(); e.stopPropagation(); if (recording) void stopRecording(); else void startRecording(); }
      else if (e.key.toLowerCase() === 's' && !mod) { e.preventDefault(); e.stopPropagation(); split(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); e.stopPropagation(); removeClip(selected); }
      else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) doRedo(); else doUndo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
      else if (e.key === 'Enter' && !mod && !el.closest('button, a')) { e.preventDefault(); e.stopPropagation(); seek(0); }
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !el.closest('.studio-clip, [role=slider], [role=menu]') && s) {
        e.preventDefault(); e.stopPropagation();
        const step = (e.shiftKey ? s.timeSig[0] : 1) * (60 / s.bpm);
        seek(Math.max(0, eng.position + (e.key === 'ArrowLeft' ? -step : step)));
      }
      else if (e.key === '=' || e.key === '+') { e.stopPropagation(); setPps((p) => Math.min(800, p * 1.25)); }
      else if (e.key === '-') { e.stopPropagation(); setPps((p) => Math.max(8, p / 1.25)); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (missing) return <div className="page"><Empty title="Session not found" body="It may have been deleted, or it was created on another device — sessions live on the device that made them." action={<Link className="btn" to="/studio">All sessions</Link>} /></div>;
  if (!s) return <div className="page"><div className="spinner" role="status" aria-label="Loading session" /></div>;

  const length = Math.max(60, sessionEnd(s) + 30, eng.position + 20);
  const width = Math.ceil(length * pps);
  const barSec = beat * s.timeSig[0];
  const armed = s.lanes.find((l) => l.armed);
  const linkedTrack = s.trackId ? store.get('tracks', s.trackId) : undefined;

  return (
    <div className="studio" aria-label={`Studio session ${s.title}`}>
      <header className="studio-head">
        <Link to="/studio" className="icon-btn" aria-label="All sessions"><Icon name="chevron-left" /></Link>
        <div className="grow col" style={{ gap: 0, minWidth: 0 }}>
          <span className="eyebrow">Studio{linkedTrack ? ` · ${linkedTrack.title}` : ''}</span>
          <input
            className="input-bare studio-title display" aria-label="Session name" value={s.title}
            onChange={(e) => setS({ ...s, title: e.target.value })} onBlur={() => commit((cur) => cur)}
          />
        </div>
        <div className="studio-tools row wrap">
          <label className="row studio-field">
            <span className="eyebrow">BPM</span>
            <input className="input studio-num mono" type="number" min={30} max={300} step={1} value={s.bpm} aria-label="Tempo in BPM"
              onChange={(e) => { const v = Number(e.target.value); if (v >= 30 && v <= 300) commit((cur) => ({ ...cur, bpm: v }), { history: false }); }} />
          </label>
          <label className="row studio-field">
            <span className="eyebrow">Meter</span>
            <select className="select studio-num mono" aria-label="Time signature" value={s.timeSig.join('/')} onChange={(e) => { const [a, b] = e.target.value.split('/').map(Number); commit((cur) => ({ ...cur, timeSig: [a, b] })); }}>
              {['2/4', '3/4', '4/4', '5/4', '6/8', '7/8'].map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <button className="icon-btn" aria-pressed={s.metronome} aria-label="Metronome" title="Metronome" onClick={() => commit((cur) => ({ ...cur, metronome: !cur.metronome }), { history: false })}><Icon name="metronome" /></button>
          <button className="icon-btn" aria-pressed={s.snap} aria-label="Snap to beat" title="Snap to beat (hold Alt to bypass)" onClick={() => commit((cur) => ({ ...cur, snap: !cur.snap }), { history: false })}><Icon name="magnet" /></button>
          <span className="studio-sep" aria-hidden="true" />
          <button className="icon-btn" aria-label="Zoom out" onClick={() => setPps((p) => Math.max(8, p / 1.4))}><Icon name="zoomout" /></button>
          <button className="icon-btn" aria-label="Zoom in" onClick={() => setPps((p) => Math.min(800, p * 1.4))}><Icon name="zoomin" /></button>
          <button className="icon-btn" aria-label="Undo" disabled={!undo.current.length} onClick={doUndo}><Icon name="undo" /></button>
          <button className="icon-btn" aria-label="Redo" disabled={!redo.current.length} onClick={doRedo}><Icon name="redo" /></button>
          <button className="btn btn-primary" onClick={() => setSaveOpen(true)} disabled={!s.clips.length}><Icon name="upload" size={18} />Bounce</button>
        </div>
      </header>

      <div className="studio-transport">
        <button className="icon-btn" aria-label="Return to start" onClick={() => seek(0)}><Icon name="prev" /></button>
        <button className="play-btn" aria-label={playing ? 'Stop' : 'Play'} onClick={() => (recording ? void stopRecording() : playing ? stopPlay() : void startPlay())}>
          <Icon name={playing ? 'pause' : 'play'} size={20} />
        </button>
        <button className={`rec-btn${recording ? ' on' : ''}`} aria-pressed={recording} aria-label={recording ? 'Stop recording' : 'Record'} onClick={() => (recording ? void stopRecording() : void startRecording())}>
          <Icon name="record" size={18} />
        </button>
        <TimeReadout eng={eng} bpm={s.bpm} beatsPerBar={s.timeSig[0]} />
        <div className="grow" />
        <div className="row" aria-live="polite">
          {counting ? <span className="badge accent">Count-in</span> : recording ? <span className="badge accent"><span className="dot rec-dot" />Recording into {armed?.name}</span> : armed ? <span className="badge">Armed · {armed.name}</span> : null}
        </div>
        <Meter level={level} active={eng.hasInput} />
      </div>

      <div className="studio-body scroll" ref={scroller}>
        <div className="studio-grid" style={{ width: HEADER_W + width }}>
          {/* Ruler */}
          <div className="studio-ruler-row">
            <div className="studio-corner" style={{ width: HEADER_W }}>
              <button className="btn btn-sm btn-ghost" onClick={addLane}><Icon name="plus" size={16} />Lane</button>
            </div>
            <Ruler width={width} pps={pps} barSec={barSec} beatsPerBar={s.timeSig[0]} onSeek={(t) => seek(t)} />
          </div>
          {s.lanes.map((lane) => (
            <div key={lane.id} className="studio-lane-row" style={{ height: LANE_H }}>
              <LaneHeader
                lane={lane} width={HEADER_W}
                onChange={(p, h) => updateLane(lane.id, p, h)} onArm={() => void toggleArm(lane.id)}
                onImport={() => importInto(lane.id)} onRemove={() => void removeLane(lane.id)}
                onRename={async () => { const name = await prompt({ title: 'Rename lane', input: { label: 'Lane name', value: lane.name }, confirm: 'Rename' }); if (name) updateLane(lane.id, { name }); }}
              />
              <div className="studio-lane" style={{ width }} onPointerDown={(e) => { if (e.target === e.currentTarget) { setSelected(null); seek(snapT((e.clientX - e.currentTarget.getBoundingClientRect().left) / pps, e.altKey)); } }}>
                <BeatGrid width={width} pps={pps} beat={beat} beatsPerBar={s.timeSig[0]} />
                {s.clips.filter((c) => c.laneId === lane.id).map((c) => (
                  <ClipView key={c.id} clip={c} eng={eng} pps={pps} color={laneVar(lane.color)} selected={c.id === selected}
                    dim={!(s.lanes.some((l) => l.solo) ? lane.solo : !lane.mute)}
                    onDown={onClipDown} onMove={onClipMove} onUp={onClipUp}
                    onKey={(e) => {
                      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); const d = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? barSec : beat); updateClip(c.id, { start: Math.max(0, c.start + d) }); }
                    }}
                  />
                ))}
              </div>
            </div>
          ))}
          <Playhead eng={eng} pps={pps} offset={HEADER_W} scroller={scroller} />
        </div>
      </div>

      {selectedClip && (
        <ClipInspector
          clip={selectedClip}
          onChange={(p, h) => updateClip(selectedClip.id, p, h)}
          onSplit={split} onDelete={() => removeClip(selectedClip.id)}
          onRename={async () => { const name = await prompt({ title: 'Rename clip', input: { label: 'Clip name', value: selectedClip.name }, confirm: 'Rename' }); if (name) updateClip(selectedClip.id, { name }); }}
        />
      )}

      <input ref={fileInput} type="file" accept={ACCEPT_AUDIO} multiple hidden onChange={(e) => void onImportFiles(e.target.files)} />
      <BounceDialog open={saveOpen} onClose={() => setSaveOpen(false)} session={s} eng={eng} onLinked={(trackId) => commit((cur) => ({ ...cur, trackId }), { history: false })} onOpenTrack={(tid) => navigate(`/track/${tid}`)} />
    </div>
  );
}

/* ------------------------------------------------------------- parts */
function TimeReadout({ eng, bpm, beatsPerBar }: { eng: StudioEngine; bpm: number; beatsPerBar: number }) {
  const t = useEngineClock(eng);
  const beatLen = 60 / bpm;
  const beats = Math.floor(t / beatLen + 1e-6);
  const bar = Math.floor(beats / beatsPerBar) + 1;
  const b = (beats % beatsPerBar) + 1;
  return (
    <div className="studio-time" aria-label="Playhead position">
      <span className="mono studio-time-main">{formatTime(t, { tenths: true })}</span>
      <span className="mono faint">{bar}.{b}</span>
    </div>
  );
}

function useEngineClock(eng: StudioEngine): number {
  const [t, setT] = useState(eng.position);
  useEffect(() => {
    let raf = 0;
    const loop = () => { setT(eng.position); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [eng]);
  return t;
}

function Playhead({ eng, pps, offset, scroller }: { eng: StudioEngine; pps: number; offset: number; scroller: RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const x = offset + eng.position * pps;
      if (ref.current) ref.current.style.transform = `translateX(${x}px)`;
      const sc = scroller.current;
      if (sc && eng.playing) {
        const right = sc.scrollLeft + sc.clientWidth;
        if (x > right - 80) sc.scrollLeft = x - offset - 40;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [eng, pps, offset, scroller]);
  return <div ref={ref} className="studio-playhead" aria-hidden="true" />;
}

function Ruler({ width, pps, barSec, beatsPerBar, onSeek }: { width: number; pps: number; barSec: number; beatsPerBar: number; onSeek: (t: number) => void }) {
  const bars = Math.ceil(width / pps / barSec);
  const every = Math.max(1, Math.ceil(56 / (barSec * pps)));
  const marks = [];
  for (let i = 0; i < bars; i += every) {
    marks.push(
      <span key={i} className="studio-bar-mark" style={{ left: i * barSec * pps }}>
        <span className="mono">{i + 1}</span>
        {barSec * pps * every > 90 && <span className="mono faint">{formatTime(i * barSec)}</span>}
      </span>,
    );
  }
  return (
    <div className="studio-ruler" style={{ width }} title="Click to move the playhead (arrow keys also move it by a beat)"
      onPointerDown={(e) => onSeek((e.clientX - e.currentTarget.getBoundingClientRect().left) / pps)}>
      {marks}
      <span className="sr-only">{beatsPerBar} beats per bar</span>
    </div>
  );
}

function BeatGrid({ width, pps, beat, beatsPerBar }: { width: number; pps: number; beat: number; beatsPerBar: number }) {
  const showBeats = beat * pps >= 10;
  const unit = showBeats ? beat : beat * beatsPerBar;
  return (
    <div className="studio-beatgrid" aria-hidden="true" style={{
      width,
      backgroundImage: `repeating-linear-gradient(to right, var(--line-strong) 0 1px, transparent 1px ${beat * beatsPerBar * pps}px)${showBeats ? `, repeating-linear-gradient(to right, var(--line) 0 1px, transparent 1px ${unit * pps}px)` : ''}`,
    }} />
  );
}

function LaneHeader({ lane, width, onChange, onArm, onImport, onRemove, onRename }: {
  lane: Lane; width: number; onChange: (p: Partial<Lane>, history?: boolean) => void; onArm: () => void; onImport: () => void; onRemove: () => void; onRename: () => void;
}) {
  return (
    <div className="studio-lane-head" style={{ width }}>
      <div className="row" style={{ gap: 6 }}>
        <span className="lane-swatch" style={{ background: laneVar(lane.color) }} aria-hidden="true" />
        <span className="grow ellipsis t-title" title={lane.name}>{lane.name}</span>
        <MenuButton label={`Lane options for ${lane.name}`} className="icon-btn sm" items={[
          { label: 'Import audio…', icon: 'upload', onSelect: onImport },
          { label: 'Rename', icon: 'edit', onSelect: onRename },
          { separator: true },
          { label: 'Remove lane', icon: 'trash', danger: true, onSelect: onRemove },
        ]} />
      </div>
      <div className="row" style={{ gap: 4 }}>
        <button className={`lane-toggle${lane.mute ? ' on' : ''}`} aria-pressed={lane.mute} aria-label={`Mute ${lane.name}`} onClick={() => onChange({ mute: !lane.mute })}>M</button>
        <button className={`lane-toggle solo${lane.solo ? ' on' : ''}`} aria-pressed={lane.solo} aria-label={`Solo ${lane.name}`} onClick={() => onChange({ solo: !lane.solo })}>S</button>
        <button className={`lane-toggle arm${lane.armed ? ' on' : ''}`} aria-pressed={lane.armed} aria-label={`Arm ${lane.name} for recording`} onClick={onArm}><Icon name="record" size={11} /></button>
        <div className="grow col" style={{ gap: 0 }}>
          <Range label={`${lane.name} volume`} min={0} max={2} step={0.01} value={lane.gain} valueText={gainText(lane.gain)} onChange={(v) => onChange({ gain: v }, false)} style={{ height: 18 }} />
          <Range label={`${lane.name} pan`} min={-1} max={1} step={0.01} value={lane.pan} valueText={panText(lane.pan)} onChange={(v) => onChange({ pan: Math.abs(v) < 0.04 ? 0 : v }, false)} style={{ height: 18 }} />
        </div>
      </div>
    </div>
  );
}

function ClipView({ clip, eng, pps, color, selected, dim, onDown, onMove, onUp, onKey }: {
  clip: Clip; eng: StudioEngine; pps: number; color: string; selected: boolean; dim: boolean;
  onDown: (e: RPointerEvent, c: Clip, k: DragKind) => void; onMove: (e: RPointerEvent) => void; onUp: () => void; onKey: (e: RKeyboardEvent) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const w = Math.max(4, clip.duration * pps);
  useEffect(() => {
    const c = canvas.current;
    const peaks = eng.peaksFor(clip.audioId);
    const total = eng.durationOf(clip.audioId);
    if (!c || !peaks || !total) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.min(8000, Math.ceil(w));
    const h = LANE_H - 26;
    c.width = cw * dpr;
    c.height = h * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.fillStyle = getComputedStyle(c).getPropertyValue('--text').trim();
    const buckets = peaks.length / 2;
    const b0 = (clip.offset / total) * buckets;
    const b1 = ((clip.offset + clip.duration) / total) * buckets;
    for (let x = 0; x < cw; x++) {
      const a = Math.floor(b0 + ((b1 - b0) * x) / cw);
      const b = Math.max(a + 1, Math.floor(b0 + ((b1 - b0) * (x + 1)) / cw));
      let mn = 0, mx = 0;
      for (let i = a; i < b && i < buckets; i++) { mn = Math.min(mn, peaks[i * 2]); mx = Math.max(mx, peaks[i * 2 + 1]); }
      const k = Math.min(1, clip.gain);
      g.fillRect(x, h / 2 - mx * k * (h / 2), 1, Math.max(1, (mx - mn) * k * (h / 2)));
    }
  }, [eng, clip.audioId, clip.offset, clip.duration, clip.gain, w]);

  const fi = Math.min(w / 2, clip.fadeIn * pps);
  const fo = Math.min(w / 2, clip.fadeOut * pps);
  return (
    <div
      className={`studio-clip${selected ? ' selected' : ''}${dim ? ' dim' : ''}`}
      style={{ left: clip.start * pps, width: w, ['--clip' as string]: color }}
      tabIndex={0} role="button" aria-pressed={selected}
      aria-label={`${clip.name}, starts ${formatTime(clip.start, { tenths: true })}, length ${formatTime(clip.duration, { tenths: true })}`}
      onPointerDown={(e) => {
        const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
        onDown(e, clip, x < EDGE ? 'trim-l' : x > w - EDGE ? 'trim-r' : 'move');
      }}
      onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onKeyDown={onKey}
    >
      <div className="studio-clip-name ellipsis">{clip.name}</div>
      <canvas ref={canvas} className="studio-clip-wave" style={{ width: Math.min(8000, Math.ceil(w)) === Math.ceil(w) ? w : '100%', height: LANE_H - 26 }} aria-hidden="true" />
      <svg className="studio-fades" width={w} height={LANE_H - 8} aria-hidden="true">
        {fi > 0 && <path d={`M0 ${LANE_H - 8} L${fi} 0 L0 0 Z`} />}
        {fo > 0 && <path d={`M${w} ${LANE_H - 8} L${w - fo} 0 L${w} 0 Z`} />}
      </svg>
      <span className="fade-handle in" style={{ left: Math.max(0, fi - 5) }} onPointerDown={(e) => onDown(e, clip, 'fade-in')} aria-hidden="true" />
      <span className="fade-handle out" style={{ right: Math.max(0, fo - 5) }} onPointerDown={(e) => onDown(e, clip, 'fade-out')} aria-hidden="true" />
    </div>
  );
}

function ClipInspector({ clip, onChange, onSplit, onDelete, onRename }: { clip: Clip; onChange: (p: Partial<Clip>, history?: boolean) => void; onSplit: () => void; onDelete: () => void; onRename: () => void }) {
  const db = clip.gain > 0 ? 20 * Math.log10(clip.gain) : -60;
  return (
    <section className="studio-inspector" aria-label={`Clip ${clip.name}`}>
      <button className="t-title ellipsis studio-insp-name" onClick={onRename} title="Rename clip">{clip.name}</button>
      <span className="mono faint">{formatTime(clip.start, { tenths: true })} → {formatTime(clip.start + clip.duration, { tenths: true })}</span>
      <label className="row studio-field"><span className="eyebrow">Gain</span>
        <Range label="Clip gain" min={-24} max={12} step={0.5} value={Math.max(-24, db)} valueText={`${db.toFixed(1)} dB`} onChange={(v) => onChange({ gain: Math.pow(10, v / 20) }, false)} style={{ width: 120 }} />
        <span className="mono faint" style={{ width: 54 }}>{db.toFixed(1)} dB</span>
      </label>
      <label className="row studio-field"><span className="eyebrow">Fade in</span>
        <input className="input studio-num mono" type="number" min={0} step={0.05} value={Number(clip.fadeIn.toFixed(2))} aria-label="Fade in seconds" onChange={(e) => onChange({ fadeIn: Math.max(0, Math.min(clip.duration / 2, Number(e.target.value) || 0)) })} />
      </label>
      <label className="row studio-field"><span className="eyebrow">Fade out</span>
        <input className="input studio-num mono" type="number" min={0} step={0.05} value={Number(clip.fadeOut.toFixed(2))} aria-label="Fade out seconds" onChange={(e) => onChange({ fadeOut: Math.max(0, Math.min(clip.duration / 2, Number(e.target.value) || 0)) })} />
      </label>
      <div className="grow" />
      <button className="btn btn-sm" onClick={onSplit}><Icon name="split" size={16} />Split <span className="kbd">S</span></button>
      <button className="btn btn-sm btn-danger" onClick={onDelete}><Icon name="trash" size={16} />Delete</button>
    </section>
  );
}

function Meter({ level, active }: { level: [number, number]; active: boolean }) {
  const db = (v: number) => (v > 0 ? 20 * Math.log10(v) : -90);
  const pct = (v: number) => `${Math.max(0, Math.min(100, ((db(v) + 60) / 60) * 100))}%`;
  const clip = level[0] >= 0.99 || level[1] >= 0.99;
  return (
    <div className={`studio-meter${active ? '' : ' off'}${clip ? ' clip' : ''}`} role="meter" aria-label="Input level" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(-60, db(Math.max(...level))))}>
      <i style={{ width: active ? pct(level[0]) : 0 }} />
      <i style={{ width: active ? pct(level[1]) : 0 }} />
      <span className="sr-only">{active ? (clip ? 'Clipping' : 'Input open') : 'No input'}</span>
    </div>
  );
}

const gainText = (g: number) => (g <= 0 ? '-∞ dB' : `${(20 * Math.log10(g)).toFixed(1)} dB`);
const panText = (p: number) => (Math.abs(p) < 0.01 ? 'Center' : `${Math.round(Math.abs(p) * 100)}% ${p < 0 ? 'left' : 'right'}`);

/* ------------------------------------------------------------- bounce */
function BounceDialog({ open, onClose, session, eng, onLinked, onOpenTrack }: { open: boolean; onClose: () => void; session: StudioSession; eng: StudioEngine; onLinked: (trackId: string) => void; onOpenTrack: (trackId: string) => void }) {
  const fmtSetting = useSession().settings.recording.format;
  const { format, fellBack } = wavFormatFor(fmtSetting);
  const linked = session.trackId ? store.get('tracks', session.trackId) : undefined;
  const writable = useStore(() => [...store.table('projects').values()].filter((p) => live(p) && ['owner', 'editor'].includes(roleFor(p.id) ?? '')).sort((a, b) => b.updatedAt - a.updatedAt));
  const tracks = useStore(() => [...store.table('tracks').values()].filter((t) => live(t) && writable.some((p) => p.id === t.projectId)).sort((a, b) => b.updatedAt - a.updatedAt), [writable]);
  const [mode, setMode] = useState<'linked' | 'existing' | 'new'>(linked ? 'linked' : 'new');
  const [trackId, setTrackId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [title, setTitle] = useState(session.title);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => { if (open) { setMode(linked ? 'linked' : 'new'); setTitle(session.title); } }, [open, linked, session.title]);

  const render = async () => {
    setBusy('Rendering mix…');
    const mix = await eng.mixdown(session);
    return encodeWav(mix.channels, mix.sampleRate, format);
  };

  const exportFile = async () => {
    try {
      const blob = await render();
      const url = URL.createObjectURL(blob);
      triggerDownload(url, `${title || 'Mixdown'}.wav`);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(null); }
  };

  const save = async () => {
    try {
      let target = mode === 'linked' ? linked?.id : mode === 'existing' ? trackId : null;
      if (mode === 'new') {
        let pid = projectId;
        if (!pid) pid = (await createProject(newProjectTitle.trim() || 'Studio sessions')).id;
        target = (await createTrack(pid, title.trim() || session.title, { bpm: session.bpm })).id;
      }
      if (!target) { toast('Choose a track to save to.', { tone: 'error' }); return; }
      const blob = await render();
      setBusy('Saving to library…');
      const source = session.clips.every((c) => c.source === 'recording') && session.lanes.length === 1 ? 'recording' : 'mixdown';
      await addVersionFromFile(target, blob, `${title || session.title}.wav`, { source });
      onLinked(target);
      toast('Saved to your library. It will upload in the background.', { tone: 'success', action: { label: 'Open', run: () => onOpenTrack(target!) } });
      onClose();
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Bounce to library" footer={<>
      <button className="btn btn-ghost" onClick={exportFile} disabled={!!busy}><Icon name="download" size={18} />Export WAV</button>
      <div className="grow" />
      <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" onClick={save} disabled={!!busy || (mode === 'existing' && !trackId)}>{busy ? <><span className="spinner" />{busy}</> : 'Save'}</button>
    </>}>
      <div className="dialog-body">
        <p className="muted">
          Renders every audible lane with its volume, pan, clip gain and fades into a lossless {format === 'wav16' ? '16-bit' : format === 'wav24' ? '24-bit' : '32-bit float'} WAV at {eng.ctx.sampleRate / 1000} kHz.
          {fellBack && ' Your recording format is FLAC, which browsers cannot encode, so Scape writes 24-bit WAV instead — it is just as lossless.'}
        </p>
        <fieldset className="col bounce-options" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
          <legend className="label" style={{ marginBottom: 6 }}>Save as</legend>
          {linked && (
            <label className="bounce-option"><input type="radio" name="bounce" checked={mode === 'linked'} onChange={() => setMode('linked')} />
              <span>New version of <strong>{linked.title}</strong></span></label>
          )}
          <label className="bounce-option"><input type="radio" name="bounce" checked={mode === 'existing'} onChange={() => setMode('existing')} disabled={!tracks.length} />
            <span>New version of another track</span></label>
          {mode === 'existing' && (
            <select className="select" aria-label="Track" value={trackId} onChange={(e) => setTrackId(e.target.value)}>
              <option value="">Choose a track…</option>
              {writable.map((p) => (
                <optgroup key={p.id} label={p.title}>
                  {tracks.filter((t) => t.projectId === p.id).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </optgroup>
              ))}
            </select>
          )}
          <label className="bounce-option"><input type="radio" name="bounce" checked={mode === 'new'} onChange={() => setMode('new')} />
            <span>New track</span></label>
          {mode === 'new' && (
            <div className="col" style={{ gap: 10, paddingLeft: 26 }}>
              <div className="field"><label htmlFor="bounce-title">Track title</label><input id="bounce-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="field"><label htmlFor="bounce-project">Project</label>
                <select id="bounce-project" className="select" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">New project…</option>
                  {writable.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </div>
              {!projectId && <div className="field"><label htmlFor="bounce-newproj">New project name</label><input id="bounce-newproj" className="input" placeholder="Studio sessions" value={newProjectTitle} onChange={(e) => setNewProjectTitle(e.target.value)} /></div>}
            </div>
          )}
        </fieldset>
        <p className="hint">The session stays on this device, so you can keep working after bouncing.</p>
      </div>
    </Dialog>
  );
}
