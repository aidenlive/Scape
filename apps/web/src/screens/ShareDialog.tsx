import { useEffect, useMemo, useState } from 'react';
import type { ShareLink, ShareTargetType } from '@aidenlive/scape-core';
import { Dialog, Switch, Segmented } from '../components/ui';
import { Icon } from '../components/Icon';
import { api, serverUrl } from '../lib/api';
import { store, useSettings, useStore } from '../lib/store';
import { toast, errorMessage } from '../lib/toast';
import { formatDate } from '../lib/format';
import { platform } from '../lib/platform';

export function shareUrl(token: string): string {
  const base = serverUrl() || location.origin;
  return `${base}/s/${token}`;
}

/** Create or edit a share link with granular permissions. */
export function ShareDialog({ open, onClose, targetType, targetId, linkId }: { open: boolean; onClose: () => void; targetType: ShareTargetType; targetId: string; linkId?: string }) {
  const defaults = useSettings().sharing;
  const existing = useStore(() => [...store.table('shareLinks').values()].filter((l) => l.targetType === targetType && l.targetId === targetId && !l.deletedAt && !l.revoked).sort((a, b) => b.createdAt - a.createdAt), [targetType, targetId]);
  const [editing, setEditing] = useState<ShareLink | null>(null);
  const [mode, setMode] = useState<'list' | 'form'>(existing.length ? 'list' : 'form');
  useEffect(() => {
    if (linkId) { const l = store.get('shareLinks', linkId); if (l) { setEditing(l); setMode('form'); } }
  }, [linkId]);
  const title = targetType === 'project' ? store.get('projects', targetId)?.title : targetType === 'track' ? store.get('tracks', targetId)?.title : store.get('collections', targetId)?.title;

  return (
    <Dialog open={open} onClose={onClose} title={mode === 'list' ? `Share “${title ?? ''}”` : editing ? 'Link settings' : 'New share link'}>
      {mode === 'list' ? (
        <div className="dialog-body">
          {existing.map((l) => <LinkRow key={l.id} link={l} onEdit={() => { setEditing(l); setMode('form'); }} />)}
          <button className="btn btn-primary" onClick={() => { setEditing(null); setMode('form'); }}><Icon name="plus" size={18} />Create another link</button>
          <p className="faint" style={{ fontSize: 'var(--fs-1)' }}>Use separate links for each person or outlet to see exactly who listened, and turn any of them off at any time.</p>
        </div>
      ) : (
        <LinkForm
          key={editing?.id ?? 'new'} link={editing} defaults={defaults} targetType={targetType} targetId={targetId} title={title ?? ''}
          onDone={(l) => { if (l) setEditing(l); setMode('list'); }} onCancel={() => (existing.length ? setMode('list') : onClose())}
        />
      )}
    </Dialog>
  );
}

function LinkRow({ link, onEdit }: { link: ShareLink; onEdit: () => void }) {
  const url = shareUrl(link.token);
  return (
    <div className="panel panel-pad col" style={{ gap: 10 }}>
      <div className="row">
        <Icon name={link.hasPassword ? 'lock' : 'link'} size={18} />
        <span className="grow ellipsis" style={{ fontWeight: 600 }}>{link.title}</span>
        <button className="btn btn-sm btn-ghost" onClick={onEdit}><Icon name="settings" size={14} />Settings</button>
      </div>
      <div className="row">
        <input className="input mono" readOnly value={url} aria-label="Share link" onFocus={(e) => e.target.select()} style={{ fontSize: 12 }} />
        <CopyButton text={url} />
        {'share' in navigator && platform.isTouch && <button className="icon-btn" aria-label="Share via…" onClick={() => void navigator.share({ title: link.title, url }).catch(() => {})}><Icon name="share" size={18} /></button>}
      </div>
      <div className="row wrap faint" style={{ gap: 10, fontSize: 'var(--fs-1)' }}>
        <span>{link.playCount} play{link.playCount === 1 ? '' : 's'}</span>
        <span>{link.allowDownload ? 'Downloads on' : 'Stream only'}</span>
        {link.allowComments && <span>Notes on</span>}
        {link.expiresAt && <span>Expires {formatDate(link.expiresAt)}</span>}
        {link.maxPlays && <span>Limit {link.maxPlays} plays</span>}
      </div>
    </div>
  );
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="btn btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch { toast('Copy failed — select the text and copy it manually.', { tone: 'error' }); } }}>
      <Icon name={done ? 'check' : 'copy'} size={14} />{done ? 'Copied' : label}
    </button>
  );
}

function LinkForm({ link, defaults, targetType, targetId, title, onDone, onCancel }: {
  link: ShareLink | null; defaults: ReturnType<typeof useSettings>['sharing']; targetType: ShareTargetType; targetId: string; title: string;
  onDone: (l: ShareLink | null) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(link?.title ?? title);
  const [allowDownload, setAllowDownload] = useState(link?.allowDownload ?? defaults.defaultAllowDownload);
  const [allowComments, setAllowComments] = useState(link?.allowComments ?? defaults.defaultAllowComments);
  const [showVersions, setShowVersions] = useState(link?.showVersions ?? defaults.defaultShowVersions);
  const [showNotes, setShowNotes] = useState(link?.showNotes ?? false);
  const [requireName, setRequireName] = useState(link?.requireName ?? defaults.defaultRequireName);
  const [usePassword, setUsePassword] = useState(link?.hasPassword ?? false);
  const [password, setPassword] = useState('');
  const initialExpiry = link ? (link.expiresAt ? 'custom' : 'never') : defaults.defaultExpiryDays ? String(defaults.defaultExpiryDays) : 'never';
  const [expiry, setExpiry] = useState<string>(initialExpiry);
  const [customDate, setCustomDate] = useState(link?.expiresAt ? new Date(link.expiresAt).toISOString().slice(0, 10) : '');
  const [limit, setLimit] = useState(link?.maxPlays ? String(link.maxPlays) : '');
  const [busy, setBusy] = useState(false);
  const expiresAt = useMemo(() => {
    if (expiry === 'never') return null;
    if (expiry === 'custom') return customDate ? new Date(customDate + 'T23:59:59').getTime() : null;
    return Date.now() + Number(expiry) * 86400_000;
  }, [expiry, customDate]);

  const save = async () => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { title: name, allowDownload, allowComments, showVersions, showNotes, requireName, expiresAt, maxPlays: limit ? Number(limit) : null };
      if (!usePassword) body.password = null;
      else if (password) body.password = password;
      else if (!link?.hasPassword) { toast('Enter a password, or turn password protection off.', { tone: 'error' }); setBusy(false); return; }
      const r = link
        ? await api.patch<{ link: ShareLink }>(`/api/shares/${link.id}`, body)
        : await api.post<{ link: ShareLink }>('/api/shares', { ...body, targetType, targetId });
      store.put('shareLinks', r.link);
      if (!link) {
        try { await navigator.clipboard.writeText(shareUrl(r.link.token)); toast('Link created and copied', { tone: 'success' }); } catch { toast('Link created', { tone: 'success' }); }
      } else toast('Link updated', { tone: 'success' });
      onDone(r.link);
    } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
    setBusy(false);
  };

  const revoke = async () => {
    if (!link) return;
    await api.patch(`/api/shares/${link.id}`, { revoked: true }).catch((e) => toast(errorMessage(e), { tone: 'error' }));
    store.put('shareLinks', { ...link, revoked: true });
    toast('Link turned off');
    onDone(null);
  };

  const Opt = ({ title: t, desc, value, onChange }: { title: string; desc: string; value: boolean; onChange: (v: boolean) => void }) => (
    <label className="setting"><span className="setting-text"><span className="setting-title">{t}</span><span className="setting-desc">{desc}</span></span><Switch checked={value} onChange={onChange} label={t} /></label>
  );

  return (
    <>
      <div className="dialog-body">
        <div className="field">
          <label htmlFor="link-name">Link name</label>
          <input id="link-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. For the label" />
          <span className="hint">Only you see this — use it to tell links apart in analytics.</span>
        </div>
        <div className="panel">
          <Opt title="Allow downloads" desc="Listeners can save the original files." value={allowDownload} onChange={setAllowDownload} />
          <Opt title="Allow notes" desc="Listeners can leave timestamped feedback." value={allowComments} onChange={setAllowComments} />
          <Opt title="Show all versions" desc="Otherwise only the current version is shared." value={showVersions} onChange={setShowVersions} />
          <Opt title="Show existing notes" desc="Display notes from you and collaborators." value={showNotes} onChange={setShowNotes} />
          <Opt title="Ask for a name" desc="Listeners enter their name before playing." value={requireName} onChange={setRequireName} />
          <Opt title="Password protect" desc={link?.hasPassword && usePassword ? 'A password is set. Enter a new one to change it.' : 'Require a password to open the link.'} value={usePassword} onChange={setUsePassword} />
          {usePassword && (
            <div style={{ padding: '0 18px 16px' }}>
              <input className="input" type="password" autoComplete="new-password" placeholder={link?.hasPassword ? 'Keep current password' : 'Password'} value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Link password" />
            </div>
          )}
        </div>
        <div className="field">
          <span className="label">Expires</span>
          <Segmented label="Expiry" value={expiry} onChange={setExpiry} options={[{ value: 'never', label: 'Never' }, { value: '1', label: '1 day' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: 'custom', label: 'Date' }]} />
          {expiry === 'custom' && <input className="input" type="date" value={customDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setCustomDate(e.target.value)} aria-label="Expiry date" />}
        </div>
        <div className="field">
          <label htmlFor="link-limit">Play limit</label>
          <input id="link-limit" className="input" inputMode="numeric" placeholder="Unlimited" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ''))} />
        </div>
      </div>
      <div className="dialog-foot">
        {link && <button className="btn btn-danger" onClick={revoke} style={{ marginRight: 'auto' }}>Turn off link</button>}
        <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>{link ? 'Save' : 'Create link'}</button>
      </div>
    </>
  );
}
