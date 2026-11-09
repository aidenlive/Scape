import type { Collection, Folder, Project, Track, Version, BaseRecord, Comment, CollectionItem } from './models.ts';
import type { SortKey } from './settings.ts';

export function uuid(): string {
  return crypto.randomUUID();
}

function base(now = Date.now()): BaseRecord {
  return { id: uuid(), createdAt: now, updatedAt: now, deletedAt: null, rev: 0 };
}

/** Cover colours are design tokens (`--color-product-cover-N`), stored by name. */
export const COVER_COLORS = ['cover-1', 'cover-2', 'cover-3', 'cover-4', 'cover-5', 'cover-6', 'cover-7', 'cover-8', 'cover-9', 'cover-10', 'cover-11'] as const;
export const DEFAULT_COVER = 'cover-1';
const SEEDED_COVERS = COVER_COLORS.slice(1, 9);

export function pickColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return SEEDED_COVERS[Math.abs(h) % SEEDED_COVERS.length];
}

export function newFolder(ownerId: string, name: string, parentId: string | null = null): Folder {
  return { ...base(), ownerId, parentId, name, position: Date.now() };
}

export function newProject(ownerId: string, title: string, extra: Partial<Project> = {}): Project {
  const b = base();
  return {
    ...b, ownerId, folderId: null, title, artist: '', description: '', artworkBlobId: null,
    color: pickColor(b.id), releaseDate: null, pinned: false, position: b.createdAt, ...extra,
  };
}

export function newTrack(ownerId: string, projectId: string, title: string, extra: Partial<Track> = {}): Track {
  const b = base();
  return {
    ...b, projectId, ownerId, title, position: b.createdAt, bpm: null, musicalKey: null, tags: [],
    notes: '', currentVersionId: null, starred: false, artworkBlobId: null, ...extra,
  };
}

export function newCollection(ownerId: string, title: string, kind: Collection['kind']): Collection {
  const b = base();
  return { ...b, ownerId, kind, title, description: '', artworkBlobId: null, color: pickColor(b.id), position: b.createdAt };
}

export function newCollectionItem(collectionId: string, trackId: string, position: number): CollectionItem {
  return { ...base(), collectionId, trackId, versionId: null, position };
}

export function newComment(trackId: string, authorId: string | null, authorName: string, body: string, at: number | null, versionId: string | null): Comment {
  return { ...base(), trackId, versionId, authorId, authorName, body, at, atEnd: null, resolved: false, shareLinkId: null };
}

/** "v1", "v2" … based on existing labels. */
export function nextVersionLabel(existing: Pick<Version, 'label'>[]): string {
  let max = 0;
  for (const v of existing) {
    const m = /^v(\d+)/i.exec(v.label);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `v${Math.max(max, existing.length) + 1}`;
}

/** Derive a track title from a filename: strips extension, separators and version suffixes. */
export function titleFromFilename(filename: string): string {
  let t = filename.replace(/\.[a-z0-9]+$/i, '');
  t = t.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/\s*[-(\[]?\s*(v|ver|version)\s*\d+[)\]]?\s*$/i, '').trim();
  return t || 'Untitled';
}

/** Group key used to detect that two filenames are versions of the same song. */
export function songKey(filename: string): string {
  return titleFromFilename(filename)
    .toLowerCase()
    .replace(/\b(final|master|mix|demo|rough|bounce|edit|alt|instrumental|inst)\b.*$/, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

type Sortable = Partial<Track & Project & { duration: number; artist: string }> & { title?: string; name?: string };

export function compareBy(key: SortKey, dir: 'asc' | 'desc') {
  const m = dir === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return (a: Sortable, b: Sortable): number => {
    let r = 0;
    switch (key) {
      case 'manual': r = (a.position ?? 0) - (b.position ?? 0); break;
      case 'title': r = collator.compare(a.title ?? a.name ?? '', b.title ?? b.name ?? ''); break;
      case 'artist': r = collator.compare(a.artist ?? '', b.artist ?? ''); break;
      case 'created': r = (a.createdAt ?? 0) - (b.createdAt ?? 0); break;
      case 'updated': r = (a.updatedAt ?? 0) - (b.updatedAt ?? 0); break;
      case 'duration': r = (a.duration ?? 0) - (b.duration ?? 0); break;
      case 'bpm': r = (a.bpm ?? 0) - (b.bpm ?? 0); break;
      case 'key': r = collator.compare(a.musicalKey ?? '', b.musicalKey ?? ''); break;
      case 'releaseDate': r = (a.releaseDate ?? 0) - (b.releaseDate ?? 0); break;
    }
    if (r === 0) r = collator.compare(a.title ?? a.name ?? '', b.title ?? b.name ?? '');
    return key === 'manual' ? r : r * m;
  };
}

/**
 * Lightweight fuzzy match: every query token must appear (as substring or
 * subsequence) in the haystack. Returns a score (higher is better) or -1.
 */
export function fuzzyScore(query: string, haystack: string): number {
  const q = normalize(query);
  const h = normalize(haystack);
  if (!q) return 0;
  let score = 0;
  for (const token of q.split(' ').filter(Boolean)) {
    const idx = h.indexOf(token);
    if (idx >= 0) {
      score += 10 + (idx === 0 || h[idx - 1] === ' ' ? 8 : 0) - Math.min(idx, 20) * 0.1;
      continue;
    }
    // subsequence
    let j = 0;
    let gaps = 0;
    for (let i = 0; i < h.length && j < token.length; i++) {
      if (h[i] === token[j]) j++;
      else if (j > 0) gaps++;
    }
    if (j < token.length) return -1;
    score += Math.max(1, 6 - gaps * 0.25);
  }
  return score;
}

function normalize(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9#♯♭ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function folderPath(folders: Folder[], id: string | null): Folder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: Folder[] = [];
  let cur = id ? byId.get(id) : undefined;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path;
}

/** True if moving folder `id` under `newParent` would create a cycle. */
export function wouldCycle(folders: Folder[], id: string, newParent: string | null): boolean {
  if (!newParent) return false;
  return folderPath(folders, newParent).some((f) => f.id === id);
}

export const MUSICAL_KEYS = [
  'C major', 'C minor', 'C# major', 'C# minor', 'D major', 'D minor', 'Eb major', 'Eb minor',
  'E major', 'E minor', 'F major', 'F minor', 'F# major', 'F# minor', 'G major', 'G minor',
  'Ab major', 'Ab minor', 'A major', 'A minor', 'Bb major', 'Bb minor', 'B major', 'B minor',
];
