import { formatBytes } from '@aidenlive/scape-core';
import { Icon } from '../components/Icon';
import { cancelUpload, useUploads } from '../lib/uploads';
import { useSession } from '../lib/store';

export function UploadTray() {
  const ups = useUploads();
  const s = useSession();
  if (!ups.length) return null;
  const active = ups.filter((u) => u.status !== 'done');
  return (
    <section className="upload-tray panel" aria-label="Uploads" style={{ boxShadow: 'var(--shadow-2)' }}>
      <div className="row" style={{ padding: '6px 10px' }}>
        <span className="eyebrow grow">{active.length ? `Uploading ${active.length}` : 'Uploads complete'}</span>
        {!s.online && <span className="badge"><Icon name="cloud-off" size={12} />Waiting for connection</span>}
      </div>
      {ups.slice(-5).map((u) => {
        const pct = u.total ? Math.round((u.loaded / u.total) * 100) : 0;
        return (
          <div key={u.id} className="upload-item">
            <span className="ellipsis" style={{ fontWeight: 550 }}>{u.filename}</span>
            {u.status === 'done' ? <Icon name="check" size={16} label="Done" /> : (
              <button className="icon-btn sm" aria-label={`Cancel upload of ${u.filename}`} onClick={() => cancelUpload(u.id)} style={{ width: 22, height: 22 }}><Icon name="close" size={14} /></button>
            )}
            <div className="progress" style={{ gridColumn: '1 / -1' }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${u.filename} upload`}>
              <i style={{ width: `${pct}%`, background: u.status === 'error' ? 'var(--danger)' : undefined }} />
            </div>
            <span className="faint mono" style={{ fontSize: 10.5 }}>{u.status === 'error' ? u.error : `${formatBytes(u.loaded)} of ${formatBytes(u.total)}`}</span>
          </div>
        );
      })}
    </section>
  );
}
