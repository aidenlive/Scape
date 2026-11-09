import { useState, type DragEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { can, describeAudio, formatTime, type Project, type Track } from '@aidenlive/scape-core';
import { engine, usePlayer } from '../audio/engine';
import { currentVersion, projectTracks, roleFor, store, trackArtwork, trackVersions, useStore } from '../lib/store';
import { addToCollection, createCollection, duplicateProject, trash, updateProject, updateTrack, write } from '../lib/mutate';
import { isOffline, makeOffline, removeOffline, useOfflineState } from '../lib/offline';
import { downloadVersion, playTracks, queueItemFor } from '../lib/playback';
import { pendingFor } from '../lib/uploads';
import { toast, errorMessage } from '../lib/toast';
import { Artwork, Dialog, Menu, useConfirm, useContextMenu, type MenuItem } from './ui';
import { Icon } from './Icon';
import { Waveform } from './Waveform';

export const DRAG_TRACKS = 'application/x-scape-tracks';

// ---------------------------------------------------------------- cards
export function ProjectCard({ project, selected, onSelect }: { project: Project; selected?: boolean; onSelect?: (id: string, additive: boolean) => void }) {
  const tracks = useStore(() => projectTracks(project.id), [project.id]);
  const player = usePlayer();
  const playing = player.playing && player.current?.context?.id === project.id;
  const [over, setOver] = useState(false);
  const menu = useProjectMenu(project);
  const ctx = useContextMenu(() => menu);
  const owner = store.session().user?.id === project.ownerId;
  return (
    <div
      className={`card${selected ? ' selected' : ''}${over ? ' drop-target' : ''}`} {...ctx.bind}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TRACKS)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); void dropTracksOn(e, project.id); }}
      draggable={owner} onDragStart={(e) => { e.dataTransfer.setData('application/x-scape-project', project.id); e.dataTransfer.effectAllowed = 'move'; }}
    >
      <Link
        to={`/project/${project.id}`} aria-label={`${project.title}, ${tracks.length} tracks`}
        onClick={(e) => { if (onSelect && (e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); onSelect(project.id, true); } }}
      >
        <Artwork blobId={project.artworkBlobId} seed={project.id} color={project.color} />
      </Link>
      {tracks.length > 0 && (
        <button
          className="play-btn accent card-play" aria-label={playing ? `Pause ${project.title}` : `Play ${project.title}`}
          onClick={() => (playing ? engine.pause() : void playTracks(tracks.map((t) => t.id), tracks[0].id, { type: 'project', id: project.id, title: project.title }))}
        >
          <Icon name={playing ? 'pause' : 'play'} size={18} />
        </button>
      )}
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="card-title ellipsis">{project.pinned && <Icon name="flag" size={12} style={{ display: 'inline', marginRight: 4, color: 'var(--accent)' }} />}{project.title}</div>
          <div className="card-sub ellipsis">{project.artist || (owner ? `${tracks.length} track${tracks.length === 1 ? '' : 's'}` : `Shared by ${store.userName(project.ownerId)}`)}</div>
        </div>
        <ProjectMenuButton project={project} />
      </div>
      {ctx.menu}
    </div>
  );
}

async function dropTracksOn(e: DragEvent, projectId: string) {
  const raw = e.dataTransfer.getData(DRAG_TRACKS);
  if (!raw) return;
  e.preventDefault();
  const ids: string[] = JSON.parse(raw);
  let moved = 0;
  for (const id of ids) {
    const t = store.get('tracks', id);
    if (t && t.projectId !== projectId) { await updateTrack(id, { projectId, position: Date.now() + moved }); moved++; }
  }
  if (moved) toast(`Moved ${moved} track${moved > 1 ? 's' : ''} to ${store.get('projects', projectId)?.title}`, { tone: 'success' });
}

function ProjectMenuButton({ project }: { project: Project }) {
  const items = useProjectMenu(project);
  const [rect, setRect] = useState<DOMRect | null>(null);
  return (
    <>
      <button className="icon-btn sm" aria-label={`More for ${project.title}`} onClick={(e) => setRect(e.currentTarget.getBoundingClientRect())}><Icon name="more" size={18} /></button>
      {rect && <Menu items={items} anchor={rect} onClose={() => setRect(null)} align="end" />}
    </>
  );
}

export function useProjectMenu(project: Project): MenuItem[] {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const role = roleFor(project.id);
  const items: MenuItem[] = [
    { label: 'Play', icon: 'play', onSelect: () => { const t = projectTracks(project.id); if (t.length) void playTracks(t.map((x) => x.id), t[0].id, { type: 'project', id: project.id, title: project.title }); } },
    { label: 'Shuffle', icon: 'shuffle', onSelect: () => { const t = projectTracks(project.id); if (t.length) { engine.setShuffle(true); void playTracks(t.map((x) => x.id), t[Math.floor(Math.random() * t.length)].id, { type: 'project', id: project.id, title: project.title }); } } },
    { label: 'Play next', icon: 'list', onSelect: () => engine.enqueue(projectTracks(project.id).map((t) => queueItemFor(t.id)).filter(Boolean) as never[], true) },
    { separator: true },
    { label: 'Share…', icon: 'share', disabled: !can(role, 'share'), onSelect: () => window.dispatchEvent(new CustomEvent('scape:share', { detail: { targetType: 'project', targetId: project.id } })) },
    { label: 'Make available offline', icon: 'arrow-down-circle', onSelect: () => void offlineProject(project.id) },
    { label: project.pinned ? 'Unpin' : 'Pin to top', icon: 'flag', disabled: !can(role, 'edit'), onSelect: () => void updateProject(project.id, { pinned: !project.pinned }) },
    { label: 'Duplicate', icon: 'copy', disabled: role !== 'owner', onSelect: async () => { const c = await duplicateProject(project.id); if (c) navigate(`/project/${c.id}`); } },
    { separator: true },
    {
      label: 'Move to Trash', icon: 'trash', danger: true, disabled: role !== 'owner',
      onSelect: async () => {
        if (store.session().settings.library.confirmDeletes && !(await confirm({ title: `Move “${project.title}” to Trash?`, body: 'Its tracks and share links stop working until you restore it.', confirm: 'Move to Trash', danger: true }))) return;
        await trash('projects', project.id);
      },
    },
  ];
  return items;
}

export async function offlineProject(projectId: string) {
  const tracks = projectTracks(projectId);
  const blobs = tracks.map((t) => currentVersion(t.id)?.blobId).filter((b): b is string => !!b);
  if (!blobs.length) { toast('Nothing to download yet.'); return; }
  toast(`Downloading ${blobs.length} track${blobs.length > 1 ? 's' : ''} for offline listening…`);
  let ok = 0;
  for (const b of blobs) { try { await makeOffline(b); ok++; } catch { /* keep going */ } }
  toast(ok === blobs.length ? 'Available offline' : `${ok} of ${blobs.length} downloaded`, { tone: ok ? 'success' : 'error' });
}

// ---------------------------------------------------------------- track rows
export function TrackList({
  tracks, context, numbered = true, reorderable, onReorder, showProject, selectable = true, extraMenu, emptyState,
}: {
  tracks: Track[]; context: { type: string; id: string; title: string }; numbered?: boolean; reorderable?: boolean; onReorder?: (ids: string[]) => void;
  showProject?: boolean; selectable?: boolean; extraMenu?: (t: Track) => MenuItem[]; emptyState?: ReactNode;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);
  const ids = tracks.map((t) => t.id);

  const select = (id: string, e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }) => {
    if (!selectable) return;
    setSelected((prev) => {
      const next = new Set(e.metaKey || e.ctrlKey ? prev : []);
      if (e.shiftKey && prev.size) {
        const last = ids.indexOf([...prev][prev.size - 1]);
        const cur = ids.indexOf(id);
        for (let i = Math.min(last, cur); i <= Math.max(last, cur); i++) next.add(ids[i]);
      } else if (next.has(id) && (e.metaKey || e.ctrlKey)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (!tracks.length) return <>{emptyState}</>;
  return (
    <div className="tracklist" role="list" aria-label="Tracks" onKeyDown={(e) => { if (e.key === 'Escape') setSelected(new Set()); }}>
      {selected.size > 1 && <BulkBar ids={[...selected]} onDone={() => setSelected(new Set())} />}
      {tracks.map((t, i) => (
        <TrackRow
          key={t.id} track={t} index={i} numbered={numbered} context={context} queueIds={ids} showProject={showProject}
          selected={selected.has(t.id)} onSelect={select} extraMenu={extraMenu}
          dragging={dragId === t.id} dropHint={drop?.id === t.id ? (drop.after ? 'after' : 'before') : null}
          dragProps={{
            draggable: true,
            onDragStart: (e) => {
              const sel = selected.has(t.id) ? [...selected] : [t.id];
              e.dataTransfer.setData(DRAG_TRACKS, JSON.stringify(sel));
              e.dataTransfer.effectAllowed = 'copyMove';
              setDragId(t.id);
            },
            onDragEnd: () => { setDragId(null); setDrop(null); },
            onDragOver: (e) => {
              if (!reorderable || !dragId) return;
              e.preventDefault();
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setDrop({ id: t.id, after: e.clientY > r.top + r.height / 2 });
            },
            onDrop: (e) => {
              if (!reorderable || !dragId || !drop) return;
              e.preventDefault();
              const next = ids.filter((x) => x !== dragId);
              let at = next.indexOf(drop.id);
              if (drop.after) at++;
              next.splice(at, 0, dragId);
              onReorder?.(next);
              setDragId(null); setDrop(null);
            },
          }}
        />
      ))}
    </div>
  );
}

function BulkBar({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [moving, setMoving] = useState(false);
  const collections = useStore(() => [...store.table('collections').values()].filter((c) => !c.deletedAt && c.ownerId === store.session().user?.id));
  return (
    <div className="row panel" style={{ padding: '8px 12px', marginBottom: 8, position: 'sticky', top: 8, zIndex: 5 }} role="toolbar" aria-label="Selection">
      <span className="grow" style={{ fontWeight: 600 }}>{ids.length} selected</span>
      <button className="btn btn-sm" onClick={() => void playTracks(ids, ids[0])}><Icon name="play" size={14} />Play</button>
      <button className="btn btn-sm" onClick={(e) => setRect(e.currentTarget.getBoundingClientRect())}><Icon name="stack" size={16} />Add to…</button>
      <button className="btn btn-sm" onClick={() => setMoving(true)}><Icon name="folder" size={16} />Move</button>
      <button className="btn btn-sm" onClick={async () => { for (const id of ids) { const b = currentVersion(id)?.blobId; if (b) await makeOffline(b).catch(() => {}); } toast('Downloaded for offline', { tone: 'success' }); onDone(); }}><Icon name="arrow-down-circle" size={16} />Offline</button>
      <button className="btn btn-sm btn-danger" onClick={async () => { for (const id of ids) await trash('tracks', id, { silent: true }); toast(`Moved ${ids.length} tracks to Trash`); onDone(); }}><Icon name="trash" size={16} />Delete</button>
      <button className="icon-btn sm" aria-label="Clear selection" onClick={onDone}><Icon name="close" size={16} /></button>
      {rect && <Menu anchor={rect} onClose={() => setRect(null)} items={collectionItems(collections, ids, onDone)} />}
      <MoveTracksDialog open={moving} ids={ids} onClose={() => { setMoving(false); onDone(); }} />
    </div>
  );
}

function collectionItems(collections: { id: string; title: string; kind: string }[], ids: string[], after?: () => void): MenuItem[] {
  return [
    ...collections.map((c) => ({ label: c.title, icon: (c.kind === 'playlist' ? 'playlist' : 'stack') as 'playlist' | 'stack', onSelect: async () => { const n = await addToCollection(c.id, ids); toast(n ? `Added to ${c.title}` : 'Already there', { tone: 'success' }); after?.(); } })),
    ...(collections.length ? [{ separator: true }] : []),
    { label: 'New playlist…', icon: 'plus' as const, onSelect: async () => { const c = await createCollection('New playlist', 'playlist'); await addToCollection(c.id, ids); toast('Playlist created', { tone: 'success' }); after?.(); } },
  ];
}

export function MoveTracksDialog({ open, ids, onClose }: { open: boolean; ids: string[]; onClose: () => void }) {
  const projects = useStore(() => [...store.table('projects').values()].filter((p) => !p.deletedAt && can(roleFor(p.id), 'upload')).sort((a, b) => a.title.localeCompare(b.title)));
  const [q, setQ] = useState('');
  const list = projects.filter((p) => p.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <Dialog open={open} onClose={onClose} title="Move to project">
      <div className="dialog-body">
        <input className="input" placeholder="Find a project" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a project" />
        <div className="col" style={{ gap: 2, maxHeight: 360, overflow: 'auto' }}>
          {list.map((p) => (
            <button key={p.id} className="menu-item" style={{ minHeight: 52 }} onClick={async () => {
              for (const id of ids) await updateTrack(id, { projectId: p.id, position: Date.now() });
              toast(`Moved to ${p.title}`, { tone: 'success' });
              onClose();
            }}>
              <Artwork blobId={p.artworkBlobId} seed={p.id} color={p.color} size={36} />
              <span className="grow ellipsis">{p.title}</span>
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

interface RowProps {
  track: Track; index: number; numbered: boolean; context: { type: string; id: string; title: string }; queueIds: string[]; showProject?: boolean;
  selected: boolean; onSelect: (id: string, e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }) => void; extraMenu?: (t: Track) => MenuItem[];
  dragging: boolean; dropHint: 'before' | 'after' | null; dragProps: React.HTMLAttributes<HTMLDivElement>;
}

function TrackRow({ track, index, numbered, context, queueIds, showProject, selected, onSelect, extraMenu, dragging, dropHint, dragProps }: RowProps) {
  const player = usePlayer();
  const v = useStore(() => currentVersion(track.id), [track.id]);
  const versions = useStore(() => trackVersions(track.id).length, [track.id]);
  const project = useStore(() => store.get('projects', track.projectId), [track.projectId]);
  const comments = useStore(() => [...store.table('comments').values()].filter((c) => c.trackId === track.id && !c.deletedAt && !c.resolved).length, [track.id]);
  const off = useOfflineState(v?.blobId);
  const active = player.current?.trackId === track.id;
  const isPlaying = active && player.playing;
  const pending = v && !v.blobId ? pendingFor(v.id) : undefined;
  const items = useTrackMenu(track, extraMenu?.(track));
  const ctx = useContextMenu(() => items);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const play = () => { if (active) engine.toggle(); else void playTracks(queueIds, track.id, context); };
  return (
    <div
      role="listitem" className={`trow${active ? ' active' : ''}${selected ? ' selected' : ''}${dragging ? ' dragging' : ''}${dropHint ? ' drop-' + dropHint : ''}`}
      onClick={(e) => { if ((e.target as HTMLElement).closest('button, a')) return; onSelect(track.id, e); }}
      onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button, a')) play(); }}
      {...ctx.bind} {...dragProps}
    >
      <div className="t-num">
        {active ? <span className={`eq${isPlaying ? '' : ' paused'}`} aria-hidden="true"><i /><i /><i /></span> : <span className="num">{numbered ? index + 1 : <Icon name="wave" size={16} />}</span>}
        <button className="num-play icon-btn sm" aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`} onClick={play} style={{ position: 'absolute' }}>
          <Icon name={isPlaying ? 'pause' : 'play'} size={16} />
        </button>
      </div>
      <div className="t-main">
        <Link to={`/track/${track.id}`} className="t-title ellipsis">{track.starred && <Icon name="star-filled" size={12} style={{ display: 'inline', marginRight: 5, color: 'var(--accent)', verticalAlign: -1 }} />}{track.title}</Link>
        <div className="t-sub">
          {showProject && project && <Link to={`/project/${project.id}`} className="ellipsis">{project.title}</Link>}
          {v && <span className="mono">{v.label}{versions > 1 ? ` · ${versions} versions` : ''}</span>}
          {pending && <span className="badge accent">{pending.status === 'error' ? 'Upload failed' : `Uploading ${Math.round((pending.loaded / Math.max(1, pending.total)) * 100)}%`}</span>}
          {!pending && v && !v.blobId && <span className="badge">Waiting for upload</span>}
          {off.offline && <Icon name="check-circle" size={13} label="Available offline" />}
          {off.progress !== null && <span className="mono">{Math.round(off.progress * 100)}%</span>}
          {comments > 0 && <span className="row gap-1"><Icon name="note" size={13} />{comments}</span>}
        </div>
      </div>
      <div className="t-wave-cell">
        {v && <Waveform peaks={v.peaks} duration={v.audio.duration} versionId={v.id} height={26} interactive={active} onSeek={(t) => engine.seek(t)} label={`Seek ${track.title}`} className="t-wave" />}
      </div>
      <div className="t-meta">
        {track.bpm && <span className="mono">{track.bpm} bpm</span>}
        {track.musicalKey && <span className="mono">{track.musicalKey}</span>}
      </div>
      <div className="t-dur">{v ? formatTime(v.audio.duration) : '—'}</div>
      <button className="icon-btn sm" aria-label={`More for ${track.title}`} onClick={(e) => setRect(e.currentTarget.getBoundingClientRect())}><Icon name="more" size={18} /></button>
      {rect && <Menu items={items} anchor={rect} onClose={() => setRect(null)} align="end" />}
      {ctx.menu}
      {v && <span className="sr-only">{describeAudio(v.audio)}</span>}
    </div>
  );
}

export function useTrackMenu(track: Track, extra: MenuItem[] = []): MenuItem[] {
  const navigate = useNavigate();
  const { confirm, prompt } = useConfirm();
  const role = roleFor(track.projectId);
  const v = currentVersion(track.id);
  const collections = [...store.table('collections').values()].filter((c) => !c.deletedAt && c.ownerId === store.session().user?.id);
  const offline = isOffline(v?.blobId);
  return [
    { label: 'Play next', icon: 'list', onSelect: () => { const q = queueItemFor(track.id); if (q) { engine.enqueue([q], true); toast('Playing next'); } } },
    { label: 'Add to queue', icon: 'playlist', onSelect: () => { const q = queueItemFor(track.id); if (q) { engine.enqueue([q]); toast('Added to queue'); } } },
    { label: 'Add to…', icon: 'stack', submenu: collectionItems(collections, [track.id]) },
    { separator: true },
    { label: track.starred ? 'Unstar' : 'Star', icon: track.starred ? 'star-filled' : 'star', onSelect: () => void write('tracks', { id: track.id, starred: !track.starred }).then(() => { if (!track.starred && store.session().settings.offline.autoDownloadStarred && v?.blobId) void makeOffline(v.blobId).catch(() => {}); }) },
    { label: 'Rename…', icon: 'edit', disabled: !can(role, 'edit'), onSelect: async () => { const t = await prompt({ title: 'Rename track', input: { label: 'Title', value: track.title }, confirm: 'Rename' }); if (t) await updateTrack(track.id, { title: t }); } },
    { label: 'Upload new version…', icon: 'upload', disabled: !can(role, 'upload'), onSelect: () => window.dispatchEvent(new CustomEvent('scape:upload-version', { detail: { trackId: track.id } })) },
    { label: 'Share…', icon: 'share', disabled: !can(role, 'share'), onSelect: () => window.dispatchEvent(new CustomEvent('scape:share', { detail: { targetType: 'track', targetId: track.id } })) },
    { label: offline ? 'Remove download' : 'Make available offline', icon: 'arrow-down-circle', disabled: !v?.blobId, onSelect: () => { if (!v?.blobId) return; if (offline) void removeOffline(v.blobId); else void makeOffline(v.blobId).then(() => toast('Available offline', { tone: 'success' })).catch((e) => toast(errorMessage(e), { tone: 'error' })); } },
    { label: 'Download original', icon: 'download', disabled: !v?.blobId || !can(role, 'download'), onSelect: () => v && void downloadVersion(v.id).catch((e) => toast(errorMessage(e), { tone: 'error' })) },
    { label: 'Open in Studio', icon: 'sliders', disabled: !v, onSelect: () => v && navigate(`/studio?version=${v.id}`) },
    { label: 'Edit…', icon: 'scissors', disabled: !v || !can(role, 'upload'), onSelect: () => v && navigate(`/edit/${v.id}`) },
    { label: 'Move to project…', icon: 'folder', disabled: !can(role, 'edit'), onSelect: () => window.dispatchEvent(new CustomEvent('scape:move-tracks', { detail: { ids: [track.id] } })) },
    ...(extra.length ? [{ separator: true }, ...extra] : []),
    { separator: true },
    {
      label: 'Move to Trash', icon: 'trash', danger: true, disabled: !can(role, 'edit'),
      onSelect: async () => {
        if (store.session().settings.library.confirmDeletes && !(await confirm({ title: `Move “${track.title}” to Trash?`, confirm: 'Move to Trash', danger: true }))) return;
        await trash('tracks', track.id);
      },
    },
  ];
}


export function ArtworkFor({ trackId, size }: { trackId: string; size?: number }) {
  const t = store.get('tracks', trackId);
  const p = t ? store.get('projects', t.projectId) : undefined;
  return <Artwork blobId={trackArtwork(trackId)} seed={p?.id ?? trackId} color={p?.color} size={size} />;
}

