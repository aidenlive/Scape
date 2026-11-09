import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { can, COVER_COLORS, formatTime, ROLE_LABELS, type Member, type Role } from '@aidenlive/scape-core';
import { coverVar } from '../lib/tokens';
import { Page } from '../App';
import { Icon } from '../components/Icon';
import { Artwork, Avatar, Dialog, Empty, MenuButton, Switch, Tabs, useConfirm } from '../components/ui';
import { TrackList, offlineProject } from '../components/library';
import { currentVersion, projectTracks, roleFor, store, useSession, useStore } from '../lib/store';
import { createTrack, reorder, restore, updateProject } from '../lib/mutate';
import { playTracks } from '../lib/playback';
import { engine } from '../audio/engine';
import { api, absolute } from '../lib/api';
import { pickFile, uploadArtwork } from '../lib/images';
import { toast, errorMessage } from '../lib/toast';
import { formatDate, formatDuration, plural } from '../lib/format';
import { AnalyticsPanel } from './Activity';
import { triggerDownload } from '../lib/playback';

export function ProjectScreen() {
  const { id = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const s = useSession();
  const project = useStore(() => store.get('projects', id), [id]);
  const tracks = useStore(() => projectTracks(id), [id]);
  const role = useStore(() => roleFor(id), [id]);
  const [tab, setTab] = useState<'tracks' | 'people' | 'activity' | 'about'>('tracks');
  const [membersOpen, setMembersOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (search.get('rename') && titleRef.current) {
      const el = titleRef.current;
      el.focus();
      const r = document.createRange();
      r.selectNodeContents(el);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(r);
      search.delete('rename');
      setSearch(search, { replace: true });
    }
  }, [search, setSearch, project?.id]);

  if (!project) return <Page><Empty title="Project not found" body="It may have been deleted, or you no longer have access." action={<Link className="btn" to="/library">Back to Library</Link>} /></Page>;
  const editable = can(role, 'edit');
  const totalDuration = tracks.reduce((sum, t) => sum + (currentVersion(t.id)?.audio.duration ?? 0), 0);
  const ctx = { type: 'project', id: project.id, title: project.title };
  const playing = engine.state.current?.context?.id === project.id && engine.state.playing;

  if (project.deletedAt) {
    return <Page><Empty icon="trash" title="This project is in the Trash" action={role === 'owner' && <button className="btn btn-primary" onClick={() => void restore('projects', project.id)}><Icon name="restore" size={18} />Restore</button>} /></Page>;
  }

  const setArtwork = async () => {
    const f = await pickFile('image/*');
    if (!f) return;
    try {
      const blobId = await uploadArtwork(f);
      await updateProject(project.id, { artworkBlobId: blobId });
    } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };

  return (
    <Page>
      <header className="hero" style={{ ['--project-color' as string]: project.color }}>
        <div className="hero-art">
          <Artwork blobId={project.artworkBlobId} seed={project.id} color={project.color} />
          {editable && (
            <button className="hero-art-edit btn btn-sm" onClick={setArtwork}><Icon name="image" size={16} />{project.artworkBlobId ? 'Change' : 'Add'} artwork</button>
          )}
        </div>
        <div className="hero-meta">
          <span className="eyebrow">{project.ownerId === s.user?.id ? 'Project' : `Shared by ${store.userName(project.ownerId)} · ${ROLE_LABELS[role ?? 'viewer'].label}`}</span>
          <h1
            ref={titleRef} className="hero-title" contentEditable={editable} suppressContentEditableWarning spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLElement).blur(); } if (e.key === 'Escape') { (e.target as HTMLElement).textContent = project.title; (e.target as HTMLElement).blur(); } }}
            onBlur={(e) => { const t = e.currentTarget.textContent?.trim(); if (t && t !== project.title) void updateProject(project.id, { title: t }); else e.currentTarget.textContent = project.title; }}
            aria-label="Project title"
          >{project.title}</h1>
          <div className="row wrap muted" style={{ gap: 14, fontSize: 'var(--fs-2)' }}>
            {project.artist && <span style={{ color: 'var(--text)', fontWeight: 550 }}>{project.artist}</span>}
            <span>{plural(tracks.length, 'track')}</span>
            {totalDuration > 0 && <span>{formatDuration(totalDuration)}</span>}
            {project.releaseDate && <span><Icon name="flag" size={13} style={{ display: 'inline', verticalAlign: -2 }} /> {formatDate(project.releaseDate)}</span>}
          </div>
          <div className="hero-actions collapse">
            <button className="play-btn accent xl" disabled={!tracks.length} aria-label={playing ? 'Pause' : `Play ${project.title}`} onClick={() => (playing ? engine.pause() : tracks.length && void playTracks(tracks.map((t) => t.id), tracks[0].id, ctx))}>
              <Icon name={playing ? 'pause' : 'play'} size={28} />
            </button>
            <button className="icon-btn lg" aria-label="Shuffle" disabled={!tracks.length} onClick={() => { engine.setShuffle(true); void playTracks(tracks.map((t) => t.id), tracks[Math.floor(Math.random() * tracks.length)].id, ctx); }}><Icon name="shuffle" /></button>
            {can(role, 'upload') && <button className="btn" onClick={() => document.getElementById('global-upload')?.click()}><Icon name="plus" size={18} /><span className="btn-label">Add audio</span></button>}
            {can(role, 'share') && <button className="btn" onClick={() => window.dispatchEvent(new CustomEvent('scape:share', { detail: { targetType: 'project', targetId: project.id } }))}><Icon name="share" size={18} /><span className="btn-label">Share</span></button>}
            <MembersStack projectId={project.id} onClick={() => setMembersOpen(true)} />
            <MenuButton label="More project actions" className="icon-btn lg" items={[
              { label: 'New empty track', icon: 'plus', disabled: !can(role, 'upload'), onSelect: async () => { const t = await createTrack(project.id, 'Untitled'); navigate(`/track/${t.id}?rename=1`); } },
              { label: 'Record into this project', icon: 'mic', disabled: !can(role, 'upload'), onSelect: () => navigate(`/studio?quick=1&project=${project.id}`) },
              { label: 'Make available offline', icon: 'arrow-down-circle', onSelect: () => void offlineProject(project.id) },
              { label: 'Export as ZIP…', icon: 'download', disabled: !can(role, 'download'), onSelect: () => setExportOpen(true) },
              { label: 'People & permissions', icon: 'users', onSelect: () => setMembersOpen(true) },
              { label: 'Edit details', icon: 'edit', disabled: !editable, onSelect: () => setTab('about') },
            ]} />
          </div>
        </div>
      </header>

      <Tabs label="Project sections" value={tab} onChange={setTab} tabs={[
        { value: 'tracks', label: 'Tracks', count: tracks.length },
        { value: 'about', label: 'Details' },
        { value: 'people', label: 'People' },
        ...(editable ? [{ value: 'activity' as const, label: 'Analytics' }] : []),
      ]} />

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'tracks' && (
          <TrackList
            tracks={tracks} context={ctx} reorderable={editable} onReorder={(ids) => void reorder('tracks', ids)}
            emptyState={<Empty icon="upload" title="Drop audio here" body="Drag files onto this page to add tracks. Files with matching names become new versions of the same track." action={can(role, 'upload') && <button className="btn btn-primary" onClick={() => document.getElementById('global-upload')?.click()}><Icon name="upload" size={18} />Choose files</button>} />}
          />
        )}
        {tab === 'about' && <ProjectDetails projectId={project.id} editable={editable} />}
        {tab === 'people' && <PeoplePanel projectId={project.id} />}
        {tab === 'activity' && <AnalyticsPanel projectId={project.id} />}
      </div>

      <Dialog open={membersOpen} onClose={() => setMembersOpen(false)} title="People"><div className="dialog-body"><PeoplePanel projectId={project.id} /></div></Dialog>
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} projectId={project.id} />
    </Page>
  );
}

function ProjectDetails({ projectId, editable }: { projectId: string; editable: boolean }) {
  const p = useStore(() => store.get('projects', projectId)!, [projectId]);
  const [artist, setArtist] = useState(p.artist);
  const [desc, setDesc] = useState(p.description);
  useEffect(() => { setArtist(p.artist); setDesc(p.description); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="details-grid">
      <div className="field">
        <label htmlFor="p-artist">Artist</label>
        <input id="p-artist" className="input" value={artist} disabled={!editable} onChange={(e) => setArtist(e.target.value)} onBlur={() => artist !== p.artist && void updateProject(p.id, { artist })} placeholder="Who is this by?" />
      </div>
      <div className="field">
        <label htmlFor="p-release">Target release date</label>
        <input id="p-release" className="input" type="date" disabled={!editable} value={p.releaseDate ? new Date(p.releaseDate).toISOString().slice(0, 10) : ''} onChange={(e) => void updateProject(p.id, { releaseDate: e.target.value ? new Date(e.target.value + 'T12:00:00').getTime() : null })} />
      </div>
      <div className="field" style={{ gridColumn: '1 / -1' }}>
        <label htmlFor="p-desc">Notes</label>
        <textarea id="p-desc" className="textarea" rows={6} value={desc} disabled={!editable} onChange={(e) => setDesc(e.target.value)} onBlur={() => desc !== p.description && void updateProject(p.id, { description: desc })} placeholder="Concept, credits, mix notes, deadlines…" />
      </div>
      <div className="field" style={{ gridColumn: '1 / -1' }}>
        <span className="label">Cover colour</span>
        <div className="row wrap" role="radiogroup" aria-label="Cover colour">
          {COVER_COLORS.map((c) => (
            <button key={c} role="radio" aria-checked={p.color === c} aria-label={c} disabled={!editable} onClick={() => void updateProject(p.id, { color: c })}
              style={{ width: 32, height: 32, borderRadius: '50%', background: coverVar(c), boxShadow: p.color === c ? '0 0 0 2px var(--bg), 0 0 0 4px var(--text)' : 'inset 0 0 0 1px var(--line-strong)' }} />
          ))}
          {p.artworkBlobId && editable && <button className="btn btn-sm btn-ghost" onClick={() => void updateProject(p.id, { artworkBlobId: null })}>Remove artwork</button>}
        </div>
      </div>
    </div>
  );
}

function MembersStack({ projectId, onClick }: { projectId: string; onClick: () => void }) {
  const members = useStore(() => [...store.table('members').values()].filter((m) => m.projectId === projectId && !m.deletedAt), [projectId]);
  const p = store.get('projects', projectId)!;
  if (!members.length) return null;
  return (
    <button className="avatar-stack" onClick={onClick} aria-label={`${members.length + 1} people have access`}>
      <Avatar name={store.userName(p.ownerId)} size="sm" />
      {members.slice(0, 3).map((m) => <Avatar key={m.id} name={m.userId ? store.userName(m.userId) : m.email} size="sm" />)}
      {members.length > 3 && <span className="mono faint" style={{ fontSize: 11, marginLeft: 6 }}>+{members.length - 3}</span>}
    </button>
  );
}

export function PeoplePanel({ projectId }: { projectId: string }) {
  const p = useStore(() => store.get('projects', projectId)!, [projectId]);
  const members = useStore(() => [...store.table('members').values()].filter((m) => m.projectId === projectId && !m.deletedAt), [projectId]);
  const role = roleFor(projectId);
  const me = store.session().user!;
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Member['role']>('commenter');
  const [busy, setBusy] = useState(false);
  const { confirm } = useConfirm();
  const manage = can(role, 'manageMembers');
  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post<{ registered: boolean }>('/api/members', { projectId, email, role: inviteRole });
      toast(r.registered ? `Invited ${email}` : `Invitation saved — ${email} can join by creating an account with this email.`, { tone: 'success' });
      setEmail('');
    } catch (err) { toast(errorMessage(err), { tone: 'error' }); }
    setBusy(false);
  };
  return (
    <div className="col gap-4">
      {(manage || role === 'editor') && (
        <form className="row wrap" onSubmit={invite} aria-label="Invite someone">
          <input className="input grow" type="email" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="Email address" style={{ minWidth: 200 }} />
          <select className="select" style={{ width: 'auto' }} value={inviteRole} onChange={(e) => setInviteRole(e.target.value as Member['role'])} aria-label="Role">
            {(['editor', 'commenter', 'viewer'] as const).filter((r) => manage || r !== 'editor').map((r) => <option key={r} value={r}>{ROLE_LABELS[r].label}</option>)}
          </select>
          <button className="btn btn-primary" disabled={busy || !email}>Invite</button>
        </form>
      )}
      <div className="panel">
        <div className="list-row">
          <Avatar name={store.userName(p.ownerId)} />
          <span className="col grow" style={{ gap: 0 }}><span style={{ fontWeight: 550 }}>{store.userName(p.ownerId)}{p.ownerId === me.id ? ' (you)' : ''}</span><span className="faint" style={{ fontSize: 'var(--fs-1)' }}>{ROLE_LABELS.owner.description}</span></span>
          <span className="badge">Owner</span>
        </div>
        {members.map((m) => (
          <div key={m.id} className="list-row">
            <Avatar name={m.userId ? store.userName(m.userId) : m.email} />
            <span className="col grow" style={{ gap: 0, minWidth: 0 }}>
              <span className="ellipsis" style={{ fontWeight: 550 }}>{m.userId ? store.userName(m.userId) : m.email}{m.userId === me.id ? ' (you)' : ''}</span>
              <span className="faint ellipsis" style={{ fontSize: 'var(--fs-1)' }}>{m.email}{m.status === 'pending' ? ' · invitation pending' : ''}</span>
            </span>
            {manage ? (
              <select className="select" style={{ width: 'auto', minHeight: 32 }} value={m.role} aria-label={`Role for ${m.email}`} onChange={(e) => void api.patch(`/api/members/${m.id}`, { role: e.target.value as Role }).catch((err) => toast(errorMessage(err), { tone: 'error' }))}>
                {(['editor', 'commenter', 'viewer'] as const).map((r) => <option key={r} value={r}>{ROLE_LABELS[r].label}</option>)}
              </select>
            ) : <span className="badge">{ROLE_LABELS[m.role].label}</span>}
            {(manage || m.userId === me.id) && (
              <button className="icon-btn sm" aria-label={m.userId === me.id ? 'Leave project' : `Remove ${m.email}`} onClick={async () => {
                if (!(await confirm({ title: m.userId === me.id ? 'Leave this project?' : `Remove ${m.email}?`, body: 'They will lose access immediately, including offline copies on their devices.', confirm: m.userId === me.id ? 'Leave' : 'Remove', danger: true }))) return;
                await api.del(`/api/members/${m.id}`).catch((err) => toast(errorMessage(err), { tone: 'error' }));
              }}><Icon name="close" size={16} /></button>
            )}
          </div>
        ))}
      </div>
      <p className="faint" style={{ fontSize: 'var(--fs-1)' }}>Listeners can only play. Commenters can play, download and leave timestamped notes. Editors can also upload versions, edit details and create share links.</p>
    </div>
  );
}

function ExportDialog({ open, onClose, projectId }: { open: boolean; onClose: () => void; projectId: string }) {
  const [all, setAll] = useState(false);
  const [stems, setStems] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = store.get('projects', projectId);
  return (
    <Dialog open={open} onClose={onClose} title="Export project" footer={<>
      <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" disabled={busy} onClick={async () => {
        setBusy(true);
        try {
          const r = await api.post<{ url: string }>('/api/export-url', { projectId, allVersions: all, includeStems: stems });
          triggerDownload(absolute(r.url), `${p?.title ?? 'Scape'}.zip`);
          onClose();
        } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
        setBusy(false);
      }}><Icon name="download" size={18} />Download ZIP</button>
    </>}>
      <div className="dialog-body">
        <p className="muted">A ZIP with the current version of every track as the original file, artwork, track notes with timestamps, and a machine-readable <span className="mono">scape.json</span>.</p>
        <div className="panel">
          <label className="setting"><span className="setting-text"><span className="setting-title">Include every version</span><span className="setting-desc">Adds a Versions folder with all uploads.</span></span><Switch checked={all} onChange={setAll} label="Include every version" /></label>
          <label className="setting"><span className="setting-text"><span className="setting-title">Include stems</span><span className="setting-desc">Adds separated stems as FLAC.</span></span><Switch checked={stems} onChange={setStems} label="Include stems" /></label>
        </div>
        <p className="faint mono" style={{ fontSize: 11 }}>{formatTime(projectTracks(projectId).reduce((s, t) => s + (currentVersion(t.id)?.audio.duration ?? 0), 0))} of audio</p>
      </div>
    </Dialog>
  );
}
