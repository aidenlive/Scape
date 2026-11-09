import { uuid } from '@aidenlive/scape-core';
import { localDB } from '../lib/db';

/** Studio data model, persisted in IndexedDB ('studio' + 'studioClips'). */
export interface Lane {
  id: string;
  name: string;
  gain: number; // linear 0..2
  pan: number; // -1..1
  mute: boolean;
  solo: boolean;
  armed: boolean;
  color: string;
}

export interface Clip {
  id: string;
  laneId: string;
  audioId: string;
  name: string;
  start: number; // timeline seconds
  offset: number; // seconds into the audio
  duration: number; // seconds played from offset
  gain: number; // linear
  fadeIn: number;
  fadeOut: number;
  source: 'recording' | 'import';
}

export interface StudioSession {
  id: string;
  title: string;
  bpm: number;
  timeSig: [number, number];
  lanes: Lane[];
  clips: Clip[];
  createdAt: number;
  updatedAt: number;
  trackId?: string | null;
  metronome: boolean;
  snap: boolean;
}

export interface ClipAudio { sampleRate: number; channels: Float32Array[] }

/** Lane colours are design tokens (`--color-product-lane-N`), stored by name. */
const COLORS = ['lane-1', 'lane-2', 'lane-3', 'lane-4', 'lane-5', 'lane-6', 'lane-7', 'lane-8'];
export const laneVar = (name: string) => `var(--color-product-${/^lane-\d$/.test(name) ? name : 'lane-1'})`;

export function newLane(index: number, name?: string): Lane {
  return { id: uuid(), name: name ?? `Track ${index + 1}`, gain: 1, pan: 0, mute: false, solo: false, armed: false, color: COLORS[index % COLORS.length] };
}

export function newSession(title: string, opts: Partial<StudioSession> = {}): StudioSession {
  const now = Date.now();
  const lane = newLane(0);
  return { id: uuid(), title, bpm: 100, timeSig: [4, 4], lanes: [lane], clips: [], createdAt: now, updatedAt: now, trackId: null, metronome: false, snap: true, ...opts };
}

export async function listSessions(): Promise<StudioSession[]> {
  const all = (await localDB().getAll('studio')) as StudioSession[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadSession(id: string): Promise<StudioSession | undefined> {
  return (await localDB().get('studio', id)) as StudioSession | undefined;
}

export async function saveSession(s: StudioSession): Promise<void> {
  await localDB().put('studio', { ...s, updatedAt: Date.now() });
}

export async function deleteSession(s: StudioSession): Promise<void> {
  const db = localDB();
  for (const audioId of new Set(s.clips.map((c) => c.audioId))) await db.delete('studioClips', audioId);
  await db.delete('studio', s.id);
}

export async function putClipAudio(audio: ClipAudio): Promise<string> {
  const id = uuid();
  await localDB().put('studioClips', audio, id);
  return id;
}

export async function getClipAudio(id: string): Promise<ClipAudio | undefined> {
  return (await localDB().get('studioClips', id)) as ClipAudio | undefined;
}

/** Remove audio no longer referenced by the session (called when leaving the session). */
export async function pruneAudio(s: StudioSession, keep: Set<string> = new Set()) {
  const used = new Set([...s.clips.map((c) => c.audioId), ...keep]);
  const db = localDB();
  const all = (await db.getAll('studio')) as StudioSession[];
  const usedAnywhere = new Set(all.flatMap((x) => x.clips.map((c) => c.audioId)));
  for (const id of (await db.getAllKeys('studioClips')) as string[]) {
    if (!used.has(id) && !usedAnywhere.has(id)) await db.delete('studioClips', id);
  }
}

export function sessionEnd(s: Pick<StudioSession, 'clips'>): number {
  return s.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
}

export function audibleLanes(lanes: Lane[]): Set<string> {
  const solo = lanes.some((l) => l.solo);
  return new Set(lanes.filter((l) => (solo ? l.solo : !l.mute)).map((l) => l.id));
}
