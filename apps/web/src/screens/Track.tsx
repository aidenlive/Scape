import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  can, describeAudio, formatBytes, formatTime, MUSICAL_KEYS, parseTime, type Comment, type StemModel, type Version,
} from '@aidenlive/scape-core';
import { Page } from '../App';
import { Icon } from '../components/Icon';
import { Artwork, Avatar, Empty, MenuButton, Range, Segmented, Tabs, useConfirm, announce } from '../components/ui';
import { Waveform, type WaveMarker } from '../components/Waveform';
import { PlaybackControls } from '../components/PlaybackControls';
import { useTrackMenu } from '../components/library';
import { currentVersion, roleFor, store, trackArtwork, trackVersions, useSession, useStore } from '../lib/store';
import { addComment, setCurrentVersion, trash, updateComment, updateTrack, updateVersion } from '../lib/mutate';
import { downloadStem, downloadVersion, playTracks, queueItemFor } from '../lib/playback';
import { engine, usePlayer, usePosition } from '../audio/engine';
import { api } from '../lib/api';
import { onStemProgress } from '../lib/sync';
import { pendingFor } from '../lib/uploads';
import { makeOffline, removeOffline, useOfflineState } from '../lib/offline';
import { pickFile, uploadArtwork } from '../lib/images';
import { toast, errorMessage } from '../lib/toast';
import { formatDate, formatRelative } from '../lib/format';
import { AnalyticsPanel } from './Activity';

type Tab = 'notes' | 'versions' | 'details' | 'stems' | 'activity';

export function TrackScreen() {
  const { id = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const track = useStore(() => store.get('tracks', id), [id]);
  const project = useStore(() => (track ? store.get('projects', track.projectId) : undefined), [track?.projectId]);
  const versions = useStore(() => trackVersions(id), [id]);
  const role = useStore(() => (track ? roleFor(track.projectId) : null), [track?.projectId]);
  const player = usePlayer();
  const [viewVersion, setViewVersion] = useState<string | null>(null);
  const tab = (search.get('tab') as Tab) || 'notes';
  const setTab = (t: Tab) => { search.set('tab', t); setSearch(search, { replace: true }); };
  const titleRef = useRef<HTMLHeadingElement>(null);
  const menu = useTrackMenu(track ?? ({ id, projectId: '', title: '' } as never));

  const current = useStore(() => currentVersion(id), [id]);
  const openNotes = useStore(() => [...store.table('comments').values()].filter((c) => c.trackId === id && !c.deletedAt && !c.resolved).length, [id]);
  const shown = versions.find((v) => v.id === (viewVersion ?? (player.current?.trackId === id ? player.current.versionId : null))) ?? current;

  useEffect(() => {
    if (search.get('rename') && titleRef.current) {
      titleRef.current.focus();
      document.getSelection()?.selectAllChildren(titleRef.current);
      search.delete('rename');
      setSearch(search, { replace: true });
    }
  }, [search, setSearch]);

  if (!track || !project) return <Page><Empty title="Track not found" body="It may have been deleted, or you no longer have access." action={<Link className="btn" to="/library">Back to Library</Link>} /></Page>;
  const editable = can(role, 'edit');
  const isCurrent = player.current?.trackId === track.id && player.current.versionId === shown?.id;
  const isPlaying = isCurrent && player.playing;

  const play = (versionId = shown?.id, at?: number) => {
    if (!versionId) return;
    if (player.current?.trackId === track.id && player.current.versionId === versionId && at === undefined) { engine.toggle(); return; }
    const item = queueItemFor(track.id, versionId);
    if (!item) return;
    void engine.setQueue([item], 0, { at });
  };

  /** A/B: switch versions keeping the playhead where it is. */
  const switchVersion = (v: Version) => {
    setViewVersion(v.id);
    if (player.current?.trackId === track.id) {
      const at = engine.position;
      const wasPlaying = player.playing;
      const item = queueItemFor(track.id, v.id);
      if (item) void engine.setQueue([item], 0, { at, autoplay: wasPlaying });
      announce(`Switched to ${v.label}`);
    }
  };

  const seek = (t: number) => { if (isCurrent) engine.seek(t); else play(shown?.id, t); };

  return (
    <Page>
      <header className="track-head">
        <Link to={`/project/${project.id}`} className="track-art" aria-label={`Back to ${project.title}`}>
          <Artwork blobId={trackArtwork(track.id)} seed={project.id} color={project.color} />
        </Link>
        <div className="col grow" style={{ gap: 6, minWidth: 0 }}>
          <Link to={`/project/${project.id}`} className="eyebrow row gap-1" style={{ display: 'inline-flex' }}><Icon name="chevron-left" size={12} />{project.title}</Link>
          <h1
            ref={titleRef} className="display display-m" contentEditable={editable} suppressContentEditableWarning spellCheck={false} aria-label="Track title"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLElement).blur(); } }}
            onBlur={(e) => { const t = e.currentTarget.textContent?.trim(); if (t && t !== track.title) void updateTrack(track.id, { title: t }); else e.currentTarget.textContent = track.title; }}
          >{track.title}</h1>
          <div className="row wrap" style={{ gap: 8 }}>
            {versions.length > 0 && (
              <MenuButton label="Choose version" className="chip" align="start" items={versions.slice().reverse().map((v) => ({
                label: `${v.label} — ${formatDate(v.createdAt, { month: 'short', day: 'numeric' })}${v.id === track.currentVersionId ? ' (current)' : ''}`,
                checked: v.id === shown?.id, onSelect: () => switchVersion(v),
              }))}>
                <span className="mono">{shown?.label ?? '—'}</span><Icon name="chevron-down" size={14} />
              </MenuButton>
            )}
            {shown && <span className="badge outline">{describeAudio(shown.audio) || 'Analysing…'}</span>}
            {shown?.audio.lossless && <span className="badge accent">Lossless</span>}
            {track.bpm && <span className="badge">{track.bpm} BPM</span>}
            {track.musicalKey && <span className="badge">{track.musicalKey}</span>}
            {shown && shown.id !== track.currentVersionId && editable && (
              <button className="chip" onClick={() => void setCurrentVersion(track.id, shown.id)}>Make current</button>
            )}
          </div>
        </div>
        <div className="row" style={{ alignSelf: 'center' }}>
          <button className={`icon-btn${track.starred ? ' on' : ''}`} aria-pressed={track.starred} aria-label={track.starred ? 'Unstar' : 'Star'} onClick={() => void updateTrack(track.id, { starred: !track.starred })}><Icon name={track.starred ? 'star-filled' : 'star'} /></button>
          {can(role, 'share') && <button className="icon-btn" aria-label="Share" onClick={() => window.dispatchEvent(new CustomEvent('scape:share', { detail: { targetType: 'track', targetId: track.id } }))}><Icon name="share" /></button>}
          <MenuButton label="More track actions" className="icon-btn" items={menu} />
        </div>
      </header>

      <section className="track-stage" aria-label="Waveform">
        <button className="play-btn accent xl" disabled={!shown} aria-label={isPlaying ? 'Pause' : 'Play'} onClick={() => play()}>
          <Icon name={isPlaying ? 'pause' : 'play'} size={28} />
        </button>
        <div className="grow" style={{ minWidth: 0 }}>
          {shown ? <StageWave track={track.id} version={shown} isCurrent={isCurrent} onSeek={seek} /> : <div className="faint">No audio yet — drop a file on this page.</div>}
        </div>
      </section>

      {isCurrent && <div style={{ marginBottom: 28 }}><PlaybackControls compact /></div>}

      <Tabs label="Track sections" value={tab} onChange={setTab} tabs={[
        { value: 'notes', label: 'Notes', count: openNotes },
        { value: 'versions', label: 'Versions', count: versions.length },
        { value: 'details', label: 'Details' },
        { value: 'stems', label: 'Stems' },
        ...(editable ? [{ value: 'activity' as const, label: 'Listening' }] : []),
      ]} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'notes' && <NotesPanel trackId={track.id} version={shown} canComment={can(role, 'comment')} canModerate={editable} onSeek={seek} />}
        {tab === 'versions' && <VersionsPanel trackId={track.id} shownId={shown?.id} onPick={switchVersion} onPlay={(v) => play(v.id)} editable={editable} canDownload={can(role, 'download')} />}
        {tab === 'details' && <DetailsPanel trackId={track.id} editable={editable} />}
        {tab === 'stems' && shown && <StemsPanel version={shown} trackId={track.id} canCreate={can(role, 'upload')} canDownload={can(role, 'download')} />}
        {tab === 'activity' && <AnalyticsPanel trackId={track.id} />}
      </div>
    </Page>
  );
}

function StageWave({ track, version, isCurrent, onSeek }: { track: string; version: Version; isCurrent: boolean; onSeek: (t: number) => void }) {
  const p = usePlayer();
  const pos = usePosition();
  const comments = useStore(() => [...store.table('comments').values()].filter((c) => c.trackId === track && !c.deletedAt && c.at !== null && (!c.versionId || c.versionId === version.id)), [track, version.id]);
  const markers: WaveMarker[] = comments.map((c) => ({ id: c.id, at: c.at!, end: c.atEnd, label: `${c.authorName}: ${c.body}`, color: c.resolved ? 'var(--text-3)' : undefined }));
  const pending = !version.blobId ? pendingFor(version.id) : undefined;
  return (
    <div className="col" style={{ gap: 10 }}>
      <Waveform
        peaks={version.peaks} duration={version.audio.duration} versionId={version.id} height={104} markers={markers}
        loop={isCurrent ? p.loop : null} trim={{ start: version.trimStart, end: version.trimEnd }} onSeek={onSeek}
        onRegion={(a, b) => { if (!isCurrent) onSeek(a); engine.setLoop({ a, b, enabled: true }); }}
        onMarker={(m) => { onSeek(m.at); document.getElementById(`note-${m.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}
        label={`Seek in ${version.label}`}
      />
      <div className="row between mono faint" style={{ fontSize: 11.5, marginTop: 6 }}>
        <span>{formatTime(isCurrent ? pos : version.trimStart)}</span>
        <span>{pending ? `Uploading · ${Math.round((pending.loaded / Math.max(1, pending.total)) * 100)}%` : 'Shift-drag to loop a region'}</span>
        <span>{formatTime(version.audio.duration)}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ notes
function NotesPanel({ trackId, version, canComment, canModerate, onSeek }: { trackId: string; version?: Version; canComment: boolean; canModerate: boolean; onSeek: (t: number) => void }) {
  const [search] = useSearchParams();
  const highlight = search.get('note');
  const me = useSession().user!;
  const [filter, setFilter] = useState<'all' | 'open' | 'version'>('open');
  const comments = useStore(() => [...store.table('comments').values()].filter((c) => c.trackId === trackId && !c.deletedAt), [trackId]);
  const list = comments
    .filter((c) => filter === 'all' || (filter === 'open' ? !c.resolved : c.versionId === version?.id))
    .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || a.createdAt - b.createdAt);
  const [body, setBody] = useState('');
  const [stamp, setStamp] = useState(true);
  const [stampAt, setStampAt] = useState<number | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const player = usePlayer();
  const pos = usePosition();
  const playingThis = player.current?.trackId === trackId;
  const at = stampAt ?? (playingThis ? pos : 0);
  const region = playingThis && player.loop?.enabled ? player.loop : null;

  useEffect(() => {
    const onAdd = (e: Event) => {
      const d = (e as CustomEvent).detail as { at: number };
      setStamp(true);
      setStampAt(d.at);
      box.current?.focus();
    };
    window.addEventListener('scape:add-note', onAdd);
    return () => window.removeEventListener('scape:add-note', onAdd);
  }, []);
  useEffect(() => { if (highlight) setTimeout(() => document.getElementById(`note-${highlight}`)?.scrollIntoView({ block: 'center' }), 200); }, [highlight]);

  const submit = async () => {
    const text = body.trim();
    if (!text) return;
    await addComment(trackId, text, stamp ? (region ? region.a : at) : null, version?.id ?? null, stamp && region ? region.b : null);
    setBody('');
    setStampAt(null);
    announce('Note added');
  };

  return (
    <div className="notes-layout">
      {canComment && (
        <div className="composer" role="group" aria-label="Add a note">
          <Avatar name={me.name} blobId={me.avatarBlobId} size="sm" />
          <textarea
            ref={box} rows={1} placeholder={stamp ? `Note at ${formatTime(at)}${region ? '–' + formatTime(region.b) : ''}…` : 'General note…'} value={body}
            onChange={(e) => { setBody(e.target.value); e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; }}
            onFocus={() => { if (playingThis && stampAt === null) setStampAt(engine.position); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit(); } if (e.key === 'Escape') (e.target as HTMLElement).blur(); }}
            aria-label="Note text"
          />
          <button className={`chip${stamp ? '' : ''}`} aria-pressed={stamp} onClick={() => setStamp(!stamp)} title="Anchor to the playhead">
            <Icon name="clock" size={14} />{stamp ? formatTime(region ? region.a : at) : 'No time'}
          </button>
          <button className="btn btn-primary btn-sm" onClick={submit} disabled={!body.trim()}>Post</button>
        </div>
      )}
      <div className="row" style={{ margin: '16px 0 4px' }}>
        <Segmented label="Filter notes" value={filter} onChange={setFilter} options={[{ value: 'open', label: 'Open' }, { value: 'version', label: 'This version' }, { value: 'all', label: 'All' }]} />
      </div>
      {!list.length ? (
        <p className="faint" style={{ padding: '24px 0' }}>{canComment ? 'No notes yet. Press N while listening to drop one at the playhead.' : 'No notes yet.'}</p>
      ) : (
        <ol aria-label="Notes">
          {list.map((c) => <NoteItem key={c.id} c={c} highlight={c.id === highlight} canModerate={canModerate} onSeek={onSeek} />)}
        </ol>
      )}
    </div>
  );
}

function NoteItem({ c, highlight, canModerate, onSeek }: { c: Comment; highlight: boolean; canModerate: boolean; onSeek: (t: number) => void }) {
  const me = store.session().user!;
  const mine = c.authorId === me.id;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.body);
  const { confirm } = useConfirm();
  const v = c.versionId ? store.get('versions', c.versionId) : undefined;
  return (
    <li id={`note-${c.id}`} className={`note${c.resolved ? ' resolved' : ''}${highlight ? ' highlight' : ''}`}>
      <Avatar name={c.authorName} blobId={c.authorId ? store.users.get(c.authorId)?.avatarBlobId : null} size="sm" />
      <div className="col" style={{ gap: 4, minWidth: 0 }}>
        <div className="row wrap" style={{ gap: 8, fontSize: 'var(--fs-1)' }}>
          <span style={{ fontWeight: 600, fontSize: 'var(--fs-2)' }}>{c.authorName}</span>
          {!c.authorId && <span className="badge">guest</span>}
          {c.at !== null && <button className="note-time" onClick={() => onSeek(c.at!)} aria-label={`Play from ${formatTime(c.at)}`}>{formatTime(c.at)}{c.atEnd ? `–${formatTime(c.atEnd)}` : ''}</button>}
          {v && <span className="mono faint">{v.label}</span>}
          <span className="faint">{formatRelative(c.createdAt)}</span>
          <span className="grow" />
          {(mine || canModerate) && (
            <button className="btn btn-ghost btn-sm" onClick={() => void updateComment(c.id, { resolved: !c.resolved })}><Icon name="check" size={14} />{c.resolved ? 'Reopen' : 'Resolve'}</button>
          )}
          {(mine || canModerate) && (
            <MenuButton label="Note options" className="icon-btn sm" items={[
              { label: 'Edit', icon: 'edit', disabled: !mine, onSelect: () => setEditing(true) },
              { label: 'Copy text', icon: 'copy', onSelect: () => void navigator.clipboard.writeText(c.body) },
              { label: 'Delete', icon: 'trash', danger: true, onSelect: async () => { if (await confirm({ title: 'Delete this note?', confirm: 'Delete', danger: true })) void updateComment(c.id, { deletedAt: Date.now() }); } },
            ]} />
          )}
        </div>
        {editing ? (
          <form className="col" onSubmit={(e) => { e.preventDefault(); void updateComment(c.id, { body: text.trim() }); setEditing(false); }}>
            <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} autoFocus aria-label="Edit note" />
            <div className="row"><button className="btn btn-sm btn-primary">Save</button><button type="button" className="btn btn-sm btn-ghost" onClick={() => { setText(c.body); setEditing(false); }}>Cancel</button></div>
          </form>
        ) : <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.body}</p>}
      </div>
    </li>
  );
}

// --------------------------------------------------------------- versions
function VersionsPanel({ trackId, shownId, onPick, onPlay, editable, canDownload }: { trackId: string; shownId?: string; onPick: (v: Version) => void; onPlay: (v: Version) => void; editable: boolean; canDownload: boolean }) {
  const versions = useStore(() => trackVersions(trackId).slice().reverse(), [trackId]);
  const track = useStore(() => store.get('tracks', trackId)!, [trackId]);
  const { prompt, confirm } = useConfirm();
  const navigate = useNavigate();
  return (
    <div className="col gap-3">
      <div className="row">
        <p className="faint grow" style={{ fontSize: 'var(--fs-2)' }}>Switch versions while playing to compare them at the same moment.</p>
        {editable && <button className="btn btn-sm" onClick={() => window.dispatchEvent(new CustomEvent('scape:upload-version', { detail: { trackId } }))}><Icon name="upload" size={16} />New version</button>}
      </div>
      <div className="panel">
        {versions.map((v) => <VersionRow key={v.id} v={v} current={v.id === track.currentVersionId} shown={v.id === shownId} onPick={() => onPick(v)} onPlay={() => onPlay(v)} editable={editable} canDownload={canDownload}
          menu={[
            { label: 'Rename…', icon: 'edit', disabled: !editable, onSelect: async () => { const l = await prompt({ title: 'Rename version', input: { label: 'Label', value: v.label }, confirm: 'Save' }); if (l) await updateVersion(v.id, { label: l }); } },
            { label: 'Make current', icon: 'check', disabled: !editable || v.id === track.currentVersionId, onSelect: () => void setCurrentVersion(trackId, v.id) },
            { label: 'Edit / trim…', icon: 'scissors', disabled: !editable, onSelect: () => navigate(`/edit/${v.id}`) },
            { label: 'Open in Studio', icon: 'sliders', onSelect: () => navigate(`/studio?version=${v.id}`) },
            { label: 'Download original', icon: 'download', disabled: !canDownload || !v.blobId, onSelect: () => void downloadVersion(v.id).catch((e) => toast(errorMessage(e), { tone: 'error' })) },
            { separator: true },
            { label: 'Move to Trash', icon: 'trash', danger: true, disabled: !editable, onSelect: async () => { if (await confirm({ title: `Delete ${v.label}?`, body: 'Notes anchored to it stay on the track.', confirm: 'Move to Trash', danger: true })) await trash('versions', v.id); } },
          ]}
        />)}
        {!versions.length && <div className="panel-pad faint">No versions yet.</div>}
      </div>
    </div>
  );
}

function VersionRow({ v, current, shown, onPick, onPlay, editable, menu }: { v: Version; current: boolean; shown: boolean; onPick: () => void; onPlay: () => void; editable: boolean; canDownload: boolean; menu: Parameters<typeof MenuButton>[0]['items'] }) {
  const p = usePlayer();
  const off = useOfflineState(v.blobId);
  const [notes, setNotes] = useState(v.notes);
  const playing = p.current?.versionId === v.id && p.playing;
  return (
    <div className={`version-row${shown ? ' shown' : ''}`}>
      <button className="icon-btn" aria-label={playing ? `Pause ${v.label}` : `Play ${v.label}`} onClick={() => (playing ? engine.pause() : onPlay())}><Icon name={playing ? 'pause' : 'play'} size={18} /></button>
      <button className="col grow" style={{ gap: 2, textAlign: 'left', minWidth: 0 }} onClick={onPick}>
        <span className="row" style={{ gap: 8 }}>
          <span className="mono" style={{ fontWeight: 600, color: 'var(--text)' }}>{v.label}</span>
          {current && <span className="badge accent">Current</span>}
          {v.source !== 'upload' && <span className="badge">{v.source}</span>}
          {off.offline && <Icon name="check-circle" size={13} label="Offline" />}
        </span>
        <span className="faint ellipsis" style={{ fontSize: 'var(--fs-1)' }}>{v.filename} · {formatBytes(v.size)} · {describeAudio(v.audio)} · {formatDate(v.createdAt)} by {store.userName(v.ownerId)}</span>
      </button>
      <div className="hide-narrow" style={{ width: 180 }}><Waveform peaks={v.peaks} duration={v.audio.duration} versionId={v.id} height={28} interactive={false} /></div>
      <span className="mono faint" style={{ fontSize: 12, width: 48, textAlign: 'right' }}>{formatTime(v.audio.duration)}</span>
      <button className="icon-btn sm" aria-label={off.offline ? 'Remove offline copy' : 'Make available offline'} disabled={!v.blobId} onClick={() => v.blobId && (off.offline ? void removeOffline(v.blobId) : void makeOffline(v.blobId).catch((e) => toast(errorMessage(e), { tone: 'error' })))}>
        {off.progress !== null ? <span className="mono" style={{ fontSize: 10 }}>{Math.round(off.progress * 100)}</span> : <Icon name={off.offline ? 'check-circle' : 'arrow-down-circle'} size={18} />}
      </button>
      <MenuButton label={`Options for ${v.label}`} className="icon-btn sm" items={menu} />
      {shown && (
        <textarea
          className="textarea" style={{ gridColumn: '1 / -1', minHeight: 60 }} placeholder={editable ? 'What changed in this version? (mix notes, master settings…)' : 'No notes for this version.'}
          value={notes} disabled={!editable} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== v.notes && void updateVersion(v.id, { notes })} aria-label={`Notes for ${v.label}`}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- details
function DetailsPanel({ trackId, editable }: { trackId: string; editable: boolean }) {
  const t = useStore(() => store.get('tracks', trackId)!, [trackId]);
  const [bpm, setBpm] = useState(t.bpm?.toString() ?? '');
  const [key, setKey] = useState(t.musicalKey ?? '');
  const [tags, setTags] = useState(t.tags.join(', '));
  const [notes, setNotes] = useState(t.notes);
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  useEffect(() => { setBpm(t.bpm?.toString() ?? ''); setKey(t.musicalKey ?? ''); setTags(t.tags.join(', ')); setNotes(t.notes); }, [t.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveBpm = (val: string) => { const n = Number(val); void updateTrack(t.id, { bpm: val && n > 0 && n < 400 ? Math.round(n * 10) / 10 : null }); };
  const tap = () => {
    const now = performance.now();
    const times = [...tapTimes.filter((x) => now - x < 2500), now].slice(-8);
    setTapTimes(times);
    if (times.length >= 3) {
      const intervals = times.slice(1).map((x, i) => x - times[i]);
      const b = Math.round(60000 / (intervals.reduce((s, x) => s + x, 0) / intervals.length));
      setBpm(String(b));
      saveBpm(String(b));
    }
  };
  return (
    <div className="details-grid">
      <div className="field">
        <label htmlFor="t-bpm">Tempo (BPM)</label>
        <div className="row">
          <input id="t-bpm" className="input" inputMode="decimal" value={bpm} disabled={!editable} onChange={(e) => setBpm(e.target.value)} onBlur={() => saveBpm(bpm)} placeholder="e.g. 92" />
          <button className="btn" onClick={tap} disabled={!editable} aria-label="Tap tempo">Tap</button>
        </div>
      </div>
      <div className="field">
        <label htmlFor="t-key">Key</label>
        <input id="t-key" className="input" list="keys" value={key} disabled={!editable} onChange={(e) => setKey(e.target.value)} onBlur={() => void updateTrack(t.id, { musicalKey: key.trim() || null })} placeholder="e.g. F# minor" />
        <datalist id="keys">{MUSICAL_KEYS.map((k) => <option key={k} value={k} />)}</datalist>
      </div>
      <div className="field" style={{ gridColumn: '1 / -1' }}>
        <label htmlFor="t-tags">Tags</label>
        <input id="t-tags" className="input" value={tags} disabled={!editable} onChange={(e) => setTags(e.target.value)} onBlur={() => void updateTrack(t.id, { tags: tags.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="demo, needs vocals, single" />
      </div>
      <div className="field" style={{ gridColumn: '1 / -1' }}>
        <label htmlFor="t-notes">Lyrics & notes</label>
        <textarea id="t-notes" className="textarea lyrics" rows={14} value={notes} disabled={!editable} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== t.notes && void updateTrack(t.id, { notes })} placeholder="Lyrics, chords, arrangement ideas, credits…" />
        <span className="hint">Saved on this device instantly and synced when you’re online.</span>
      </div>
      <div className="field">
        <span className="label">Track artwork</span>
        <div className="row">
          <Artwork blobId={t.artworkBlobId} seed={t.id} size={64} />
          <button className="btn btn-sm" disabled={!editable} onClick={async () => { const f = await pickFile('image/*'); if (f) { try { await updateTrack(t.id, { artworkBlobId: await uploadArtwork(f) }); } catch (e) { toast(errorMessage(e), { tone: 'error' }); } } }}>{t.artworkBlobId ? 'Change' : 'Add'}</button>
          {t.artworkBlobId && editable && <button className="btn btn-sm btn-ghost" onClick={() => void updateTrack(t.id, { artworkBlobId: null })}>Use project artwork</button>}
        </div>
      </div>
      <div className="field">
        <label htmlFor="t-seek">Jump to time</label>
        <input id="t-seek" className="input mono" placeholder="1:23" onKeyDown={(e) => { if (e.key === 'Enter') { const s = parseTime((e.target as HTMLInputElement).value); if (s !== null) void playTracks([t.id], t.id).then(() => engine.seek(s)); } }} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ stems
const MODEL_OPTIONS: { value: string; label: string; model: StemModel; two: string | null; desc: string }[] = [
  { value: 'four', label: '4 stems', model: 'htdemucs', two: null, desc: 'Vocals, drums, bass, other' },
  { value: 'four-ft', label: '4 stems · fine-tuned', model: 'htdemucs_ft', two: null, desc: 'Higher quality, ~4× slower' },
  { value: 'six', label: '6 stems', model: 'htdemucs_6s', two: null, desc: 'Adds guitar and piano' },
  { value: 'vocals', label: 'Vocals / instrumental', model: 'htdemucs', two: 'vocals', desc: 'Acapella and instrumental' },
];

function StemsPanel({ version, trackId, canCreate, canDownload }: { version: Version; trackId: string; canCreate: boolean; canDownload: boolean }) {
  const features = useSession().serverFeatures;
  const jobs = useStore(() => [...store.table('stemJobs').values()].filter((j) => j.versionId === version.id && !j.deletedAt).sort((a, b) => b.createdAt - a.createdAt), [version.id]);
  const stems = useStore(() => [...store.table('stems').values()].filter((s) => s.versionId === version.id && !s.deletedAt), [version.id]);
  const [choice, setChoice] = useState('four');
  const [live, setLive] = useState<Record<string, number>>({});
  const player = usePlayer();
  const { confirm } = useConfirm();
  useEffect(() => onStemProgress((d) => setLive((l) => ({ ...l, [d.jobId]: d.progress }))), []);
  const active = jobs.find((j) => j.status === 'queued' || j.status === 'running');
  const done = jobs.filter((j) => j.status === 'done');
  const [setId, setSetId] = useState<string | null>(null);
  const shownSet = done.find((j) => j.id === setId) ?? done[0];
  const setStems = useMemo(() => stems.filter((s) => s.jobId === shownSet?.id).sort((a, b) => order(a.name) - order(b.name)), [stems, shownSet?.id]);
  const stemMode = !!player.stems && player.current?.versionId === version.id;

  const start = async () => {
    const o = MODEL_OPTIONS.find((m) => m.value === choice)!;
    try { await api.post('/api/stems', { versionId: version.id, model: o.model, twoStems: o.two }); toast('Separating stems — you’ll be notified when they’re ready.'); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };
  const playStems = async () => {
    if (player.current?.versionId !== version.id) {
      const item = queueItemFor(trackId, version.id);
      if (item) await engine.setQueue([item], 0, { autoplay: false });
    }
    await engine.setStems(setStems.map((s) => ({ id: s.id, name: s.name, blobId: s.blobId })));
    await engine.resume();
  };

  if (!features?.stems && !done.length) {
    return <Empty icon="layers" title="Stem separation isn’t installed" body={<>This server can split tracks into vocals, drums, bass and more with Demucs, running entirely on your hardware. Ask your administrator to enable it (see <span className="mono">docs/self-hosting.md</span>).</>} />;
  }
  return (
    <div className="col gap-4">
      {canCreate && features?.stems && (
        <div className="panel panel-pad row wrap" style={{ gap: 12 }}>
          <Icon name="sparkle" />
          <div className="col grow" style={{ gap: 2, minWidth: 220 }}>
            <span style={{ fontWeight: 600 }}>Separate {version.label} into stems</span>
            <span className="faint" style={{ fontSize: 'var(--fs-1)' }}>{MODEL_OPTIONS.find((m) => m.value === choice)?.desc} · runs privately on your server</span>
          </div>
          <select className="select" style={{ width: 'auto' }} value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Separation model">
            {MODEL_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          <button className="btn btn-primary" onClick={start} disabled={!!active || !version.blobId}>Separate</button>
        </div>
      )}
      {active && (
        <div className="panel panel-pad col" role="status" aria-live="polite">
          <div className="row"><span className="spinner" /><span className="grow">{active.status === 'queued' ? 'Waiting in queue…' : `Separating · ${Math.round((live[active.id] ?? active.progress) * 100)}%`}</span>
            <button className="btn btn-sm btn-ghost" onClick={() => void api.del(`/api/stems/jobs/${active.id}`)}>Cancel</button></div>
          <div className="progress"><i style={{ width: `${(live[active.id] ?? active.progress) * 100}%` }} /></div>
        </div>
      )}
      {jobs.filter((j) => j.status === 'failed').slice(0, 1).map((j) => <div key={j.id} className="panel panel-pad danger-text" role="alert">Separation failed: {j.error}</div>)}
      {shownSet && (
        <section className="panel" aria-label="Stem mixer">
          <div className="row" style={{ padding: '12px 16px', borderBottom: '1px solid var(--line)' }}>
            <span className="grow" style={{ fontWeight: 600 }}>Stem mixer <span className="faint mono" style={{ fontWeight: 400 }}>· {shownSet.model}{shownSet.twoStems ? ' · 2 stems' : ''}</span></span>
            {done.length > 1 && <select className="select" style={{ width: 'auto', minHeight: 30 }} value={shownSet.id} onChange={(e) => setSetId(e.target.value)} aria-label="Stem set">{done.map((j) => <option key={j.id} value={j.id}>{j.model} · {formatDate(j.createdAt)}</option>)}</select>}
            {stemMode ? <button className="btn btn-sm" onClick={() => void engine.setStems(null)}>Back to full mix</button> : <button className="btn btn-sm btn-primary" onClick={playStems}><Icon name="layers" size={16} />Play stems</button>}
            {canCreate && <MenuButton label="Stem set options" className="icon-btn sm" items={[{ label: 'Delete stem set', icon: 'trash', danger: true, onSelect: async () => { if (await confirm({ title: 'Delete these stems?', confirm: 'Delete', danger: true })) { if (stemMode) await engine.setStems(null); await api.del(`/api/stems/sets/${shownSet.id}`); } } }]} />}
          </div>
          {setStems.map((s) => {
            const m = player.stems?.mix[s.id] ?? { gain: 1, mute: false, solo: false };
            return (
              <div key={s.id} className="stem-row">
                <span className="stem-name">{s.name.replace('_', ' ')}</span>
                <button className={`chip${m.mute ? '' : ''}`} aria-pressed={m.mute} disabled={!stemMode} onClick={() => engine.setStemMix(s.id, { mute: !m.mute })}>M</button>
                <button className="chip" aria-pressed={m.solo} disabled={!stemMode} onClick={() => engine.setStemMix(s.id, { solo: !m.solo })}>S</button>
                <div style={{ width: 110 }}><Range min={0} max={1.5} step={0.01} value={m.gain} onChange={(g) => engine.setStemMix(s.id, { gain: g })} label={`${s.name} level`} valueText={`${Math.round(m.gain * 100)}%`} /></div>
                <div className="grow hide-narrow"><Waveform peaks={s.peaks} duration={s.duration} versionId={version.id} height={30} interactive={false} dim={!stemMode || m.mute} /></div>
                {canDownload && <button className="icon-btn sm" aria-label={`Download ${s.name}`} onClick={() => void downloadStem(s.id).catch((e) => toast(errorMessage(e), { tone: 'error' }))}><Icon name="download" size={16} /></button>}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

function order(name: string) {
  return ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other', 'no_vocals'].indexOf(name);
}
