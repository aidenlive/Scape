import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { describeAudio, formatTime, uuid, type Comment, type PublicTrack, type ShareView, type ShareLockedResponse } from '@aidenlive/scape-core';
import { engine, usePlayer, usePosition, type QueueItem } from '../audio/engine';
import { api, absolute, ApiRequestError } from '../lib/api';
import { Icon, Mark } from '../components/Icon';
import { Artwork, Avatar, Range } from '../components/ui';
import { Waveform } from '../components/Waveform';
import { PlaybackControls } from '../components/PlaybackControls';
import { triggerDownload } from '../lib/playback';
import { toast, errorMessage } from '../lib/toast';
import { formatRelative } from '../lib/format';
import { applyAppearance } from '../lib/session';
import { mergeSettings } from '@aidenlive/scape-core';

function listenerKey(): string {
  try {
    let k = localStorage.getItem('scape.listener');
    if (!k) { k = uuid(); localStorage.setItem('scape.listener', k); }
    return k;
  } catch { return uuid(); }
}

/** Public listening page for share links. Works without an account. */
export function SharePage() {
  const { token = '' } = useParams();
  const [view, setView] = useState<ShareView | null>(null);
  const [locked, setLocked] = useState<ShareLockedResponse | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [session, setSession] = useState<string | null>(() => sessionStorage.getItem(`scape.ss.${token}`));
  const [name, setName] = useState(() => localStorage.getItem('scape.listenerName') ?? '');
  const [nameOk, setNameOk] = useState(() => !!localStorage.getItem('scape.listenerName'));
  const [password, setPassword] = useState('');
  const [practice, setPractice] = useState(false);
  const headers = useMemo(() => (session ? { 'x-share-session': session } : {}) as Record<string, string>, [session]);
  const base = `/api/s/${token}`;
  const img = (blobId: string | null) => (blobId ? absolute(`${base}/image/${blobId}${session ? `?ss=${encodeURIComponent(session)}` : ''}`) : null);
  const player = usePlayer();

  useEffect(() => { applyAppearance(mergeSettings({ appearance: { theme: 'system' } } as never)); }, []);

  const load = async () => {
    try {
      const v = await api.get<ShareView>(base, { headers, auth: false });
      setView(v);
      setLocked(null);
      void api.post(`${base}/open`, { listenerKey: listenerKey(), name: localStorage.getItem('scape.listenerName') ?? undefined }, { headers, auth: false }).catch(() => {});
    } catch (e) {
      const err = e as ApiRequestError;
      if (err.status === 401) {
        try { setLocked(await (await fetch(absolute(base))).json()); } catch { setLocked({ locked: true, title: 'Private link', owner: { id: '', name: '', avatarBlobId: null } }); }
      } else setGone(err.status === 0 ? 'You appear to be offline.' : err.message);
    }
  };
  useEffect(() => { void load(); }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  // Route the shared engine through this link while the page is open.
  useEffect(() => {
    const prev = { resolver: engine.resolver, reporter: engine.reporter };
    engine.resolver = async (item) => {
      const r = await api.post<{ url: string }>(`${base}/stream`, { versionId: item.versionId }, { headers, auth: false });
      return { url: absolute(r.url), kind: 'stream' };
    };
    engine.reporter = ({ playId, versionId, seconds, completed }) => {
      void api.post(`${base}/plays`, { id: playId, versionId, seconds, completed, listenerKey: listenerKey(), name: localStorage.getItem('scape.listenerName') ?? undefined }, { headers, auth: false, keepalive: true }).catch(() => {});
    };
    return () => { engine.pause(); engine.flush(); engine.resolver = prev.resolver; engine.reporter = prev.reporter; };
  }, [base, headers]);

  const [chosen, setChosen] = useState<Record<string, string>>({});
  const versionOf = (t: PublicTrack) => t.versions.find((v) => v.id === chosen[t.id]) ?? t.versions.find((v) => v.id === t.currentVersionId) ?? t.versions[t.versions.length - 1];
  const items = (v: ShareView): QueueItem[] => v.tracks.map((t) => {
    const ver = versionOf(t);
    return { trackId: t.id, versionId: ver.id, title: t.title, artist: v.artist || v.owner.name, versionLabel: ver.label, duration: ver.duration, trimStart: ver.trimStart, trimEnd: ver.trimEnd, peaks: ver.peaks, artworkUrl: img(t.artworkBlobId ?? v.artworkBlobId), context: { type: 'share', id: token, title: v.title } };
  });
  const play = (i: number, at?: number) => {
    if (!view) return;
    const q = items(view);
    if (player.current?.versionId === q[i].versionId && at === undefined) { engine.toggle(); return; }
    void engine.setQueue(q, i, { at });
  };

  if (gone) return <ShareShell><div className="share-center"><Icon name="eye-off" size={28} /><h1 className="display display-m">Unavailable</h1><p className="muted">{gone}</p></div></ShareShell>;
  if (locked) {
    return (
      <ShareShell>
        <form className="share-center" onSubmit={async (e) => {
          e.preventDefault();
          try { const r = await api.post<{ session: string }>(`${base}/unlock`, { password }, { auth: false }); sessionStorage.setItem(`scape.ss.${token}`, r.session); setSession(r.session); }
          catch (err) { toast(errorMessage(err), { tone: 'error' }); }
        }}>
          <Icon name="lock" size={28} />
          <h1 className="display display-m">{locked.title}</h1>
          {locked.owner.name && <p className="muted">Shared privately by {locked.owner.name}</p>}
          <input className="input" type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus aria-label="Password" style={{ maxWidth: 320 }} />
          <button className="btn btn-primary btn-lg">Listen</button>
        </form>
      </ShareShell>
    );
  }
  if (!view) return <ShareShell><div className="share-center"><div className="spinner" /></div></ShareShell>;
  if (view.link.requireName && !nameOk) {
    return (
      <ShareShell>
        <form className="share-center" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { localStorage.setItem('scape.listenerName', name.trim()); setNameOk(true); void api.post(`${base}/open`, { listenerKey: listenerKey(), name: name.trim() }, { headers, auth: false }).catch(() => {}); } }}>
          <Artwork src={img(view.artworkBlobId)} seed={token} color={view.color} size={160} />
          <h1 className="display display-m">{view.title}</h1>
          <p className="muted">{view.owner.name} would like to know who’s listening.</p>
          <input className="input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-label="Your name" style={{ maxWidth: 320 }} autoComplete="name" />
          <button className="btn btn-primary btn-lg" disabled={!name.trim()}>Continue</button>
        </form>
      </ShareShell>
    );
  }

  const totalDur = view.tracks.reduce((s, t) => s + (versionOf(t)?.duration ?? 0), 0);
  return (
    <ShareShell>
      <header className="hero share-hero">
        <div className="hero-art"><Artwork src={img(view.artworkBlobId)} seed={token} color={view.color} /></div>
        <div className="hero-meta">
          <span className="eyebrow">{view.link.targetType === 'track' ? 'Track' : view.link.targetType === 'project' ? 'Project' : 'Playlist'} · shared by {view.owner.name}</span>
          <h1 className="hero-title">{view.title}</h1>
          <div className="row wrap muted" style={{ gap: 14 }}>{view.artist && <span style={{ color: 'var(--text)' }}>{view.artist}</span>}<span>{view.tracks.length} track{view.tracks.length === 1 ? '' : 's'}</span><span>{formatTime(totalDur)}</span>{view.link.expiresAt && <span>Available until {new Date(view.link.expiresAt).toLocaleDateString()}</span>}</div>
          {view.description && <p className="muted" style={{ maxWidth: 560, whiteSpace: 'pre-wrap' }}>{view.description}</p>}
          <div className="hero-actions">
            <button className="play-btn accent xl" aria-label={player.playing ? 'Pause' : 'Play'} onClick={() => (player.current ? engine.toggle() : play(0))}><Icon name={player.playing ? 'pause' : 'play'} size={28} /></button>
            <button className={`btn${practice ? ' btn-contrast' : ''}`} aria-pressed={practice} onClick={() => setPractice(!practice)}><Icon name="sliders" size={18} />Practice tools</button>
          </div>
        </div>
      </header>
      {practice && <div style={{ marginBottom: 24 }}><PlaybackControls compact /></div>}
      <ol className="share-tracks">
        {view.tracks.map((t, i) => <ShareTrack key={t.id} t={t} i={i} view={view} version={versionOf(t)} onChoose={(vid) => { setChosen((c) => ({ ...c, [t.id]: vid })); if (player.current?.trackId === t.id) { const at = engine.position; const q = items({ ...view, tracks: view.tracks.map((x) => x.id === t.id ? { ...x, currentVersionId: vid } : x) }); void engine.setQueue(q, i, { at, autoplay: player.playing }); } }}
          onPlay={(at) => play(i, at)} base={base} headers={headers} onComment={(c) => setView((v) => v && { ...v, comments: [...v.comments, c] })} />)}
      </ol>
      <SharePlayer />
    </ShareShell>
  );
}

function ShareTrack({ t, i, view, version, onChoose, onPlay, base, headers, onComment }: {
  t: PublicTrack; i: number; view: ShareView; version: PublicTrack['versions'][number]; onChoose: (vid: string) => void; onPlay: (at?: number) => void;
  base: string; headers: Record<string, string>; onComment: (c: Comment) => void;
}) {
  const player = usePlayer();
  const active = player.current?.trackId === t.id;
  const [open, setOpen] = useState(view.tracks.length === 1);
  const [body, setBody] = useState('');
  const comments = view.comments.filter((c) => c.trackId === t.id);
  const post = async () => {
    const name = localStorage.getItem('scape.listenerName') || prompt('Your name, so the artist knows who left this note:')?.trim();
    if (!name) return;
    localStorage.setItem('scape.listenerName', name);
    try {
      const at = active ? engine.position : null;
      const r = await api.post<{ comment: Comment }>(`${base}/comments`, { name, body, at, trackId: t.id, versionId: version.id }, { headers, auth: false });
      onComment(r.comment);
      setBody('');
      toast('Note sent', { tone: 'success' });
    } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };
  return (
    <li className={`share-track${active ? ' active' : ''}`}>
      <div className="row" style={{ gap: 12 }}>
        <button className="icon-btn" aria-label={active && player.playing ? `Pause ${t.title}` : `Play ${t.title}`} onClick={() => onPlay()}>
          {active ? <Icon name={player.playing ? 'pause' : 'play'} /> : <span className="mono faint">{i + 1}</span>}
        </button>
        <button className="col grow" style={{ gap: 0, textAlign: 'left', minWidth: 0 }} onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="ellipsis" style={{ fontWeight: 600, color: active ? 'var(--accent)' : undefined }}>{t.title}</span>
          <span className="faint ellipsis" style={{ fontSize: 'var(--fs-1)' }}>{describeAudio(version.audio)}{comments.length ? ` · ${comments.length} note${comments.length > 1 ? 's' : ''}` : ''}</span>
        </button>
        {view.link.showVersions && t.versions.length > 1 && (
          <select className="select" style={{ width: 'auto', minHeight: 32 }} value={version.id} onChange={(e) => onChoose(e.target.value)} aria-label={`Version of ${t.title}`}>
            {t.versions.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
        )}
        <span className="mono faint" style={{ fontSize: 12 }}>{formatTime(version.duration)}</span>
        {view.link.allowDownload && (
          <button className="icon-btn sm" aria-label={`Download ${t.title}`} onClick={async () => {
            try { const r = await api.post<{ url: string; filename: string }>(`${base}/download`, { versionId: version.id, listenerKey: localStorage.getItem('scape.listener') }, { headers, auth: false }); triggerDownload(absolute(r.url), r.filename); }
            catch (e) { toast(errorMessage(e), { tone: 'error' }); }
          }}><Icon name="download" size={18} /></button>
        )}
      </div>
      {(open || active) && (
        <div className="col" style={{ gap: 14, padding: '12px 0 4px 52px' }}>
          <Waveform peaks={version.peaks} duration={version.duration} versionId={version.id} height={64} trim={{ start: version.trimStart, end: version.trimEnd }}
            markers={comments.filter((c) => c.at !== null).map((c) => ({ id: c.id, at: c.at!, label: `${c.authorName}: ${c.body}` }))}
            onSeek={(s) => (active ? engine.seek(s) : onPlay(s))} onRegion={(a, b) => { if (!active) onPlay(a); engine.setLoop({ a, b, enabled: true }); }} onMarker={(m) => (active ? engine.seek(m.at) : onPlay(m.at))} label={`Seek in ${t.title}`} />
          {comments.length > 0 && (
            <ol>{comments.map((c) => (
              <li key={c.id} className="note">
                <Avatar name={c.authorName} size="sm" />
                <div className="col" style={{ gap: 2 }}>
                  <div className="row" style={{ gap: 8, fontSize: 'var(--fs-1)' }}><strong style={{ fontSize: 'var(--fs-2)' }}>{c.authorName}</strong>{c.at !== null && <button className="note-time" onClick={() => (active ? engine.seek(c.at!) : onPlay(c.at!))}>{formatTime(c.at)}</button>}<span className="faint">{formatRelative(c.createdAt)}</span></div>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{c.body}</p>
                </div>
              </li>
            ))}</ol>
          )}
          {view.link.allowComments && (
            <div className="composer">
              <textarea rows={1} placeholder={active ? 'Leave a note at the playhead…' : 'Leave a note for the artist…'} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Note"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (body.trim()) void post(); } }} />
              <button className="btn btn-primary btn-sm" disabled={!body.trim()} onClick={post}>Send</button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function SharePlayer() {
  const p = usePlayer();
  const pos = usePosition();
  if (!p.current) return null;
  return (
    <div className="share-player" role="region" aria-label="Player">
      <button className="play-btn" aria-label={p.playing ? 'Pause' : 'Play'} onClick={() => engine.toggle()}>{p.buffering && p.playing ? <span className="spinner" /> : <Icon name={p.playing ? 'pause' : 'play'} size={20} />}</button>
      <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
        <span className="ellipsis" style={{ fontWeight: 600, fontSize: 'var(--fs-2)' }}>{p.current.title} <span className="mono faint">{p.current.versionLabel}</span></span>
        <div className="progress" style={{ height: 3 }}><i style={{ width: `${p.duration ? (pos / p.duration) * 100 : 0}%` }} /></div>
      </div>
      <span className="mono faint" style={{ fontSize: 12 }}>{formatTime(pos)} / {formatTime(p.duration)}</span>
      <div style={{ width: 90 }} className="hide-narrow"><Range value={p.volume} min={0} max={1} step={0.01} onChange={(v) => engine.setVolume(v)} label="Volume" /></div>
      {p.error && <span className="danger-text" role="alert" style={{ fontSize: 'var(--fs-1)' }}>{p.error}</span>}
    </div>
  );
}

function ShareShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="share-page">
      <main className="page enter" style={{ paddingBottom: 140 }}>{children}</main>
      <footer className="share-foot"><Mark size={18} /><span className="faint">Shared privately with <span className="brand-word" style={{ fontSize: 18 }}>Scape</span>. Please don’t redistribute unreleased music.</span></footer>
    </div>
  );
}
