import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ShareLink } from '@aidenlive/scape-core';
import { Page } from '../App';
import { Icon } from '../components/Icon';
import { Artwork, Empty, MenuButton, Segmented, useConfirm } from '../components/ui';
import { api } from '../lib/api';
import { store, useSession, useStore } from '../lib/store';
import { toast, errorMessage } from '../lib/toast';
import { formatDate, formatRelative } from '../lib/format';
import { ShareDialog, shareUrl, CopyButton } from './ShareDialog';
import { AnalyticsPanel } from './Activity';

export function SharesScreen() {
  const { id } = useParams();
  const me = useSession().user!;
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'active' | 'off' | 'all'>('active');
  const [edit, setEdit] = useState<ShareLink | null>(null);
  const { confirm } = useConfirm();
  const links = useStore(() => [...store.table('shareLinks').values()].filter((l) => !l.deletedAt && l.ownerId === me.id).sort((a, b) => b.createdAt - a.createdAt));
  const isOff = (l: ShareLink) => l.revoked || (!!l.expiresAt && l.expiresAt < Date.now());
  const list = links.filter((l) => filter === 'all' || (filter === 'active' ? !isOff(l) : isOff(l)));
  const selected = id ? links.find((l) => l.id === id) : undefined;

  if (selected) {
    const t = target(selected);
    return (
      <Page eyebrow={<Link to="/shares" className="row gap-1"><Icon name="chevron-left" size={12} />Share links</Link>} title={selected.title}
        actions={<><CopyButton text={shareUrl(selected.token)} label="Copy link" /><button className="btn" onClick={() => setEdit(selected)}><Icon name="settings" size={16} />Settings</button></>}>
        <div className="row wrap" style={{ gap: 10, marginBottom: 24 }}>
          {t && <Link to={t.href} className="chip"><Icon name={t.icon} size={14} />{t.title}</Link>}
          <span className={`badge${isOff(selected) ? '' : ' success'}`}>{selected.revoked ? 'Off' : isOff(selected) ? 'Expired' : 'Active'}</span>
          {selected.hasPassword && <span className="badge"><Icon name="lock" size={11} />Password</span>}
          <span className="badge">{selected.allowDownload ? 'Downloads on' : 'Stream only'}</span>
          {selected.expiresAt && <span className="badge">Expires {formatDate(selected.expiresAt)}</span>}
        </div>
        <AnalyticsPanel linkId={selected.id} />
        {edit && <ShareDialog open targetType={edit.targetType} targetId={edit.targetId} linkId={edit.id} onClose={() => setEdit(null)} />}
      </Page>
    );
  }

  return (
    <Page title="Share links" eyebrow={`${links.filter((l) => !isOff(l)).length} active`}>
      <div className="toolbar"><Segmented label="Filter" value={filter} onChange={setFilter} options={[{ value: 'active', label: 'Active' }, { value: 'off', label: 'Off & expired' }, { value: 'all', label: 'All' }]} /></div>
      {!list.length ? (
        <Empty icon="link" title="No share links" body="Share a project, track or playlist from its menu. Each link has its own permissions and listening stats." />
      ) : (
        <div className="panel">
          {list.map((l) => {
            const t = target(l);
            return (
              <div key={l.id} className="list-row">
                {t?.art ? <Artwork blobId={t.art.blobId} seed={t.art.seed} color={t.art.color} size={40} /> : <Icon name="link" />}
                <Link to={`/shares/${l.id}`} className="col grow" style={{ gap: 0, minWidth: 0 }}>
                  <span className="ellipsis" style={{ fontWeight: 600 }}>{l.title}{l.hasPassword && <Icon name="lock" size={12} style={{ display: 'inline', marginLeft: 6 }} />}</span>
                  <span className="faint ellipsis" style={{ fontSize: 'var(--fs-1)' }}>{t?.title ?? 'Deleted'} · created {formatRelative(l.createdAt)} · {l.playCount} play{l.playCount === 1 ? '' : 's'}</span>
                </Link>
                <span className={`badge${isOff(l) ? '' : ' success'} hide-narrow`}>{l.revoked ? 'Off' : isOff(l) ? 'Expired' : 'Active'}</span>
                <CopyButton text={shareUrl(l.token)} />
                <MenuButton label={`Options for ${l.title}`} className="icon-btn sm" items={[
                  { label: 'Listening stats', icon: 'activity', onSelect: () => navigate(`/shares/${l.id}`) },
                  { label: 'Settings', icon: 'settings', onSelect: () => setEdit(l) },
                  { label: 'Open link', icon: 'external', onSelect: () => window.open(shareUrl(l.token), '_blank', 'noopener') },
                  { label: l.revoked ? 'Turn on' : 'Turn off', icon: l.revoked ? 'eye' : 'eye-off', onSelect: () => void api.patch<{ link: ShareLink }>(`/api/shares/${l.id}`, { revoked: !l.revoked }).then((r) => store.put('shareLinks', r.link)).catch((e) => toast(errorMessage(e), { tone: 'error' })) },
                  { separator: true },
                  { label: 'Delete', icon: 'trash', danger: true, onSelect: async () => { if (await confirm({ title: `Delete “${l.title}”?`, body: 'The link stops working and its stats are kept in your totals.', confirm: 'Delete', danger: true })) { await api.del(`/api/shares/${l.id}`).catch((e) => toast(errorMessage(e), { tone: 'error' })); store.remove('shareLinks', l.id); } } },
                ]} />
              </div>
            );
          })}
        </div>
      )}
      {edit && <ShareDialog open targetType={edit.targetType} targetId={edit.targetId} linkId={edit.id} onClose={() => setEdit(null)} />}
    </Page>
  );
}

function target(l: ShareLink) {
  if (l.targetType === 'project') { const p = store.get('projects', l.targetId); return p && { title: p.title, href: `/project/${p.id}`, icon: 'disc' as const, art: { blobId: p.artworkBlobId, seed: p.id, color: p.color } }; }
  if (l.targetType === 'track') { const t = store.get('tracks', l.targetId); const p = t && store.get('projects', t.projectId); return t && { title: t.title, href: `/track/${t.id}`, icon: 'wave' as const, art: { blobId: t.artworkBlobId ?? p?.artworkBlobId ?? null, seed: p?.id ?? t.id, color: p?.color } }; }
  const c = store.get('collections', l.targetId);
  return c && { title: c.title, href: `/collection/${c.id}`, icon: 'playlist' as const, art: { blobId: c.artworkBlobId, seed: c.id, color: c.color } };
}
