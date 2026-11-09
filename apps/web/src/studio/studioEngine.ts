import { computePeaks } from '@aidenlive/scape-core';
import captureUrl from './capture-processor.js?url';
import { audibleLanes, getClipAudio, type Clip, type ClipAudio, type Lane, type StudioSession } from './model';
import { makeBuffer } from '../audio/wav';

/**
 * Studio audio engine: sample-accurate clip scheduling on its own
 * AudioContext, lossless input capture through an AudioWorklet, metronome,
 * count-in and offline mixdown.
 */
export interface RecordingResult { audio: ClipAudio; timelineStart: number; from: number }

interface LaneNodes { gain: GainNode; pan: StereoPannerNode }

export class StudioEngine {
  readonly ctx: AudioContext;
  private master: GainNode;
  private laneNodes = new Map<string, LaneNodes>();
  private buffers = new Map<string, AudioBuffer>();
  private peaks = new Map<string, number[]>();
  private sources: AudioScheduledSourceNode[] = [];
  private t0 = 0; // ctx time corresponding to timeline `from`
  private from = 0;
  playing = false;
  recording = false;
  private metroTimer: ReturnType<typeof setInterval> | null = null;
  private nextBeat = 0;
  private beatIndex = 0;

  // input
  private stream: MediaStream | null = null;
  private inputNode: MediaStreamAudioSourceNode | null = null;
  private capture: AudioWorkletNode | null = null;
  private workletLoaded: Promise<void> | null = null;
  private chunks: Float32Array[][] = [];
  private recordStartCtx = 0;
  onLevel: (peak: [number, number]) => void = () => {};

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
  }

  get position(): number {
    return this.playing ? this.from + (this.ctx.currentTime - this.t0) : this.from;
  }

  setPosition(t: number) { this.from = Math.max(0, t); }

  // ---------------------------------------------------------------- buffers
  async buffer(audioId: string): Promise<AudioBuffer | null> {
    const hit = this.buffers.get(audioId);
    if (hit) return hit;
    const a = await getClipAudio(audioId);
    if (!a) return null;
    return this.addAudio(audioId, a);
  }

  addAudio(audioId: string, a: ClipAudio): AudioBuffer {
    const b = makeBuffer(this.ctx, a.channels, a.sampleRate);
    this.buffers.set(audioId, b);
    this.peaks.set(audioId, computePeaks(a.channels, Math.max(64, Math.min(20000, Math.round(b.duration * 100)))));
    return b;
  }

  peaksFor(audioId: string): number[] | null { return this.peaks.get(audioId) ?? null; }
  durationOf(audioId: string): number { return this.buffers.get(audioId)?.duration ?? 0; }

  async preload(s: StudioSession) {
    await Promise.all([...new Set(s.clips.map((c) => c.audioId))].map((id) => this.buffer(id)));
  }

  // ---------------------------------------------------------------- mixer
  private lane(l: Lane): LaneNodes {
    let n = this.laneNodes.get(l.id);
    if (!n) {
      n = { gain: this.ctx.createGain(), pan: this.ctx.createStereoPanner() };
      n.gain.connect(n.pan);
      n.pan.connect(this.master);
      this.laneNodes.set(l.id, n);
    }
    return n;
  }

  applyMix(lanes: Lane[]) {
    const audible = audibleLanes(lanes);
    for (const l of lanes) {
      const n = this.lane(l);
      n.gain.gain.setTargetAtTime(audible.has(l.id) ? l.gain : 0, this.ctx.currentTime, 0.01);
      n.pan.pan.setTargetAtTime(l.pan, this.ctx.currentTime, 0.01);
    }
  }

  // ---------------------------------------------------------------- transport
  async play(s: StudioSession, from: number, opts: { countIn?: number; metronome?: boolean; exclude?: Set<string> } = {}) {
    this.stop();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    await this.preload(s);
    const countIn = opts.countIn ?? 0;
    this.from = from;
    this.t0 = this.ctx.currentTime + 0.08 + countIn;
    this.applyMix(s.lanes);
    for (const c of s.clips) {
      if (opts.exclude?.has(c.laneId)) continue;
      const lane = s.lanes.find((l) => l.id === c.laneId);
      const buf = this.buffers.get(c.audioId);
      if (!lane || !buf) continue;
      scheduleClip(this.ctx, buf, c, this.lane(lane).gain, this.t0, from, this.sources);
    }
    this.playing = true;
    if (opts.metronome || countIn > 0) this.startMetronome(s, from, countIn, !!opts.metronome);
  }

  stop() {
    for (const src of this.sources) { try { src.stop(); } catch { /* already stopped */ } src.disconnect(); }
    this.sources = [];
    if (this.playing) this.from = this.position;
    this.playing = false;
    if (this.metroTimer) clearInterval(this.metroTimer);
    this.metroTimer = null;
  }

  private startMetronome(s: StudioSession, from: number, countIn: number, keepGoing: boolean) {
    const beat = 60 / s.bpm;
    const perBar = s.timeSig[0];
    // First beat on the grid at or after (from - countIn).
    const startTimeline = from - countIn;
    this.beatIndex = Math.ceil(startTimeline / beat - 1e-6);
    this.nextBeat = this.t0 + (this.beatIndex * beat - from);
    const tick = () => {
      while (this.nextBeat < this.ctx.currentTime + 0.12) {
        const timelineT = from + (this.nextBeat - this.t0);
        if (timelineT >= from && !keepGoing) { if (this.metroTimer) clearInterval(this.metroTimer); this.metroTimer = null; return; }
        if (this.nextBeat >= this.ctx.currentTime - 0.01) click(this.ctx, this.nextBeat, ((this.beatIndex % perBar) + perBar) % perBar === 0);
        this.beatIndex++;
        this.nextBeat += beat;
      }
    };
    tick();
    this.metroTimer = setInterval(tick, 25);
  }

  // ---------------------------------------------------------------- input
  async openInput(opts: { deviceId: string | null; echoCancellation: boolean; noiseSuppression: boolean; autoGainControl: boolean }) {
    if (this.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This device does not allow audio input here.');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: opts.deviceId ? { exact: opts.deviceId } : undefined,
        echoCancellation: opts.echoCancellation, noiseSuppression: opts.noiseSuppression, autoGainControl: opts.autoGainControl,
        channelCount: { ideal: 2 }, sampleRate: this.ctx.sampleRate,
      },
    });
    this.workletLoaded ??= this.ctx.audioWorklet.addModule(captureUrl);
    await this.workletLoaded;
    this.inputNode = this.ctx.createMediaStreamSource(this.stream);
    const chs = Math.min(2, this.inputNode.channelCount || 1);
    this.capture = new AudioWorkletNode(this.ctx, 'scape-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: chs, channelCountMode: 'explicit', outputChannelCount: [1] });
    const silent = this.ctx.createGain();
    silent.gain.value = 0;
    this.inputNode.connect(this.capture);
    this.capture.connect(silent);
    silent.connect(this.ctx.destination);
    this.capture.port.onmessage = (e) => {
      const m = e.data as { type: string; channels?: Float32Array[]; peak?: [number, number]; time?: number };
      if (m.type === 'started' && typeof m.time === 'number') this.recordStartCtx = m.time;
      if (m.type === 'level' && m.peak) this.onLevel(m.peak);
      if (m.type === 'data' && m.channels && this.recording) this.chunks.push(m.channels);
      if (m.type === 'stopped') this.stoppedResolve?.();
    };
  }

  closeInput() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.inputNode?.disconnect();
    this.capture?.disconnect();
    this.stream = null;
    this.inputNode = null;
    this.capture = null;
  }

  get hasInput() { return !!this.capture; }

  /** Begin playback (with count-in) and capture simultaneously. */
  async record(s: StudioSession, from: number, opts: { countInBars: number; metronome: boolean; armedLane: string }) {
    if (!this.capture) throw new Error('Microphone is not open.');
    const countIn = opts.countInBars > 0 ? opts.countInBars * s.timeSig[0] * (60 / s.bpm) : 0;
    this.chunks = [];
    this.recording = true;
    await this.play(s, from, { countIn, metronome: opts.metronome });
    this.recordStartCtx = this.ctx.currentTime;
    this.capture.port.postMessage('start');
  }

  private stoppedResolve: (() => void) | null = null;

  /** Stop recording; returns the captured audio placed on the timeline. */
  async stopRecording(extraLatencyMs: number): Promise<RecordingResult | null> {
    if (!this.recording || !this.capture) return null;
    const stopped = new Promise<void>((r) => { this.stoppedResolve = r; });
    this.capture.port.postMessage('stop');
    await Promise.race([stopped, new Promise((r) => setTimeout(r, 500))]);
    this.recording = false;
    const startCtx = this.recordStartCtx;
    const t0 = this.t0;
    const from = this.from;
    this.stop();
    const frames = this.chunks.reduce((n, c) => n + c[0].length, 0);
    if (!frames) return null;
    const nch = this.chunks[0].length;
    const channels = Array.from({ length: nch }, () => new Float32Array(frames));
    let o = 0;
    for (const blk of this.chunks) { for (let c = 0; c < nch; c++) channels[c].set(blk[c], o); o += blk[0].length; }
    this.chunks = [];
    const comp = (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0) + extraLatencyMs / 1000;
    const timelineStart = from + (startCtx - t0) - comp;
    return { audio: { sampleRate: this.ctx.sampleRate, channels }, timelineStart, from };
  }

  async dispose() {
    this.stop();
    this.closeInput();
    await this.ctx.close();
  }

  /** Render the session to stereo PCM offline. */
  async mixdown(s: StudioSession): Promise<{ channels: Float32Array[]; sampleRate: number }> {
    await this.preload(s);
    const sr = this.ctx.sampleRate;
    const end = s.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    if (end <= 0) throw new Error('Nothing to mix down yet.');
    const off = new OfflineAudioContext(2, Math.ceil(end * sr) + 1, sr);
    const audible = audibleLanes(s.lanes);
    const nodes = new Map<string, GainNode>();
    for (const l of s.lanes) {
      const g = off.createGain();
      g.gain.value = audible.has(l.id) ? l.gain : 0;
      const p = off.createStereoPanner();
      p.pan.value = l.pan;
      g.connect(p);
      p.connect(off.destination);
      nodes.set(l.id, g);
    }
    const srcs: AudioScheduledSourceNode[] = [];
    for (const c of s.clips) {
      const buf = this.buffers.get(c.audioId);
      const g = nodes.get(c.laneId);
      if (buf && g && audible.has(c.laneId)) scheduleClip(off, buf, c, g, 0, 0, srcs);
    }
    const out = await off.startRendering();
    return { channels: [new Float32Array(out.getChannelData(0)), new Float32Array(out.getChannelData(1))], sampleRate: sr };
  }
}

/** Schedule one clip with gain + fades so that timeline time `from` plays at ctx time `t0`. */
function scheduleClip(ctx: BaseAudioContext, buf: AudioBuffer, c: Clip, dest: AudioNode, t0: number, from: number, out: AudioScheduledSourceNode[]) {
  const clipEnd = c.start + c.duration;
  if (clipEnd <= from) return;
  const skip = Math.max(0, from - c.start); // seconds into the clip already passed
  const when = t0 + Math.max(0, c.start - from);
  const offset = c.offset + skip;
  const dur = c.duration - skip;
  if (dur <= 0 || offset >= buf.duration) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  const startAt = when;
  const clipStartCtx = when - skip; // ctx time of clip start
  const fi = Math.min(c.fadeIn, c.duration / 2);
  const fo = Math.min(c.fadeOut, c.duration / 2);
  // Gain envelope (evaluated at the current point if we start mid-fade).
  const envAt = (t: number) => {
    let v = c.gain;
    if (fi > 0 && t < fi) v *= t / fi;
    if (fo > 0 && t > c.duration - fo) v *= Math.max(0, (c.duration - t) / fo);
    return v;
  };
  g.gain.setValueAtTime(envAt(skip), startAt);
  if (fi > 0 && skip < fi) g.gain.linearRampToValueAtTime(c.gain, clipStartCtx + fi);
  if (fo > 0) {
    const foStart = c.duration - fo;
    if (skip < foStart) g.gain.setValueAtTime(c.gain, clipStartCtx + foStart);
    g.gain.linearRampToValueAtTime(0, clipStartCtx + c.duration);
  }
  src.connect(g);
  g.connect(dest);
  src.start(startAt, offset, dur);
  out.push(src);
}

function click(ctx: AudioContext, at: number, accent: boolean) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = accent ? 1760 : 1180;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(at);
  o.stop(at + 0.06);
}
