import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { compareBy, folderPath, formatTime, type SortKey, type Project } from '@aidenlive/scape-core';
import { Page } from '../App';
import { Icon } from '../components/Icon';
import { Artwork, Empty, MenuButton, Segmented, useConfirm, type MenuItem } from '../components/ui';
import { ProjectCard, useProjectMenu } from '../components/library';
import { currentVersion, projectTracks, store, useSession, useStore } from '../lib/store';
import { createFolder, createProject, trash, updateFolder, updateProject } from '../lib/mutate';
import { updateSettings } from '../lib/session';
import { formatRelative } from '../lib/format';

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'updated', label: 'Last updated' }, { value: 'created', label: 'Date added' }, { value: 'title', label: 'Title' },
  { value: 'artist', label: 'Artist' }, { value: 'releaseDate', label: 'Release date' }, { value: 'manual', label: 'Custom order' },
];

export function Library() {
  const { folderId = null } = useParams();
  const s = useSession();
  const me = s.user!;
  const navigate = useNavigate();
  const { prompt, confirm } = useConfirm();
  const lib = s.settings.library;
  const [filter, setFilter] = useState('');
  const folders = useStore(() => [...store.table('folders').values()].filter((f) => !f.deletedAt && f.ownerId === me.id));
  const folder = folderId ? folders.find((f) => f.id === folderId) : null;
  const sub = folders.filter((f) => f.parentId === folderId).sort((a, b) => a.name.localeCompare(b.name));
  const projects = useStore(() => [...store.table('projects').values()].filter((p) => !p.deletedAt && p.ownerId === me.id && p.folderId === folderId), [folderId]);
  const sorted = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return projects
      .filter((p) => !q || `${p.title} ${p.artist}`.toLowerCase().includes(q))
      .sort((a, b) => (a.pinned === b.pinned ? compareBy(lib.defaultSort, lib.sortDirection)(a as never, b as never) : a.pinned ? -1 : 1));
  }, [projects, filter, lib.defaultSort, lib.sortDirection]);
  const path = folder ? folderPath(folders, folder.id) : [];

  if (folderId && !folder) return <Page><Empty title="Folder not found" body="It may have been deleted." action={<Link className="btn" to="/library">Back to Library</Link>} /></Page>;

  const folderMenu: MenuItem[] = folder ? [
    { label: 'Rename…', icon: 'edit', onSelect: async () => { const n = await prompt({ title: 'Rename folder', input: { label: 'Name', value: folder.name }, confirm: 'Rename' }); if (n) await updateFolder(folder.id, { name: n }); } },
    { label: 'New subfolder…', icon: 'folder', onSelect: async () => { const n = await prompt({ title: 'New subfolder', input: { label: 'Name' }, confirm: 'Create' }); if (n) await createFolder(n, folder.id); } },
    { label: 'Move to top level', icon: 'chevron-up', disabled: !folder.parentId, onSelect: () => void updateFolder(folder.id, { parentId: null }) },
    { separator: true },
    { label: 'Delete folder', icon: 'trash', danger: true, onSelect: async () => {
      if (!(await confirm({ title: `Delete “${folder.name}”?`, body: 'Projects inside move back to your library. Nothing is deleted.', confirm: 'Delete folder', danger: true }))) return;
      for (const p of [...store.table('projects').values()].filter((p) => p.folderId === folder.id)) await updateProject(p.id, { folderId: folder.parentId });
      for (const f of folders.filter((f) => f.parentId === folder.id)) await updateFolder(f.id, { parentId: folder.parentId });
      await trash('folders', folder.id, { silent: true });
      navigate(folder.parentId ? `/folder/${folder.parentId}` : '/library');
    } },
  ] : [];

  return (
    <Page
      eyebrow={folder ? <nav aria-label="Breadcrumb" className="row gap-1"><Link to="/library">Library</Link>{path.slice(0, -1).map((f) => <span key={f.id} className="row gap-1"><Icon name="chevron-right" size={12} /><Link to={`/folder/${f.id}`}>{f.name}</Link></span>)}</nav> : `${projects.length} project${projects.length === 1 ? '' : 's'}`}
      title={folder ? folder.name : 'Library'}
      actions={<>
        {folder && <MenuButton items={folderMenu} label="Folder options" className="icon-btn" />}
        <button className="btn" onClick={async () => { const n = await prompt({ title: 'New folder', input: { label: 'Name' }, confirm: 'Create' }); if (n) await createFolder(n, folderId); }}><Icon name="folder" size={18} />New folder</button>
        <button className="btn btn-primary" onClick={async () => { const p = await createProject('Untitled project', { folderId }); navigate(`/project/${p.id}?rename=1`); }}><Icon name="plus" size={18} />New project</button>
      </>}
    >
      <div className="toolbar">
        <label className="search-field">
          <Icon name="search" size={16} />
          <input className="input-bare" placeholder="Filter projects" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter projects" />
        </label>
        <span className="grow" />
        <MenuButton label="Sort" className="btn btn-sm btn-ghost" items={[
          ...SORTS.map((o) => ({ label: o.label, checked: lib.defaultSort === o.value, onSelect: () => updateSettings('library', { defaultSort: o.value }) })),
          { separator: true },
          { label: 'Ascending', checked: lib.sortDirection === 'asc', onSelect: () => updateSettings('library', { sortDirection: 'asc' }) },
          { label: 'Descending', checked: lib.sortDirection === 'desc', onSelect: () => updateSettings('library', { sortDirection: 'desc' }) },
        ]}><Icon name="sort" size={16} />{SORTS.find((x) => x.value === lib.defaultSort)?.label}</MenuButton>
        <Segmented label="View" value={lib.defaultView} onChange={(v) => updateSettings('library', { defaultView: v })} options={[{ value: 'grid', label: <Icon name="grid" size={16} label="Grid" /> }, { value: 'list', label: <Icon name="rows" size={16} label="List" /> }]} />
      </div>

      {sub.length > 0 && (
        <div className="folder-strip">
          {sub.map((f) => (
            <Link key={f.id} to={`/folder/${f.id}`} className="folder-chip"
              onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-scape-project')) e.preventDefault(); }}
              onDrop={(e) => { const id = e.dataTransfer.getData('application/x-scape-project'); if (id) void updateProject(id, { folderId: f.id }); }}
            >
              <Icon name="folder" size={18} /><span className="ellipsis">{f.name}</span>
              <span className="faint mono">{[...store.table('projects').values()].filter((p) => p.folderId === f.id && !p.deletedAt).length}</span>
            </Link>
          ))}
        </div>
      )}

      {!sorted.length ? (
        <Empty icon="disc" title={filter ? 'No matches' : folder ? 'An empty folder' : 'No projects yet'} body={filter ? `Nothing matches “${filter}”.` : 'Drag audio files or whole folders anywhere on this page, or start an empty project.'}
          action={!filter && <button className="btn btn-primary" onClick={() => document.getElementById('global-upload')?.click()}><Icon name="upload" size={18} />Upload</button>}
        />
      ) : lib.defaultView === 'grid' ? (
        <div className="grid">{sorted.map((p) => <ProjectCard key={p.id} project={p} />)}</div>
      ) : (
        <div className="panel">{sorted.map((p) => <ProjectListRow key={p.id} project={p} />)}</div>
      )}
    </Page>
  );
}

function ProjectListRow({ project }: { project: Project }) {
  const tracks = useStore(() => projectTracks(project.id), [project.id]);
  const duration = tracks.reduce((s, t) => s + (currentVersion(t.id)?.audio.duration ?? 0), 0);
  const menu = useProjectMenu(project);
  return (
    <div className="list-row">
      <Link to={`/project/${project.id}`} className="row grow" style={{ gap: 14, minWidth: 0 }}>
        <Artwork blobId={project.artworkBlobId} seed={project.id} color={project.color} size={44} />
        <span className="col grow" style={{ gap: 0, minWidth: 0 }}>
          <span className="ellipsis" style={{ fontWeight: 600 }}>{project.title}</span>
          <span className="faint ellipsis" style={{ fontSize: 'var(--fs-1)' }}>{project.artist || '—'}</span>
        </span>
      </Link>
      <span className="faint mono hide-narrow" style={{ fontSize: 12, width: 90 }}>{tracks.length} tracks</span>
      <span className="faint mono hide-narrow" style={{ fontSize: 12, width: 70, textAlign: 'right' }}>{formatTime(duration)}</span>
      <span className="faint hide-narrow" style={{ fontSize: 'var(--fs-1)', width: 110, textAlign: 'right' }}>{formatRelative(project.updatedAt)}</span>
      <MenuButton items={menu} label={`More for ${project.title}`} className="icon-btn sm" />
    </div>
  );
}
