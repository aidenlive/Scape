import { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { compareBy } from '@aidenlive/scape-core';
import { Icon, Mark, type IconName } from '../components/Icon';
import { Avatar, MenuButton, useConfirm } from '../components/ui';
import { store, useSession, useStore } from '../lib/store';
import { addToCollection, createCollection, createFolder, createProject, updateProject } from '../lib/mutate';
import { DRAG_TRACKS } from '../components/library';
import { toast } from '../lib/toast';
import { signOut } from '../lib/session';
import { useNotificationCount } from './notifications';
import { formatRelative } from '../lib/format';
import { platform } from '../lib/platform';

export function Sidebar({ open, onClose, onSearch }: { open: boolean; onClose: () => void; onSearch: () => void }) {
  const s = useSession();
  const me = s.user!;
  const navigate = useNavigate();
  const { prompt } = useConfirm();
  const unread = useNotificationCount();
  const location = useLocation();
  const folders = useStore(() => [...store.table('folders').values()].filter((f) => !f.deletedAt && f.ownerId === me.id).sort(compareBy('title', 'asc') as never));
  const collections = useStore(() => [...store.table('collections').values()].filter((c) => !c.deletedAt && c.ownerId === me.id).sort((a, b) => a.position - b.position));
  const sharedCount = useStore(() => [...store.table('projects').values()].filter((p) => !p.deletedAt && p.ownerId !== me.id).length);
  const invites = useStore(() => [...store.table('members').values()].filter((m) => m.userId === me.id && m.status === 'pending' && !m.deletedAt).length);
  const [dropFolder, setDropFolder] = useState<string | null>(null);

  const link = (to: string, icon: IconName, label: string, count?: number | string, end = true) => (
    <NavLink to={to} end={end} className="nav-link" onClick={onClose}>
      <Icon name={icon} size={18} /> <span className="ellipsis">{label}</span>
      {count ? <span className="count">{count}</span> : null}
    </NavLink>
  );

  const newProject = async () => {
    const p = await createProject('Untitled project');
    navigate(`/project/${p.id}?rename=1`);
  };

  return (
    <nav className={`sidebar scroll${open ? ' open' : ''}`} aria-label="Primary">
      <div className="brand">
        <Mark size={26} />
        <span className="brand-word">Scape</span>
        <span className="grow" />
        <button className="icon-btn sm" onClick={onSearch} aria-label={`Search (${platform.modKey}K)`} title={`Search  ${platform.modKey}K`}><Icon name="search" size={18} /></button>
      </div>

      {link('/', 'home', 'Home')}
      {link('/library', 'disc', 'Library', undefined, false)}
      {link('/shared', 'users', 'Shared with me', sharedCount || undefined)}
      {invites > 0 && link('/invites', 'inbox', 'Invitations', invites)}
      {link('/activity', 'bell', 'Activity', unread || undefined)}
      {link('/shares', 'link', 'Share links')}
      {link('/studio', 'mic', 'Studio', undefined, false)}

      <div className="nav-section">
        <div className="nav-section-head">
          <span className="eyebrow">Folders</span>
          <button className="icon-btn sm" aria-label="New folder" onClick={async () => { const n = await prompt({ title: 'New folder', input: { label: 'Name', placeholder: 'Folder name' }, confirm: 'Create' }); if (n) { const f = await createFolder(n); navigate(`/folder/${f.id}`); } }}><Icon name="plus" size={16} /></button>
        </div>
        {folders.filter((f) => !f.parentId).map((f) => (
          <div key={f.id}>
            <NavLink
              to={`/folder/${f.id}`} className={`nav-link${dropFolder === f.id ? ' drop-target' : ''}`} onClick={onClose}
              onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-scape-project')) { e.preventDefault(); setDropFolder(f.id); } }}
              onDragLeave={() => setDropFolder(null)}
              onDrop={(e) => { const id = e.dataTransfer.getData('application/x-scape-project'); setDropFolder(null); if (id) void updateProject(id, { folderId: f.id }); }}
            >
              <Icon name="folder" size={18} /><span className="ellipsis grow">{f.name}</span>
            </NavLink>
            {location.pathname.startsWith('/folder/') && folders.filter((c) => c.parentId === f.id).map((c) => (
              <NavLink key={c.id} to={`/folder/${c.id}`} className="nav-link nav-sub" onClick={onClose}><Icon name="folder" size={16} /><span className="ellipsis">{c.name}</span></NavLink>
            ))}
          </div>
        ))}
        {!folders.length && <p className="faint" style={{ fontSize: 'var(--fs-1)', padding: '2px 10px' }}>Group projects into folders.</p>}
      </div>

      <div className="nav-section">
        <div className="nav-section-head">
          <span className="eyebrow">Collections</span>
          <MenuButton label="New collection or playlist" icon="plus" className="icon-btn sm" items={[
            { label: 'New playlist', icon: 'playlist', onSelect: async () => { const c = await createCollection('Untitled playlist', 'playlist'); navigate(`/collection/${c.id}?rename=1`); } },
            { label: 'New collection', icon: 'stack', onSelect: async () => { const c = await createCollection('Untitled collection', 'collection'); navigate(`/collection/${c.id}?rename=1`); } },
          ]} />
        </div>
        {collections.map((c) => (
          <NavLink key={c.id} to={`/collection/${c.id}`} className={`nav-link${dropFolder === c.id ? ' drop-target' : ''}`} onClick={onClose}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TRACKS)) { e.preventDefault(); setDropFolder(c.id); } }}
            onDragLeave={() => setDropFolder(null)}
            onDrop={async (e) => { setDropFolder(null); const raw = e.dataTransfer.getData(DRAG_TRACKS); if (!raw) return; e.preventDefault(); const n = await addToCollection(c.id, JSON.parse(raw)); toast(n ? `Added ${n} to ${c.title}` : 'Already there', { tone: 'success' }); }}
          >
            <Icon name={c.kind === 'playlist' ? 'playlist' : 'stack'} size={18} /><span className="ellipsis">{c.title}</span>
          </NavLink>
        ))}
        {!collections.length && <p className="faint" style={{ fontSize: 'var(--fs-1)', padding: '2px 10px' }}>Sequence tracks across projects.</p>}
      </div>

      <div className="sidebar-foot">
        <button className="btn btn-primary btn-block" onClick={() => document.getElementById('global-upload')?.click()}><Icon name="upload" size={18} />Upload</button>
        <button className="btn btn-block btn-ghost" onClick={newProject}><Icon name="plus" size={18} />New project</button>
        <SyncPill />
        <div className="row" style={{ padding: '4px 6px' }}>
          <Avatar name={me.name} blobId={me.avatarBlobId} size="sm" />
          <span className="grow ellipsis" style={{ fontSize: 'var(--fs-2)', fontWeight: 550 }}>{me.name}</span>
          <MenuButton label="Account" className="icon-btn sm" items={[
            { label: 'Settings', icon: 'settings', shortcut: `${platform.modKey},`, onSelect: () => navigate('/settings') },
            { label: 'Trash', icon: 'trash', onSelect: () => navigate('/trash') },
            ...(me.isAdmin ? [{ label: 'Server admin', icon: 'server' as const, onSelect: () => navigate('/settings/admin') }] : []),
            { separator: true },
            { label: 'Sign out', icon: 'logout', onSelect: () => void signOut() },
          ]} />
        </div>
      </div>
    </nav>
  );
}

function SyncPill() {
  const s = useSession();
  const label = !s.online ? 'Offline — changes saved on this device' : s.syncing ? 'Syncing…' : s.pendingOps ? `${s.pendingOps} change${s.pendingOps > 1 ? 's' : ''} waiting` : s.lastSync ? `Synced ${formatRelative(s.lastSync)}` : 'Connected';
  return (
    <div className="sync-pill" role="status" aria-live="polite">
      {!s.online ? <Icon name="cloud-off" size={15} /> : s.syncing ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <span className="dot" style={{ background: s.pendingOps ? 'var(--warning)' : 'var(--success)' }} />}
      <span className="ellipsis">{label}</span>
    </div>
  );
}
