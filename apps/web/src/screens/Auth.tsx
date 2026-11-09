import { useEffect, useState } from 'react';
import type { ServerInfo } from '@aidenlive/scape-core';
import { Mark, Icon } from '../components/Icon';
import { fetchServerInfo, register, signIn } from '../lib/session';
import { serverUrl, setServerUrl } from '../lib/api';
import { platform } from '../lib/platform';
import { errorMessage } from '../lib/toast';

export function AuthScreen() {
  const [info, setInfo] = useState<ServerInfo | null | undefined>(undefined);
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState(() => new URLSearchParams(location.search).get('invite') ?? '');
  const [server, setServer] = useState(serverUrl());
  const [editServer, setEditServer] = useState(platform.isNative && !serverUrl());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setInfo(undefined);
    const i = await fetchServerInfo();
    setInfo(i);
    if (i?.needsSetup) setMode('register');
  };
  useEffect(() => { if (!editServer) void load(); }, [editServer]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'signin') await signIn(email, password);
      else await register(email, name, password, invite || undefined);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-art" aria-hidden="true">
        <svg viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice">
          {Array.from({ length: 22 }, (_, i) => {
            const y = 360 + i * 20;
            const amp = (22 - i) * 3.2;
            let d = `M0 ${y}`;
            for (let x = 0; x <= 600; x += 12) d += ` L${x} ${y - Math.abs(Math.sin(x / 90 + i * 0.4)) * amp}`;
            return <path key={i} d={d} fill="none" stroke="var(--text)" strokeOpacity={0.12 + i * 0.03} strokeWidth={1} />;
          })}
          <circle cx="420" cy="250" r="70" fill="var(--accent)" />
        </svg>
        <div className="auth-quote">
          <span className="display display-l italic">Music in progress</span>
          <span className="faint">Every demo, take and version — private, lossless, yours.</span>
        </div>
      </div>
      <main className="auth-panel">
        <div className="row" style={{ gap: 12, marginBottom: 40 }}>
          <Mark size={34} /><span className="brand-word" style={{ fontSize: 38 }}>Scape</span>
        </div>
        {editServer ? (
          <form className="col gap-4" onSubmit={(e) => { e.preventDefault(); setServerUrl(server); setEditServer(false); }}>
            <h1 className="display display-s">Connect to your server</h1>
            <p className="muted">Scape is self-hosted. Enter the address of your Scape server.</p>
            <div className="field">
              <label htmlFor="server">Server address</label>
              <input id="server" className="input" type="url" inputMode="url" placeholder="https://music.example.com" value={server} onChange={(e) => setServer(e.target.value)} autoCapitalize="none" autoCorrect="off" required={platform.isNative} />
            </div>
            <button className="btn btn-primary btn-lg">Continue</button>
          </form>
        ) : (
          <form className="col gap-4" onSubmit={submit} noValidate>
            <h1 className="display display-s">{info?.needsSetup ? 'Set up your server' : mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
            {info?.needsSetup && <p className="muted">You’re the first person here, so you’ll be the administrator.</p>}
            {info === null && (
              <div className="panel panel-pad row" role="alert"><Icon name="cloud-off" /><span className="grow">Can’t reach the server{serverUrl() ? ` at ${serverUrl()}` : ''}.</span><button type="button" className="btn btn-sm" onClick={load}>Retry</button></div>
            )}
            {mode === 'register' && (
              <div className="field"><label htmlFor="name">Name</label><input id="name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required /></div>
            )}
            <div className="field"><label htmlFor="email">Email</label><input id="email" className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoCapitalize="none" /></div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" className="input" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'register' ? 10 : undefined} aria-describedby={mode === 'register' ? 'pw-hint' : undefined} />
              {mode === 'register' && <span id="pw-hint" className="hint">At least 10 characters.</span>}
            </div>
            {mode === 'register' && info?.registration === 'invite' && !info.needsSetup && (
              <div className="field"><label htmlFor="invite">Invite code</label><input id="invite" className="input" value={invite} onChange={(e) => setInvite(e.target.value)} autoCapitalize="none" /><span className="hint">Not needed if you were invited to a project with this email.</span></div>
            )}
            {error && <p className="error-text" role="alert">{error}</p>}
            <button className="btn btn-primary btn-lg" disabled={busy || info === undefined}>{busy ? <span className="spinner" /> : mode === 'signin' ? 'Sign in' : info?.needsSetup ? 'Create admin account' : 'Create account'}</button>
            {!info?.needsSetup && info?.registration !== 'closed' && (
              <button type="button" className="btn btn-ghost" onClick={() => { setMode(mode === 'signin' ? 'register' : 'signin'); setError(null); }}>
                {mode === 'signin' ? 'New here? Create an account' : 'Have an account? Sign in'}
              </button>
            )}
            {info?.registration === 'closed' && mode === 'signin' && <p className="faint" style={{ fontSize: 'var(--fs-1)' }}>Registration is closed on this server. Ask the administrator for access.</p>}
            {(platform.isNative || serverUrl()) && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditServer(true)}><Icon name="server" size={16} />{serverUrl() || 'This server'} · Change</button>
            )}
          </form>
        )}
        <p className="faint" style={{ marginTop: 'auto', paddingTop: 40, fontSize: 'var(--fs-1)' }}>Open source and self-hosted. Your audio is encrypted at rest and never leaves your server.</p>
      </main>
    </div>
  );
}
