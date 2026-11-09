import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatTime, fuzzyScore } from '@aidenlive/scape-core';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../components/Icon';
import { Artwork } from '../components/ui';
import { currentVersion, store, trackArtwork } from '../lib/store';
import { playTracks } from '../lib/playback';
import { createProject } from '../lib/mutate';
import { updateSettings } from '../lib/session';
import { engine } from '../audio/engine';

interface Result { id: string; kind: 'track' | 'project' | 'collection' | 'folder' | 'note' | 'command'; title: string; sub: string; score: number; icon?: IconName; art?: { blobId: string | null; seed: string; color?: string }; run: () => void }

/** ⌘K: instant, offline search across the whole library + commands. */
export function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) { setQ(''); setActive(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);

  const results = useMemo<Result[]>(() => {
    if (!open) return [];
    const go = (path: string) => () => { onClose(); navigate(path); };
    const out: Result[] = [];
    const commands: Result[] = [
      { id: 'c-upload', kind: 'command', title: 'Upload audio', sub: 'Files or folders', icon: 'upload', score: 0, run: () => { onClose(); document.getElementById('global-upload')?.click(); } },
      { id: 'c-new', kind: 'command', title: 'New project', sub: 'Create an empty project', icon: 'plus', score: 0, run: async () => { onClose(); const p = await createProject('Untitled project'); navigate(`/project/${p.id}?rename=1`); } },
      { id: 'c-record', kind: 'command', title: 'Record an idea', sub: 'Open a quick capture in Studio', icon: 'mic', score: 0, run: go('/studio?quick=1') },
      { id: 'c-studio', kind: 'command', title: 'Open Studio', sub: 'Multitrack sessions', icon: 'sliders', score: 0, run: go('/studio') },
      { id: 'c-settings', kind: 'command', title: 'Settings', sub: 'Playback, appearance, offline, sharing', icon: 'settings', score: 0, run: go('/settings') },
      { id: 'c-activity', kind: 'command', title: 'Activity & analytics', sub: 'Plays, listeners, notes', icon: 'activity', score: 0, run: go('/activity') },
      { id: 'c-shares', kind: 'command', title: 'Share links', sub: 'Manage links and permissions', icon: 'link', score: 0, run: go('/shares') },
      { id: 'c-trash', kind: 'command', title: 'Trash', sub: 'Restore deleted items', icon: 'trash', score: 0, run: go('/trash') },
      { id: 'c-theme', kind: 'command', title: 'Toggle light / dark', sub: 'Appearance', icon: 'moon', score: 0, run: () => { updateSettings('appearance', { theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' }); onClose(); } },
      { id: 'c-reset', kind: 'command', title: 'Reset pitch, tempo & speed', sub: 'Playback', icon: 'pitch', score: 0, run: () => { engine.resetPlayback(); onClose(); } },
    ];
    if (!q.trim()) {
      const recent = [...store.table('tracks').values()].filter((t) => !t.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
      for (const t of recent) out.push(trackResult(t.id, 0, onClose, navigate));
      return [...out, ...commands];
    }
    for (const t of store.table('tracks').values()) {
      if (t.deletedAt) continue;
      const p = store.get('projects', t.projectId);
      if (!p || p.deletedAt) continue;
      const s = fuzzyScore(q, `${t.title} ${p.title} ${p.artist} ${t.tags.join(' ')} ${t.musicalKey ?? ''} ${t.bpm ?? ''}`);
      if (s > 0) out.push(trackResult(t.id, s + (fuzzyScore(q, t.title) > 0 ? 6 : 0), onClose, navigate));
      if (t.notes && fuzzyScore(q, t.notes) > 0 && q.length > 2) out.push({ id: 'n-' + t.id, kind: 'note', title: excerpt(t.notes, q), sub: `Notes · ${t.title}`, icon: 'note', score: 2, run: go(`/track/${t.id}?tab=notes`) });
    }
    for (const p of store.table('projects').values()) {
      if (p.deletedAt) continue;
      const s = fuzzyScore(q, `${p.title} ${p.artist} ${p.description}`);
      if (s > 0) out.push({ id: p.id, kind: 'project', title: p.title, sub: `Project${p.artist ? ' · ' + p.artist : ''}`, score: s + 4, art: { blobId: p.artworkBlobId, seed: p.id, color: p.color }, run: go(`/project/${p.id}`) });
    }
    for (const c of store.table('collections').values()) {
      if (c.deletedAt) continue;
      const s = fuzzyScore(q, c.title);
      if (s > 0) out.push({ id: c.id, kind: 'collection', title: c.title, sub: c.kind === 'playlist' ? 'Playlist' : 'Collection', score: s + 2, icon: c.kind === 'playlist' ? 'playlist' : 'stack', run: go(`/collection/${c.id}`) });
    }
    for (const f of store.table('folders').values()) {
      if (f.deletedAt) continue;
      const s = fuzzyScore(q, f.name);
      if (s > 0) out.push({ id: f.id, kind: 'folder', title: f.name, sub: 'Folder', score: s + 1, icon: 'folder', run: go(`/folder/${f.id}`) });
    }
    if (q.length > 2) {
      for (const c of store.table('comments').values()) {
        if (c.deletedAt) continue;
        const s = fuzzyScore(q, c.body);
        const t = store.get('tracks', c.trackId);
        if (s > 0 && t && !t.deletedAt) out.push({ id: c.id, kind: 'note', title: excerpt(c.body, q), sub: `${c.authorName} on ${t.title}${c.at !== null ? ' at ' + formatTime(c.at) : ''}`, score: s * 0.5, icon: 'note', run: go(`/track/${t.id}?note=${c.id}`) });
      }
    }
    for (const c of commands) { const s = fuzzyScore(q, c.title + ' ' + c.sub); if (s > 0) out.push({ ...c, score: s }); }
    return out.sort((a, b) => b.score - a.score).slice(0, 40);
  }, [q, open, onClose, navigate]);

  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => { list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  if (!open) return null;
  return createPortal(
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog palette" role="dialog" aria-modal="true" aria-label="Search">
        <div className="palette-input">
          <Icon name="search" />
          <input
            ref={input} className="input-bare" placeholder="Search tracks, projects, notes, commands…" value={q} onChange={(e) => setQ(e.target.value)}
            role="combobox" aria-expanded="true" aria-controls="palette-results" aria-activedescendant={results[active] ? `pr-${results[active].id}` : undefined} aria-autocomplete="list"
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.preventDefault(); onClose(); }
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              if (e.key === 'Enter') { e.preventDefault(); results[active]?.run(); }
            }}
          />
          <span className="kbd">esc</span>
        </div>
        <div className="palette-results" id="palette-results" role="listbox" ref={list} aria-label="Results">
          {!q && <div className="menu-label eyebrow">Recent</div>}
          {results.map((r, i) => (
            <button key={r.kind + r.id} id={`pr-${r.id}`} role="option" aria-selected={i === active} data-active={i === active} className="palette-item" onMouseMove={() => setActive(i)} onClick={() => r.run()}>
              {r.art ? <Artwork blobId={r.art.blobId} seed={r.art.seed} color={r.art.color} size={36} /> : <span style={{ width: 36, display: 'grid', placeItems: 'center', color: 'var(--text-2)' }}><Icon name={r.icon ?? 'wave'} /></span>}
              <span className="col grow" style={{ gap: 0, minWidth: 0 }}>
                <span className="ellipsis" style={{ fontWeight: 550 }}>{r.title}</span>
                <span className="ellipsis faint" style={{ fontSize: 'var(--fs-1)' }}>{r.sub}</span>
              </span>
              {r.kind === 'track' && <span className="kbd">↵ play</span>}
            </button>
          ))}
          {q && !results.length && <div className="empty" style={{ padding: 32 }}><p>No matches for “{q}”.</p></div>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function trackResult(id: string, score: number, onClose: () => void, navigate: (p: string) => void): Result {
  const t = store.get('tracks', id)!;
  const p = store.get('projects', t.projectId);
  const v = currentVersion(id);
  return {
    id, kind: 'track', title: t.title, sub: `${p?.title ?? ''}${v ? ' · ' + v.label + ' · ' + formatTime(v.audio.duration) : ''}`, score,
    art: { blobId: trackArtwork(id), seed: p?.id ?? id, color: p?.color },
    run: () => { onClose(); void playTracks([id], id); navigate(`/track/${id}`); },
  };
}

function excerpt(text: string, q: string): string {
  const i = text.toLowerCase().indexOf(q.toLowerCase().split(' ')[0]);
  const start = Math.max(0, i - 30);
  return (start > 0 ? '…' : '') + text.slice(start, start + 90).replace(/\s+/g, ' ');
}
