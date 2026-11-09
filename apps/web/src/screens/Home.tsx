import { Link, useNavigate } from 'react-router-dom';
import { formatTime } from '@aidenlive/scape-core';
import { Page } from '../App';
import { Icon } from '../components/Icon';
import { Artwork, Empty } from '../components/ui';
import { ProjectCard, TrackList } from '../components/library';
import { currentVersion, store, useSession, useStore, trackArtwork } from '../lib/store';
import { playTracks } from '../lib/playback';
import { useNotifications } from '../shell/notifications';
import { formatRelative } from '../lib/format';
import { usePlayer, engine } from '../audio/engine';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function Home() {
  const s = useSession();
  const me = s.user!;
  const navigate = useNavigate();
  const projects = useStore(() => [...store.table('projects').values()].filter((p) => !p.deletedAt));
  const pinned = projects.filter((p) => p.pinned);
  const recentProjects = [...projects].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  const recentTracks = useStore(() => [...store.table('tracks').values()].filter((t) => !t.deletedAt && !store.get('projects', t.projectId)?.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8));
  const starred = useStore(() => [...store.table('tracks').values()].filter((t) => t.starred && !t.deletedAt && !store.get('projects', t.projectId)?.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt));
  const { items } = useNotifications();
  const listening = items.filter((n) => n.kind === 'play' || n.kind === 'comment').slice(0, 4);
  const player = usePlayer();

  if (!projects.length) {
    return (
      <Page>
        <div className="home-empty enter">
          <span className="eyebrow">{greeting()}, {me.name.split(' ')[0]}</span>
          <h1 className="display display-l">Where music<br /><span className="soft">takes shape.</span></h1>
          <p className="muted" style={{ maxWidth: 520, fontSize: 'var(--fs-4)' }}>Drop in a demo, a bounce, a voice memo, or a whole folder of sessions. Scape keeps every version, lossless, and lets you share exactly what you mean to.</p>
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button className="btn btn-primary btn-lg" onClick={() => document.getElementById('global-upload')?.click()}><Icon name="upload" />Upload music</button>
            <button className="btn btn-lg" onClick={() => navigate('/studio?quick=1')}><Icon name="mic" />Record an idea</button>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page eyebrow={`${greeting()}, ${me.name.split(' ')[0]}`} title={<>Your <span className="soft">work in progress</span></>}
      actions={<><button className="btn" onClick={() => navigate('/studio?quick=1')}><Icon name="mic" size={18} />Record</button><button className="btn btn-primary only-narrow" onClick={() => document.getElementById('global-upload')?.click()}><Icon name="upload" size={18} />Upload</button></>}
    >
      {player.current && (
        <ContinueCard />
      )}

      {pinned.length > 0 && (
        <section className="section" aria-labelledby="h-pinned">
          <div className="section-head"><h2 id="h-pinned">Pinned</h2></div>
          <div className="grid">{pinned.map((p) => <ProjectCard key={p.id} project={p} />)}</div>
        </section>
      )}

      <section className="section" aria-labelledby="h-recent">
        <div className="section-head"><h2 id="h-recent">Recently changed</h2><Link to="/library" className="btn btn-ghost btn-sm">All projects<Icon name="chevron-right" size={16} /></Link></div>
        <div className="grid">{recentProjects.map((p) => <ProjectCard key={p.id} project={p} />)}</div>
      </section>

      <div className="home-split">
        <section className="section" aria-labelledby="h-tracks">
          <div className="section-head"><h2 id="h-tracks">Latest tracks</h2></div>
          <TrackList tracks={recentTracks} context={{ type: 'recent', id: 'recent', title: 'Latest tracks' }} numbered={false} showProject />
        </section>
        <aside className="section" aria-labelledby="h-listen">
          <div className="section-head"><h2 id="h-listen">Listening</h2><Link to="/activity" className="btn btn-ghost btn-sm">Activity</Link></div>
          {listening.length ? (
            <div className="panel">
              {listening.map((n) => (
                <Link key={n.id} to={n.href ?? '/activity'} className="list-row">
                  <Icon name={n.kind === 'comment' ? 'note' : 'headphones'} size={18} />
                  <span className="col grow" style={{ gap: 0, minWidth: 0 }}>
                    <span className="ellipsis" style={{ fontSize: 'var(--fs-2)' }}>{n.title}</span>
                    <span className="faint" style={{ fontSize: 'var(--fs-1)' }}>{formatRelative(n.createdAt)}</span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="panel panel-pad muted" style={{ fontSize: 'var(--fs-2)' }}>When someone plays or comments on something you’ve shared, it shows up here.</div>
          )}
        </aside>
      </div>

      {starred.length > 0 && (
        <section className="section" aria-labelledby="h-starred">
          <div className="section-head"><h2 id="h-starred">Starred</h2><button className="btn btn-ghost btn-sm" onClick={() => void playTracks(starred.map((t) => t.id), starred[0].id, { type: 'starred', id: 'starred', title: 'Starred' })}><Icon name="play" size={14} />Play all</button></div>
          <TrackList tracks={starred} context={{ type: 'starred', id: 'starred', title: 'Starred' }} numbered={false} showProject />
        </section>
      )}
    </Page>
  );
}

function ContinueCard() {
  const p = usePlayer();
  const c = p.current!;
  const t = store.get('tracks', c.trackId);
  const proj = t ? store.get('projects', t.projectId) : undefined;
  const v = currentVersion(c.trackId);
  return (
    <div className="continue panel">
      <Artwork blobId={trackArtwork(c.trackId)} seed={proj?.id ?? c.trackId} color={proj?.color} size={72} />
      <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
        <span className="eyebrow">{p.playing ? 'Now playing' : 'Continue listening'}</span>
        <Link to={`/track/${c.trackId}`} className="ellipsis" style={{ fontWeight: 600, fontSize: 'var(--fs-4)' }}>{c.title}</Link>
        <span className="faint ellipsis" style={{ fontSize: 'var(--fs-1)' }}>{proj?.title} · <span className="mono">{c.versionLabel}</span>{v && v.id !== c.versionId ? ' · newer version available' : ''} · {formatTime(p.duration)}</span>
      </div>
      <button className="play-btn accent" aria-label={p.playing ? 'Pause' : 'Play'} onClick={() => engine.toggle()}><Icon name={p.playing ? 'pause' : 'play'} /></button>
    </div>
  );
}

export function NoResults() {
  return <Empty title="Nothing yet" />;
}
