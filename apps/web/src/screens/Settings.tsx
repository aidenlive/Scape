import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { ACCENTS, DEFAULT_SETTINGS, DEFAULT_SHORTCUTS, formatBytes, type SessionInfo, type Settings, type User } from '@aidenlive/scape-core';
import { Page } from '../App';
import { Icon } from '../components/Icon';
import { Avatar, Range, Segmented, Switch, useConfirm } from '../components/ui';
import { useSession } from '../lib/store';
import { setUser, signOut, updateSettings } from '../lib/session';
import { api, absolute, serverUrl } from '../lib/api';
import { clearOffline, offlineUsage } from '../lib/offline';
import { pickFile, uploadArtwork } from '../lib/images';
import { toast, errorMessage } from '../lib/toast';
import { formatRelative } from '../lib/format';
import { SHORTCUT_LABELS, comboFromEvent, prettyCombo } from '../shell/shortcuts';
import { triggerDownload } from '../lib/playback';
import { platform } from '../lib/platform';
import { CopyButton } from './ShareDialog';

const SECTIONS = [
  ['account', 'Account'], ['appearance', 'Appearance'], ['playback', 'Playback'], ['recording', 'Recording'], ['library', 'Library'],
  ['offline', 'Offline & storage'], ['sharing', 'Sharing'], ['notifications', 'Notifications'], ['shortcuts', 'Shortcuts'], ['data', 'Your data'], ['about', 'About'],
] as const;

export function SettingsScreen() {
  const { section } = useParams();
  const s = useSession();
  useEffect(() => { if (section) document.getElementById(`set-${section}`)?.scrollIntoView(); }, [section]);
  const nav = [...SECTIONS, ...(s.user?.isAdmin ? [['admin', 'Server admin'] as const] : [])];
  return (
    <Page title="Settings">
      <div className="settings-grid">
        <nav className="settings-nav" aria-label="Settings sections">
          {nav.map(([id, label]) => <a key={id} className="nav-link" href={`#set-${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`set-${id}`)?.scrollIntoView({ behavior: 'smooth' }); }}>{label}</a>)}
        </nav>
        <div>
          <AccountSection />
          <AppearanceSection />
          <PlaybackSection />
          <RecordingSection />
          <LibrarySection />
          <OfflineSection />
          <SharingSection />
          <NotificationsSection />
          <ShortcutsSection />
          <DataSection />
          <AboutSection />
          {s.user?.isAdmin && <AdminSection />}
        </div>
      </div>
    </Page>
  );
}

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section className="settings-group" id={`set-${id}`} aria-labelledby={`h-${id}`}><h2 id={`h-${id}`}>{title}</h2><div className="panel">{children}</div></section>;
}

function Row({ title, desc, children, htmlFor }: { title: string; desc?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="setting">
      <div className="setting-text"><label className="setting-title" htmlFor={htmlFor}>{title}</label>{desc && <span className="setting-desc">{desc}</span>}</div>
      {children}
    </div>
  );
}

function Toggle<K extends keyof Settings>({ section, k, title, desc }: { section: K; k: keyof Settings[K]; title: string; desc?: string }) {
  const s = useSession().settings;
  return <Row title={title} desc={desc}><Switch checked={!!s[section][k]} onChange={(v) => updateSettings(section, { [k]: v } as never)} label={title} /></Row>;
}

function AccountSection() {
  const me = useSession().user!;
  const [name, setName] = useState(me.name);
  const [email, setEmail] = useState(me.email);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const { prompt } = useConfirm();
  const loadSessions = () => api.get<SessionInfo[]>('/api/me/sessions').then(setSessions).catch(() => {});
  useEffect(() => { void loadSessions(); }, []);
  const save = async (patch: Partial<User> & { avatarBlobId?: string | null }) => {
    try { const r = await api.patch<{ user: User }>('/api/me', patch); setUser(r.user); toast('Saved', { tone: 'success' }); } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };
  return (
    <Group id="account" title="Account">
      <Row title="Photo">
        <div className="row">
          <Avatar name={me.name} blobId={me.avatarBlobId} />
          <button className="btn btn-sm" onClick={async () => { const f = await pickFile('image/*'); if (f) save({ avatarBlobId: await uploadArtwork(f) }); }}>Change</button>
          {me.avatarBlobId && <button className="btn btn-sm btn-ghost" onClick={() => save({ avatarBlobId: null })}>Remove</button>}
        </div>
      </Row>
      <Row title="Name" htmlFor="acc-name"><input id="acc-name" className="input" style={{ maxWidth: 280 }} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== me.name && name.trim() && save({ name })} /></Row>
      <Row title="Email" htmlFor="acc-email"><input id="acc-email" className="input" type="email" style={{ maxWidth: 280 }} value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => email !== me.email && save({ email })} /></Row>
      <form className="setting" onSubmit={async (e) => { e.preventDefault(); try { await api.post('/api/me/password', { current: cur, next }); setCur(''); setNext(''); toast('Password changed. Other devices were signed out.', { tone: 'success' }); void loadSessions(); } catch (err) { toast(errorMessage(err), { tone: 'error' }); } }}>
        <div className="setting-text"><span className="setting-title">Password</span><span className="setting-desc">Changing it signs out your other devices.</span></div>
        <input className="input" type="password" autoComplete="current-password" placeholder="Current" value={cur} onChange={(e) => setCur(e.target.value)} style={{ maxWidth: 150 }} aria-label="Current password" />
        <input className="input" type="password" autoComplete="new-password" placeholder="New (10+ chars)" value={next} onChange={(e) => setNext(e.target.value)} style={{ maxWidth: 170 }} aria-label="New password" />
        <button className="btn btn-sm" disabled={!cur || next.length < 10}>Change</button>
      </form>
      <div className="setting" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
        <div className="setting-text"><span className="setting-title">Signed-in devices</span></div>
        <div style={{ width: '100%' }}>
          {sessions.map((x) => (
            <div key={x.id} className="row" style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
              <Icon name="server" size={16} />
              <span className="grow ellipsis" style={{ fontSize: 'var(--fs-2)' }}>{x.device || 'Unknown device'}{x.current && <span className="badge accent" style={{ marginLeft: 8 }}>This device</span>}</span>
              <span className="faint" style={{ fontSize: 'var(--fs-1)' }}>active {formatRelative(x.lastSeenAt)}</span>
              {!x.current && <button className="btn btn-sm btn-ghost" onClick={async () => { await api.del(`/api/me/sessions/${x.id}`); void loadSessions(); }}>Sign out</button>}
            </div>
          ))}
        </div>
      </div>
      <Row title="Delete account" desc="Permanently deletes your projects, audio, share links and analytics from this server.">
        <button className="btn btn-sm btn-danger" onClick={async () => {
          const pw = await prompt({ title: 'Delete your account?', body: 'This cannot be undone. Enter your password to confirm.', input: { label: 'Password', type: 'password' }, confirm: 'Delete account', danger: true });
          if (!pw) return;
          try { await api.del('/api/me', { password: pw }); await signOut(); } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
        }}>Delete…</button>
      </Row>
    </Group>
  );
}

function AppearanceSection() {
  const a = useSession().settings.appearance;
  const set = (p: Partial<Settings['appearance']>) => updateSettings('appearance', p);
  return (
    <Group id="appearance" title="Appearance">
      <Row title="Theme"><Segmented label="Theme" value={a.theme} onChange={(v) => set({ theme: v })} options={[{ value: 'system', label: 'System' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} /></Row>
      <Row title="Accent">
        <div className="row" role="radiogroup" aria-label="Accent colour">
          {(Object.keys(ACCENTS) as (keyof typeof ACCENTS)[]).map((k) => (
            <button key={k} role="radio" aria-checked={a.accent === k} aria-label={ACCENTS[k].name} title={ACCENTS[k].name} onClick={() => set({ accent: k })}
              style={{ width: 32, height: 32, borderRadius: '50%', background: `var(--color-product-accent-${k})`, boxShadow: a.accent === k ? '0 0 0 2px var(--bg), 0 0 0 4px var(--text)' : 'inset 0 0 0 1px var(--line-strong)' }} />
          ))}
        </div>
      </Row>
      <Row title="Contrast" desc="Stronger text and lines for low vision or bright rooms."><Segmented label="Contrast" value={a.contrast} onChange={(v) => set({ contrast: v })} options={[{ value: 'standard', label: 'Standard' }, { value: 'high', label: 'High' }]} /></Row>
      <Row title="Reduce motion"><Segmented label="Reduce motion" value={a.reduceMotion} onChange={(v) => set({ reduceMotion: v })} options={[{ value: 'system', label: 'System' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} /></Row>
      <Row title="Text size" desc={`${Math.round(a.textScale * 100)}%`}><div style={{ width: 200 }}><Range min={0.875} max={1.5} step={0.0625} value={a.textScale} onChange={(v) => set({ textScale: v })} label="Text size" valueText={`${Math.round(a.textScale * 100)} percent`} /></div></Row>
      <Row title="Density"><Segmented label="Density" value={a.density} onChange={(v) => set({ density: v })} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} /></Row>
      <Row title="Waveform style"><Segmented label="Waveform style" value={a.waveformStyle} onChange={(v) => set({ waveformStyle: v })} options={[{ value: 'hairline', label: 'Hairline' }, { value: 'bars', label: 'Bars' }, { value: 'mirror', label: 'Mirror' }]} /></Row>
    </Group>
  );
}

function PlaybackSection() {
  const p = useSession().settings.playback;
  return (
    <Group id="playback" title="Playback">
      <Row title="Streaming quality" desc="Lossless streams the original (or a FLAC copy). High uses 256 kbps Opus to save data."><Segmented label="Streaming quality" value={p.streamingQuality} onChange={(v) => updateSettings('playback', { streamingQuality: v })} options={[{ value: 'lossless', label: 'Lossless' }, { value: 'high', label: 'High' }]} /></Row>
      <Toggle section="playback" k="gapless" title="Gapless playback" desc="Preload the next track so albums flow without silence." />
      <Toggle section="playback" k="autoplayNext" title="Autoplay next track" />
      <Toggle section="playback" k="resumePosition" title="Resume where you left off" desc="Remembers your position in each version." />
      <Toggle section="playback" k="preservePitchOnTempo" title="Preserve pitch when changing tempo" />
      <Toggle section="playback" k="volumeNormalization" title="Level volume" desc="Evens out loudness between rough demos and masters." />
      <Row title="Skip interval"><Segmented label="Skip interval" value={String(p.skipSeconds)} onChange={(v) => updateSettings('playback', { skipSeconds: Number(v) })} options={['5', '10', '15', '30'].map((x) => ({ value: x, label: `${x}s` }))} /></Row>
      <Row title="Pitch steps"><Segmented label="Pitch steps" value={p.pitchStep} onChange={(v) => updateSettings('playback', { pitchStep: v })} options={[{ value: 'semitone', label: 'Semitones' }, { value: 'cent', label: '10 cents' }]} /></Row>
    </Group>
  );
}

function RecordingSection() {
  const r = useSession().settings.recording;
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => { void navigator.mediaDevices?.enumerateDevices().then((d) => setDevices(d.filter((x) => x.kind === 'audioinput'))).catch(() => {}); }, []);
  return (
    <Group id="recording" title="Recording">
      <Row title="Input" htmlFor="rec-input" desc={devices.some((d) => d.label) ? undefined : 'Device names appear after you allow microphone access once.'}>
        <select id="rec-input" className="select" style={{ maxWidth: 260 }} value={r.inputDeviceId ?? ''} onChange={(e) => updateSettings('recording', { inputDeviceId: e.target.value || null })}>
          <option value="">System default</option>
          {devices.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Input ${i + 1}`}</option>)}
        </select>
      </Row>
      <Row title="File format" desc="Recordings are captured as uncompressed PCM and saved losslessly."><Segmented label="File format" value={r.format} onChange={(v) => updateSettings('recording', { format: v })} options={[{ value: 'wav16', label: '16-bit' }, { value: 'wav24', label: '24-bit' }, { value: 'wav32f', label: '32-bit float' }]} /></Row>
      <Row title="Latency compensation" desc={`${r.latencyCompensationMs} ms — shift takes earlier to line up with playback.`}><div style={{ width: 200 }}><Range min={-100} max={300} step={1} value={r.latencyCompensationMs} onChange={(v) => updateSettings('recording', { latencyCompensationMs: v })} label="Latency compensation" valueText={`${r.latencyCompensationMs} milliseconds`} /></div></Row>
      <Row title="Count-in"><Segmented label="Count-in bars" value={String(r.countInBars)} onChange={(v) => updateSettings('recording', { countInBars: Number(v) })} options={['0', '1', '2'].map((x) => ({ value: x, label: x === '0' ? 'Off' : `${x} bar${x === '1' ? '' : 's'}` }))} /></Row>
      <Toggle section="recording" k="metronomeDefault" title="Metronome on by default" />
      <Toggle section="recording" k="echoCancellation" title="Echo cancellation" desc="Off for instruments and studio mics; on for laptop mics with speakers." />
      <Toggle section="recording" k="noiseSuppression" title="Noise suppression" />
      <Toggle section="recording" k="autoGainControl" title="Automatic gain" />
    </Group>
  );
}

function LibrarySection() {
  const l = useSession().settings.library;
  return (
    <Group id="library" title="Library">
      <Toggle section="library" k="confirmDeletes" title="Confirm before moving to Trash" />
      <Toggle section="library" k="showFileExtensions" title="Show file extensions" />
      <Row title="Empty Trash automatically"><Segmented label="Trash retention" value={String(l.trashRetentionDays)} onChange={(v) => updateSettings('library', { trashRetentionDays: Number(v) })} options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '0', label: 'Never' }]} /></Row>
    </Group>
  );
}

function OfflineSection() {
  const o = useSession().settings.offline;
  const [usage, setUsage] = useState<{ bytes: number; files: number; pinned: number } | null>(null);
  const [quota, setQuota] = useState<{ usage?: number; quota?: number } | null>(null);
  const refresh = () => { void offlineUsage().then(setUsage); void navigator.storage?.estimate?.().then(setQuota); };
  useEffect(refresh, []);
  return (
    <Group id="offline" title="Offline & storage">
      <Row title="On this device" desc={usage ? `${usage.files} files (${usage.pinned} downloaded by you) · ${formatBytes(usage.bytes)}${quota?.quota ? ` · ${formatBytes(quota.quota)} available to Scape` : ''}` : 'Calculating…'}>
        <button className="btn btn-sm btn-ghost" onClick={async () => { await clearOffline(true); refresh(); }}>Clear cache</button>
        <button className="btn btn-sm btn-danger" onClick={async () => { await clearOffline(false); refresh(); }}>Remove all</button>
      </Row>
      <Toggle section="offline" k="autoDownloadStarred" title="Download starred tracks" desc="Starred tracks stay available without a connection." />
      <Toggle section="offline" k="autoDownloadPlayed" title="Keep what you play" desc="Caches tracks as you listen, evicting the oldest first." />
      <Row title="Storage limit" desc={`${(o.storageLimitMb / 1024).toFixed(o.storageLimitMb < 10240 ? 1 : 0)} GB for cached audio`}>
        <Segmented label="Storage limit" value={String(o.storageLimitMb)} onChange={(v) => updateSettings('offline', { storageLimitMb: Number(v) })} options={[2048, 8192, 32768, 131072].map((x) => ({ value: String(x), label: `${x / 1024} GB` }))} />
      </Row>
      <Row title="Persistent storage" desc="Asks the browser not to clear offline audio under storage pressure.">
        <button className="btn btn-sm" onClick={async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? 'Storage will be kept' : 'The browser declined — install Scape as an app to keep storage', { tone: ok ? 'success' : 'info' }); }}>Request</button>
      </Row>
    </Group>
  );
}

function SharingSection() {
  const sh = useSession().settings.sharing;
  return (
    <Group id="sharing" title="Sharing defaults">
      <Toggle section="sharing" k="defaultAllowDownload" title="Allow downloads" />
      <Toggle section="sharing" k="defaultAllowComments" title="Allow notes" />
      <Toggle section="sharing" k="defaultShowVersions" title="Show all versions" />
      <Toggle section="sharing" k="defaultRequireName" title="Ask listeners for a name" />
      <Row title="Links expire after"><Segmented label="Default expiry" value={String(sh.defaultExpiryDays ?? 0)} onChange={(v) => updateSettings('sharing', { defaultExpiryDays: Number(v) || null })} options={[{ value: '0', label: 'Never' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} /></Row>
    </Group>
  );
}

function NotificationsSection() {
  const n = useSession().settings.notifications;
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');
  return (
    <Group id="notifications" title="Notifications">
      <Toggle section="notifications" k="comments" title="Notes" desc="When someone leaves a note on your music." />
      <Toggle section="notifications" k="plays" title="Listens" desc="When a share link is opened or played (grouped per listener)." />
      <Toggle section="notifications" k="downloads" title="Downloads" />
      <Toggle section="notifications" k="collaboration" title="Collaboration" desc="Invitations, new members and new versions." />
      <Toggle section="notifications" k="stems" title="Stem separation" />
      <Row title="System notifications" desc={perm === 'denied' ? 'Blocked in your browser or OS settings.' : 'Show alerts while Scape is in the background.'}>
        <Switch checked={n.system && perm === 'granted'} label="System notifications" onChange={async (v) => {
          if (v && typeof Notification !== 'undefined' && Notification.permission !== 'granted') setPerm(await Notification.requestPermission());
          updateSettings('notifications', { system: v });
        }} />
      </Row>
    </Group>
  );
}

function ShortcutsSection() {
  const sc = useSession().settings.shortcuts;
  const [listening, setListening] = useState<string | null>(null);
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) return;
      if (e.key === 'Escape') { setListening(null); return; }
      const combo = e.key === '?' ? '?' : comboFromEvent(e);
      const clash = Object.entries(sc).find(([k, c]) => c === combo && k !== listening);
      updateSettings('shortcuts', { [listening]: combo, ...(clash ? { [clash[0]]: '' } : {}) });
      if (clash) toast(`Unassigned from “${SHORTCUT_LABELS[clash[0]]}”`);
      setListening(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening, sc]);
  return (
    <Group id="shortcuts" title="Keyboard shortcuts">
      {Object.keys(DEFAULT_SHORTCUTS).map((k) => (
        <Row key={k} title={SHORTCUT_LABELS[k] ?? k}>
          <button className={`btn btn-sm${listening === k ? ' btn-primary' : ''}`} onClick={() => setListening(k)} aria-label={`Change shortcut for ${SHORTCUT_LABELS[k]}`}>
            {listening === k ? 'Press keys…' : sc[k] ? prettyCombo(sc[k]) : 'Unassigned'}
          </button>
        </Row>
      ))}
      <Row title="Reset all shortcuts"><button className="btn btn-sm btn-ghost" onClick={() => updateSettings('shortcuts', DEFAULT_SETTINGS.shortcuts)}>Reset</button></Row>
    </Group>
  );
}

function DataSection() {
  const [usage, setUsage] = useState<{ bytes: number; counts: Record<string, number> } | null>(null);
  useEffect(() => { void api.get<{ bytes: number; counts: Record<string, number> }>('/api/me/usage').then(setUsage).catch(() => {}); }, []);
  const [all, setAll] = useState(false);
  return (
    <Group id="data" title="Your data">
      <Row title="Stored on the server" desc={usage ? `${formatBytes(usage.bytes)} · ${usage.counts.projects} projects · ${usage.counts.tracks} tracks · ${usage.counts.versions} versions` : '—'}><span /></Row>
      <Row title="Export everything" desc="A ZIP of all your projects (folders preserved), original files, notes, and a scape.json manifest.">
        <label className="row" style={{ fontSize: 'var(--fs-1)' }}><Switch checked={all} onChange={setAll} label="Include every version" />All versions</label>
        <button className="btn btn-sm" onClick={async () => { try { const r = await api.post<{ url: string }>('/api/export-url', { allVersions: all }); triggerDownload(absolute(r.url), 'Scape Library.zip'); } catch (e) { toast(errorMessage(e), { tone: 'error' }); } }}><Icon name="download" size={14} />Export</button>
      </Row>
    </Group>
  );
}

function AboutSection() {
  const f = useSession().serverFeatures;
  return (
    <Group id="about" title="About">
      <Row title="Server" desc={serverUrl() || location.origin}><span className="badge">{platform.clientName}</span></Row>
      <Row title="Server capabilities" desc={f ? `ffmpeg ${f.ffmpeg ? 'available — all formats, lossless renditions' : 'missing — browser-playable formats only'} · stems ${f.stems ? 'enabled' : 'not installed'} · max upload ${formatBytes(f.maxUploadBytes)}` : 'Offline'}><span /></Row>
      <Row title="Scape" desc="Free and open-source software (AGPL-3.0). Self-hosted; your audio never leaves your server."><a className="btn btn-sm btn-ghost" href="https://github.com/aidenlive/Scape" target="_blank" rel="noopener noreferrer"><Icon name="external" size={14} />Source</a></Row>
    </Group>
  );
}

interface AdminUser extends User { bytes: number }

function AdminSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [invites, setInvites] = useState<{ code: string; createdAt: number; usedAt: number | null; expiresAt: number | null }[]>([]);
  const { confirm } = useConfirm();
  const me = useSession().user!;
  const load = () => { void api.get<AdminUser[]>('/api/admin/users').then(setUsers).catch(() => {}); void api.get<typeof invites>('/api/admin/invites').then(setInvites).catch(() => {}); };
  useEffect(load, []);
  const origin = serverUrl() || location.origin;
  return (
    <Group id="admin" title="Server admin">
      {users.map((u) => (
        <div key={u.id} className="setting">
          <Avatar name={u.name} blobId={u.avatarBlobId} size="sm" />
          <div className="setting-text"><span className="setting-title">{u.name}{u.isAdmin && <span className="badge" style={{ marginLeft: 8 }}>admin</span>}</span><span className="setting-desc">{u.email} · {formatBytes(u.bytes)} · joined {formatRelative(u.createdAt)}</span></div>
          {u.id !== me.id && <>
            <button className="btn btn-sm btn-ghost" onClick={async () => { await api.patch(`/api/admin/users/${u.id}`, { isAdmin: !u.isAdmin }); load(); }}>{u.isAdmin ? 'Remove admin' : 'Make admin'}</button>
            <button className="btn btn-sm btn-danger" onClick={async () => { if (await confirm({ title: `Delete ${u.name}?`, body: 'All of their projects and audio are permanently deleted.', confirm: 'Delete user', danger: true })) { await api.del(`/api/admin/users/${u.id}`).catch((e) => toast(errorMessage(e), { tone: 'error' })); load(); } }}>Delete</button>
          </>}
        </div>
      ))}
      <Row title="Invite codes" desc="Needed to register when the server runs with SCAPE_REGISTRATION=invite.">
        <button className="btn btn-sm" onClick={async () => { await api.post('/api/admin/invites', { days: 14 }); load(); }}><Icon name="plus" size={14} />New code</button>
      </Row>
      {invites.map((i) => (
        <div key={i.code} className="setting">
          <span className="mono grow">{i.code}</span>
          <span className="faint" style={{ fontSize: 'var(--fs-1)' }}>{i.usedAt ? `used ${formatRelative(i.usedAt)}` : i.expiresAt ? `expires ${formatRelative(i.expiresAt)}` : 'never expires'}</span>
          {!i.usedAt && <CopyButton text={`${origin}/?invite=${i.code}`} label="Copy link" />}
          <button className="icon-btn sm" aria-label="Delete code" onClick={async () => { await api.del(`/api/admin/invites/${i.code}`); load(); }}><Icon name="close" size={14} /></button>
        </div>
      ))}
    </Group>
  );
}
