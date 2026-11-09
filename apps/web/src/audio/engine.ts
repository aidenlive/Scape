import { useSyncExternalStore } from 'react';
import { ratioToSemitones, semitonesToRatio, uuid } from '@aidenlive/scape-core';
import workletUrl from './pitch-processor.js?url';

/**
 * Scape playback engine.
 *
 * Plain <audio> playback by default (best battery life, background playback
 * on mobile). When a feature needs DSP — pitch shift, varispeed, stems, the
 * visualizer — playback moves onto a Web Audio graph:
 *
 *   <audio>×N → source → stem gain ─┐
 *                                  sum → pitch worklet → master → analyser → out
 *                                                            └→ capture (exports)
 *
 * Tempo uses the element's native time-stretch (preservesPitch). Pitch is the
 * worklet. Varispeed ("speed") changes both, like a tape machine.
 */
export interface QueueItem {
  trackId: string;
  versionId: string;
  title: string;
  artist: string;
  versionLabel: string;
  duration: number;
  trimStart: number;
  trimEnd: number | null;
  artworkUrl?: string | null;
  peaks?: number[];
  /** Optional context id (project / collection) for "playing from". */
  context?: { type: string; id: string; title: string } | null;
}

export interface StemSource { id: string; name: string; blobId: string }

export interface PlayerState {
  queue: QueueItem[];
  index: number;
  current: QueueItem | null;
  playing: boolean;
  buffering: boolean;
  error: string | null;
  duration: number;
  volume: number;
  muted: boolean;
  pitch: number; // semitones (can be fractional for cents)
  tempo: number; // 0.5 .. 2 time-stretch ratio
  speed: number; // 0.5 .. 2 varispeed ratio
  loop: { a: number; b: number; enabled: boolean } | null;
  repeat: 'off' | 'one' | 'all';
  shuffle: boolean;
  stems: { sources: StemSource[]; mix: Record<string, { gain: number; mute: boolean; solo: boolean }> } | null;
  graph: boolean;
  source: 'stream' | 'offline' | 'local' | null;
}

export type SourceResolver = (item: QueueItem, blobId?: string) => Promise<{ url: string; kind: 'stream' | 'offline' | 'local' }>;
export type PlayReporter = (r: { playId: string; versionId: string; seconds: number; completed: boolean }) => void;

interface Deck { el: HTMLAudioElement; node: MediaElementAudioSourceNode | null; gain: GainNode | null; stemId: string | null }

const listeners = new Set<() => void>();
const posListeners = new Set<() => void>();

class Engine {
  state: PlayerState = {
    queue: [], index: -1, current: null, playing: false, buffering: false, error: null, duration: 0, volume: 1, muted: false,
    pitch: 0, tempo: 1, speed: 1, loop: null, repeat: 'off', shuffle: false, stems: null, graph: false, source: null,
  };
  position = 0;
  resolver: SourceResolver = async () => { throw new Error('no resolver'); };
  reporter: PlayReporter = () => {};
  options = { gapless: true, crossfade: 0, resumePosition: true, autoplayNext: true, preservePitch: true, normalize: false };

  private decks: Deck[] = [];
  private ctx: AudioContext | null = null;
  private sum: GainNode | null = null;
  private pitchNode: AudioWorkletNode | null = null;
  private master: GainNode | null = null;
  analyser: AnalyserNode | null = null;
  private capture: MediaStreamAudioDestinationNode | null = null;
  private workletReady: Promise<void> | null = null;
  private graphRequests = new Set<string>();
  private raf = 0;
  private loadSeq = 0;
  private play: { id: string; versionId: string; listened: number; lastPos: number; lastReport: number; early: boolean } | null = null;
  private shuffleOrder: number[] = [];
  private preload: { index: number; url: string } | null = null;

  // ------------------------------------------------------------ subscribe
  private emit() { this.state = { ...this.state }; for (const l of listeners) l(); }
  private emitPos() { for (const l of posListeners) l(); }

  // ------------------------------------------------------------ graph
  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'playback' });
      this.sum = this.ctx.createGain();
      this.master = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 4096;
      this.analyser.smoothingTimeConstant = 0.78;
      this.capture = this.ctx.createMediaStreamDestination();
      this.sum.connect(this.master);
      this.master.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.master.connect(this.capture);
      this.workletReady = this.ctx.audioWorklet.addModule(workletUrl).then(() => {
        this.pitchNode = new AudioWorkletNode(this.ctx!, 'scape-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
        this.sum!.disconnect();
        this.sum!.connect(this.pitchNode);
        this.pitchNode.connect(this.master!);
        this.applyRates();
      }).catch((e) => console.warn('[engine] pitch worklet unavailable', e));
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  get audioContext() { return this.ensureContext(); }
  get captureStream(): MediaStream { this.requestGraph('capture'); return this.capture!.stream; }

  /** Features (visualizer, export) ask for the graph; release when done. */
  requestGraph(reason: string) {
    this.graphRequests.add(reason);
    void this.updateGraphMode();
  }
  releaseGraph(reason: string) {
    this.graphRequests.delete(reason);
    void this.updateGraphMode();
  }

  private needsGraph(): boolean {
    const s = this.state;
    return this.graphRequests.size > 0 || Math.abs(s.pitch) > 1e-3 || Math.abs(s.speed - 1) > 1e-3 || !!s.stems || this.options.normalize;
  }

  private async updateGraphMode() {
    const want = this.needsGraph();
    if (want === this.state.graph) { this.applyRates(); return; }
    this.state.graph = want;
    this.emit();
    // Elements bound to a MediaElementSource cannot be unbound: rebuild decks.
    if (this.state.current) await this.load(this.state.index, { keepPosition: true, autoplay: this.state.playing });
  }

  private makeDeck(url: string, stemId: string | null): Deck {
    const el = new Audio();
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    (el as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = this.options.preservePitch;
    el.src = url;
    const deck: Deck = { el, node: null, gain: null, stemId };
    if (this.state.graph) {
      const ctx = this.ensureContext();
      deck.node = ctx.createMediaElementSource(el);
      deck.gain = ctx.createGain();
      deck.node.connect(deck.gain);
      deck.gain.connect(this.sum!);
    }
    return deck;
  }

  private destroyDecks() {
    for (const d of this.decks) {
      d.el.pause();
      d.el.removeAttribute('src');
      d.el.load();
      d.node?.disconnect();
      d.gain?.disconnect();
    }
    this.decks = [];
  }

  private get lead(): HTMLAudioElement | null { return this.decks[0]?.el ?? null; }

  private applyRates() {
    const s = this.state;
    const rate = Math.max(0.25, Math.min(4, s.tempo * s.speed));
    const pitchFromSpeed = ratioToSemitones(s.speed);
    for (const d of this.decks) {
      d.el.playbackRate = rate;
      (d.el as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = s.graph ? true : this.options.preservePitch;
      d.el.volume = s.graph ? 1 : s.muted ? 0 : s.volume;
    }
    if (this.pitchNode && this.ctx) {
      const total = s.graph ? s.pitch + pitchFromSpeed : 0;
      this.pitchNode.parameters.get('ratio')!.setValueAtTime(semitonesToRatio(total), this.ctx.currentTime);
    }
    if (this.master && this.ctx) {
      const norm = this.options.normalize ? normalizeGain(s.current?.peaks) : 1;
      this.master.gain.setTargetAtTime(s.muted ? 0 : s.volume * norm, this.ctx.currentTime, 0.015);
    }
    this.applyStemMix();
    this.updateMediaSession();
  }

  private applyStemMix() {
    const stems = this.state.stems;
    if (!stems || !this.ctx) return;
    const anySolo = Object.values(stems.mix).some((m) => m.solo);
    for (const d of this.decks) {
      if (!d.gain || !d.stemId) continue;
      const m = stems.mix[d.stemId] ?? { gain: 1, mute: false, solo: false };
      const audible = anySolo ? m.solo : !m.mute;
      d.gain.gain.setTargetAtTime(audible ? m.gain : 0, this.ctx.currentTime, 0.01);
    }
  }

  // ------------------------------------------------------------ loading
  private async load(index: number, opts: { keepPosition?: boolean; autoplay?: boolean; at?: number } = {}) {
    const item = this.state.queue[index];
    if (!item) return;
    const seq = ++this.loadSeq;
    const resumeAt = opts.at ?? (opts.keepPosition ? this.position : this.options.resumePosition ? savedPosition(item.versionId) : null);
    this.flushPlay(false);
    this.destroyDecks();
    this.state.index = index;
    this.state.current = item;
    this.state.duration = item.duration;
    this.state.error = null;
    this.state.buffering = true;
    if (!opts.keepPosition) {
      this.state.loop = null;
      if (this.state.stems) { this.state.stems = null; this.state.graph = this.needsGraph(); }
    }
    this.emit();
    try {
      let decks: Deck[];
      if (this.state.stems) {
        const urls = await Promise.all(this.state.stems.sources.map((s) => this.resolver(item, s.blobId)));
        if (seq !== this.loadSeq) return;
        decks = this.state.stems.sources.map((s, i) => this.makeDeck(urls[i].url, s.id));
        this.state.source = urls[0]?.kind ?? null;
      } else {
        const src = this.preload?.index === index ? { url: this.preload.url, kind: 'stream' as const } : await this.resolver(item);
        if (seq !== this.loadSeq) return;
        decks = [this.makeDeck(src.url, null)];
        this.state.source = src.kind;
      }
      this.preload = null;
      this.decks = decks;
      this.bindLead();
      this.applyRates();
      const start = Math.max(item.trimStart, resumeAt && resumeAt < (item.trimEnd ?? item.duration) - 2 ? resumeAt : item.trimStart);
      for (const d of decks) d.el.currentTime = start;
      this.position = start;
      if (opts.autoplay !== false) await this.resume();
      this.emit();
      this.emitPos();
    } catch (e) {
      if (seq !== this.loadSeq) return;
      this.state.error = (e as Error).message || 'Could not load audio.';
      this.state.buffering = false;
      this.state.playing = false;
      this.emit();
    }
  }

  private bindLead() {
    const el = this.lead;
    if (!el) return;
    el.onwaiting = () => { this.state.buffering = true; this.emit(); };
    el.onplaying = () => { this.state.buffering = false; this.state.playing = true; this.emit(); };
    el.oncanplay = () => { if (this.state.buffering) { this.state.buffering = false; this.emit(); } };
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0 && Math.abs(el.duration - this.state.duration) > 0.25) {
        this.state.duration = el.duration;
        this.emit();
      }
    };
    el.onpause = () => { if (!el.ended && this.state.playing && !this.switching) { this.state.playing = false; this.flushPlay(false); this.emit(); } };
    el.onended = () => this.onEnded();
    el.onerror = () => {
      const msg = el.error?.code === 4 ? 'This format cannot be played on this device.' : 'Playback failed. Check your connection.';
      this.state.error = msg;
      this.state.playing = false;
      this.state.buffering = false;
      this.emit();
    };
  }

  private switching = false;

  // ------------------------------------------------------------ transport
  async setQueue(items: QueueItem[], startIndex = 0, opts: { autoplay?: boolean; at?: number } = {}) {
    this.state.queue = items;
    this.shuffleOrder = shuffleIndices(items.length, startIndex);
    await this.load(startIndex, { autoplay: opts.autoplay, at: opts.at });
  }

  /** Play a single item now, keeping the rest of the queue. */
  async playItem(item: QueueItem, context: QueueItem[] = [item]) {
    const idx = Math.max(0, context.findIndex((q) => q.versionId === item.versionId));
    await this.setQueue(context, idx);
  }

  enqueue(items: QueueItem[], next = false) {
    const q = [...this.state.queue];
    if (next && this.state.index >= 0) q.splice(this.state.index + 1, 0, ...items);
    else q.push(...items);
    this.state.queue = q;
    this.shuffleOrder = shuffleIndices(q.length, this.state.index);
    this.emit();
  }

  removeFromQueue(i: number) {
    if (i === this.state.index) return;
    const q = [...this.state.queue];
    q.splice(i, 1);
    this.state.queue = q;
    if (i < this.state.index) this.state.index--;
    this.emit();
  }

  moveInQueue(from: number, to: number) {
    const q = [...this.state.queue];
    const [it] = q.splice(from, 1);
    q.splice(to, 0, it);
    const cur = this.state.current;
    this.state.queue = q;
    this.state.index = cur ? q.findIndex((x) => x === cur) : -1;
    this.emit();
  }

  async resume() {
    if (!this.decks.length) {
      if (this.state.current) await this.load(this.state.index, { keepPosition: true });
      return;
    }
    if (this.state.graph) this.ensureContext();
    try {
      await Promise.all(this.decks.map((d) => d.el.play()));
      this.state.playing = true;
      this.startPlay();
      this.tick();
    } catch (e) {
      if ((e as Error).name === 'NotAllowedError') this.state.error = 'Tap play to start audio.';
      else if ((e as Error).name !== 'AbortError') this.state.error = (e as Error).message;
      this.state.playing = false;
    }
    this.emit();
  }

  pause() {
    for (const d of this.decks) d.el.pause();
    this.state.playing = false;
    this.flushPlay(false);
    if (this.state.current) savePosition(this.state.current.versionId, this.position);
    this.emit();
  }

  toggle() { if (this.state.playing) this.pause(); else void this.resume(); }

  seek(t: number) {
    const c = this.state.current;
    if (!c) return;
    const end = c.trimEnd ?? this.state.duration;
    const clamped = Math.max(c.trimStart, Math.min(end - 0.01, t));
    for (const d of this.decks) d.el.currentTime = clamped;
    this.position = clamped;
    if (this.play) this.play.lastPos = clamped;
    this.emitPos();
    this.updatePositionState();
  }

  skip(delta: number) { this.seek(this.position + delta); }

  async next(auto = false) {
    const s = this.state;
    if (!s.queue.length) return;
    if (auto && s.repeat === 'one') { this.seek(s.current?.trimStart ?? 0); await this.resume(); return; }
    const ni = this.nextIndex();
    if (ni === -1) {
      if (auto) { this.pause(); this.seek(s.current?.trimStart ?? 0); }
      return;
    }
    await this.load(ni, { autoplay: auto ? this.options.autoplayNext : true, at: s.queue[ni].trimStart });
  }

  async previous() {
    if (this.position - (this.state.current?.trimStart ?? 0) > 3) { this.seek(this.state.current?.trimStart ?? 0); return; }
    const s = this.state;
    let pi: number;
    if (s.shuffle) {
      const k = this.shuffleOrder.indexOf(s.index);
      pi = k > 0 ? this.shuffleOrder[k - 1] : -1;
    } else pi = s.index - 1;
    if (pi < 0) { this.seek(s.current?.trimStart ?? 0); return; }
    await this.load(pi, { autoplay: true, at: s.queue[pi].trimStart });
  }

  private nextIndex(): number {
    const s = this.state;
    if (s.shuffle) {
      const k = this.shuffleOrder.indexOf(s.index);
      if (k >= 0 && k < this.shuffleOrder.length - 1) return this.shuffleOrder[k + 1];
      return s.repeat === 'all' ? this.shuffleOrder[0] : -1;
    }
    if (s.index < s.queue.length - 1) return s.index + 1;
    return s.repeat === 'all' ? 0 : -1;
  }

  private onEnded() {
    this.flushPlay(true);
    if (this.state.current) clearPosition(this.state.current.versionId);
    if (this.state.loop?.enabled) { this.seek(this.state.loop.a); void this.resume(); return; }
    void this.next(true);
  }

  // ------------------------------------------------------------ controls
  setVolume(v: number) { this.state.volume = Math.max(0, Math.min(1, v)); this.state.muted = false; this.applyRates(); this.emit(); savePrefs(this.state); }
  toggleMute() { this.state.muted = !this.state.muted; this.applyRates(); this.emit(); }
  setPitch(semitones: number) { this.state.pitch = Math.max(-12, Math.min(12, Math.round(semitones * 100) / 100)); this.emit(); void this.updateGraphMode(); }
  setTempo(r: number) { this.state.tempo = Math.max(0.5, Math.min(2, Math.round(r * 100) / 100)); this.applyRates(); this.emit(); }
  setSpeed(r: number) { this.state.speed = Math.max(0.5, Math.min(2, Math.round(r * 100) / 100)); this.emit(); void this.updateGraphMode(); }
  resetPlayback() { this.state.pitch = 0; this.state.tempo = 1; this.state.speed = 1; this.emit(); void this.updateGraphMode(); }
  setRepeat(r: PlayerState['repeat']) { this.state.repeat = r; this.emit(); }
  setShuffle(on: boolean) { this.state.shuffle = on; this.shuffleOrder = shuffleIndices(this.state.queue.length, this.state.index); this.emit(); }

  setLoop(loop: PlayerState['loop']) {
    if (loop) {
      const a = Math.min(loop.a, loop.b);
      const b = Math.max(loop.a, loop.b);
      this.state.loop = b - a < 0.05 ? null : { a, b, enabled: loop.enabled };
    } else this.state.loop = null;
    this.emit();
  }
  setLoopIn() { const b = this.state.loop?.b ?? (this.state.current?.trimEnd ?? this.state.duration); this.setLoop({ a: this.position, b: b > this.position ? b : this.state.duration, enabled: true }); }
  setLoopOut() { const a = this.state.loop?.a ?? (this.state.current?.trimStart ?? 0); this.setLoop({ a: a < this.position ? a : 0, b: this.position, enabled: true }); }
  toggleLoop() {
    if (this.state.loop) this.setLoop({ ...this.state.loop, enabled: !this.state.loop.enabled });
    else {
      // Default loop: the next 8 seconds from here.
      this.setLoop({ a: this.position, b: Math.min(this.state.duration, this.position + 8), enabled: true });
    }
  }

  /** Switch to stem playback (or back to the full mix with null). */
  async setStems(sources: StemSource[] | null) {
    if (!sources?.length) {
      if (!this.state.stems) return;
      this.state.stems = null;
    } else {
      const mix: Record<string, { gain: number; mute: boolean; solo: boolean }> = {};
      for (const s of sources) mix[s.id] = this.state.stems?.mix[s.id] ?? { gain: 1, mute: false, solo: false };
      this.state.stems = { sources, mix };
    }
    this.state.graph = this.needsGraph();
    this.emit();
    if (this.state.current) await this.load(this.state.index, { keepPosition: true, autoplay: this.state.playing });
  }

  setStemMix(id: string, patch: Partial<{ gain: number; mute: boolean; solo: boolean }>) {
    if (!this.state.stems) return;
    const cur = this.state.stems.mix[id] ?? { gain: 1, mute: false, solo: false };
    this.state.stems = { ...this.state.stems, mix: { ...this.state.stems.mix, [id]: { ...cur, ...patch } } };
    this.applyStemMix();
    this.emit();
  }

  /** Update queue metadata (e.g. renamed track, new peaks) without reloading. */
  refreshItem(versionId: string, patch: Partial<QueueItem>) {
    let changed = false;
    this.state.queue = this.state.queue.map((q) => { if (q.versionId === versionId) { changed = true; return { ...q, ...patch }; } return q; });
    if (this.state.current?.versionId === versionId) this.state.current = { ...this.state.current, ...patch };
    if (changed) { this.emit(); this.updateMediaSession(); }
  }

  stop() {
    this.flushPlay(false);
    this.destroyDecks();
    this.state = { ...this.state, queue: [], index: -1, current: null, playing: false, buffering: false, loop: null, stems: null };
    this.emit();
    this.emitPos();
  }

  setOptions(o: Partial<Engine['options']>) {
    const prev = this.options.normalize;
    this.options = { ...this.options, ...o };
    if (prev !== this.options.normalize) void this.updateGraphMode();
    else this.applyRates();
  }

  // ------------------------------------------------------------ clock
  private tick = () => {
    cancelAnimationFrame(this.raf);
    const step = () => {
      const el = this.lead;
      if (!el || !this.state.playing) return;
      const t = el.currentTime;
      this.position = t;
      const c = this.state.current!;
      const loop = this.state.loop;
      if (loop?.enabled && t >= loop.b) this.seek(loop.a);
      else if (c.trimEnd && t >= c.trimEnd) { el.pause(); this.onEnded(); return; }
      // Keep stem decks aligned with the lead deck.
      if (this.decks.length > 1) {
        for (let i = 1; i < this.decks.length; i++) {
          const d = this.decks[i].el;
          if (Math.abs(d.currentTime - t) > 0.045) d.currentTime = t;
        }
      }
      this.accumulate(t);
      this.maybePreload(t);
      this.emitPos();
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  };

  private async maybePreload(t: number) {
    if (!this.options.gapless || this.preload || this.state.stems) return;
    const remaining = (this.state.current?.trimEnd ?? this.state.duration) - t;
    if (remaining > 20) return;
    const ni = this.nextIndex();
    if (ni < 0) return;
    this.preload = { index: ni, url: '' };
    try {
      const src = await this.resolver(this.state.queue[ni]);
      this.preload = { index: ni, url: src.url };
      // Warm the HTTP cache / decoder.
      const warm = new Audio();
      warm.preload = 'auto';
      warm.src = src.url;
    } catch {
      this.preload = null;
    }
  }

  // ------------------------------------------------------------ listening analytics
  private startPlay() {
    const c = this.state.current;
    if (!c) return;
    if (!this.play || this.play.versionId !== c.versionId) {
      this.play = { id: uuid(), versionId: c.versionId, listened: 0, lastPos: this.position, lastReport: Date.now(), early: false };
    } else {
      this.play.lastPos = this.position;
    }
  }

  private accumulate(t: number) {
    const p = this.play;
    if (!p) return;
    const d = t - p.lastPos;
    // Count real listening time only (ignore seeks).
    if (d > 0 && d < 1) p.listened += d / Math.max(0.25, this.state.tempo * this.state.speed);
    p.lastPos = t;
    // Report once early (a play counts after ~5s) and then every 15s.
    if ((!p.early && p.listened >= 5.5) || Date.now() - p.lastReport > 15_000) {
      p.early = true;
      p.lastReport = Date.now();
      this.reporter({ playId: p.id, versionId: p.versionId, seconds: p.listened, completed: false });
      if (this.state.current) savePosition(this.state.current.versionId, t);
    }
  }

  /** Deliver pending listening time (page hide, sign out). */
  flush() { this.flushPlay(false); }

  private flushPlay(completed: boolean) {
    const p = this.play;
    if (!p) return;
    if (p.listened > 0.5 || completed) this.reporter({ playId: p.id, versionId: p.versionId, seconds: p.listened, completed });
    if (completed) this.play = null;
  }

  // ------------------------------------------------------------ media session
  private updateMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const c = this.state.current;
    if (!c) { navigator.mediaSession.metadata = null; return; }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: c.title,
      artist: c.artist,
      album: c.context?.title ?? c.versionLabel,
      artwork: c.artworkUrl ? [{ src: c.artworkUrl, sizes: '512x512' }] : [],
    });
    navigator.mediaSession.playbackState = this.state.playing ? 'playing' : 'paused';
    this.updatePositionState();
  }

  private updatePositionState() {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const d = this.state.duration;
    if (!d || !Number.isFinite(d)) return;
    try {
      navigator.mediaSession.setPositionState({ duration: d, position: Math.min(d, Math.max(0, this.position)), playbackRate: this.state.tempo * this.state.speed });
    } catch { /* invalid state while loading */ }
  }

  installMediaSession(skipSeconds: () => number) {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => { try { ms.setActionHandler(a, h); } catch { /* unsupported */ } };
    set('play', () => void this.resume());
    set('pause', () => this.pause());
    set('previoustrack', () => void this.previous());
    set('nexttrack', () => void this.next());
    set('seekbackward', (d) => this.skip(-(d.seekOffset ?? skipSeconds())));
    set('seekforward', (d) => this.skip(d.seekOffset ?? skipSeconds()));
    set('seekto', (d) => { if (d.seekTime !== undefined) this.seek(d.seekTime); });
    set('stop', () => this.pause());
  }
}

function normalizeGain(peaks?: number[]): number {
  if (!peaks?.length) return 1;
  let sum = 0;
  for (let i = 0; i < peaks.length; i += 2) sum += Math.max(Math.abs(peaks[i]), Math.abs(peaks[i + 1]));
  const mean = sum / (peaks.length / 2);
  // Peaks are normalised to 1; dense masters average ~0.6, sparse demos ~0.25.
  return Math.max(0.5, Math.min(2, 0.5 / Math.max(0.05, mean)));
}

function shuffleIndices(n: number, first: number): number[] {
  const rest = [...Array(n).keys()].filter((i) => i !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return first >= 0 && first < n ? [first, ...rest] : rest;
}

// Resume positions per version.
const POS_KEY = 'scape.positions';
function readPositions(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(POS_KEY) ?? '{}'); } catch { return {}; }
}
function savePosition(versionId: string, t: number) {
  const p = readPositions();
  p[versionId] = Math.round(t * 10) / 10;
  const keys = Object.keys(p);
  if (keys.length > 500) delete p[keys[0]];
  try { localStorage.setItem(POS_KEY, JSON.stringify(p)); } catch { /* quota */ }
}
function savedPosition(versionId: string): number | null { return readPositions()[versionId] ?? null; }
function clearPosition(versionId: string) { const p = readPositions(); delete p[versionId]; try { localStorage.setItem(POS_KEY, JSON.stringify(p)); } catch { /* quota */ } }
function savePrefs(s: PlayerState) { try { localStorage.setItem('scape.volume', String(s.volume)); } catch { /* quota */ } }

export const engine = new Engine();
try { const v = Number(localStorage.getItem('scape.volume')); if (v >= 0 && v <= 1 && localStorage.getItem('scape.volume') !== null) engine.state.volume = v; } catch { /* no storage */ }

export function onPlayerChange(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => engine.flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') engine.flush(); });
}

export function usePlayer(): PlayerState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => engine.state);
}

/** Playback position, updated every animation frame while playing. */
export function usePosition(): number {
  return useSyncExternalStore((l) => { posListeners.add(l); return () => posListeners.delete(l); }, () => engine.position);
}

export function onPosition(fn: () => void) {
  posListeners.add(fn);
  return () => { posListeners.delete(fn); };
}
