import { Page } from '../App';
import { Icon, type IconName } from '../components/Icon';
import { Empty, useConfirm } from '../components/ui';
import { store, useSession, useStore } from '../lib/store';
import { emptyTrash, purge, restore } from '../lib/mutate';
import { formatRelative } from '../lib/format';
import { toast, errorMessage } from '../lib/toast';

type T = 'projects' | 'tracks' | 'versions' | 'collections' | 'folders';

export function TrashScreen() {
  const s = useSession();
  const me = s.user!;
  const { confirm } = useConfirm();
  const days = s.settings.library.trashRetentionDays;
  const items = useStore(() => {
    const out: { table: T; id: string; title: string; sub: string; deletedAt: number; icon: IconName }[] = [];
    for (const p of store.table('projects').values()) if (p.deletedAt && p.ownerId === me.id) out.push({ table: 'projects', id: p.id, title: p.title, sub: 'Project', deletedAt: p.deletedAt, icon: 'disc' });
    for (const t of store.table('tracks').values()) {
      const p = store.get('projects', t.projectId);
      if (t.deletedAt && !p?.deletedAt && (t.ownerId === me.id || p?.ownerId === me.id)) out.push({ table: 'tracks', id: t.id, title: t.title, sub: `Track · ${p?.title ?? ''}`, deletedAt: t.deletedAt, icon: 'wave' });
    }
    for (const v of store.table('versions').values()) {
      const t = store.get('tracks', v.trackId);
      if (v.deletedAt && t && !t.deletedAt && v.ownerId === me.id) out.push({ table: 'versions', id: v.id, title: `${t.title} — ${v.label}`, sub: 'Version', deletedAt: v.deletedAt, icon: 'layers' });
    }
    for (const c of store.table('collections').values()) if (c.deletedAt && c.ownerId === me.id) out.push({ table: 'collections', id: c.id, title: c.title, sub: c.kind === 'playlist' ? 'Playlist' : 'Collection', deletedAt: c.deletedAt, icon: 'playlist' });
    for (const f of store.table('folders').values()) if (f.deletedAt && f.ownerId === me.id) out.push({ table: 'folders', id: f.id, title: f.name, sub: 'Folder', deletedAt: f.deletedAt, icon: 'folder' });
    return out.sort((a, b) => b.deletedAt - a.deletedAt);
  });
  return (
    <Page title="Trash" eyebrow={days > 0 ? `Items are deleted forever after ${days} days` : 'Kept until you empty it'}
      actions={items.length > 0 && <button className="btn btn-danger" disabled={!s.online} onClick={async () => {
        if (!(await confirm({ title: 'Empty Trash?', body: 'Everything here, including audio files, is permanently deleted from the server. This cannot be undone.', confirm: 'Delete forever', danger: true }))) return;
        try { const n = await emptyTrash(); toast(`Deleted ${n} item${n === 1 ? '' : 's'} forever`); } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
      }}>Empty Trash</button>}>
      {!items.length ? <Empty icon="trash" title="Trash is empty" /> : (
        <div className="panel">
          {items.map((i) => (
            <div key={i.table + i.id} className="list-row">
              <Icon name={i.icon} />
              <span className="col grow" style={{ gap: 0, minWidth: 0 }}><span className="ellipsis" style={{ fontWeight: 550 }}>{i.title}</span><span className="faint" style={{ fontSize: 'var(--fs-1)' }}>{i.sub} · deleted {formatRelative(i.deletedAt)}</span></span>
              <button className="btn btn-sm" onClick={() => { void restore(i.table, i.id); toast(`Restored ${i.title}`, { tone: 'success' }); }}><Icon name="restore" size={14} />Restore</button>
              <button className="btn btn-sm btn-ghost" disabled={!s.online} onClick={async () => {
                if (!(await confirm({ title: `Delete “${i.title}” forever?`, confirm: 'Delete forever', danger: true }))) return;
                try { await purge(i.table, i.id); } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
              }}>Delete</button>
            </div>
          ))}
        </div>
      )}
    </Page>
  );
}
