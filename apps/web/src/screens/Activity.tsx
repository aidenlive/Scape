import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatTime, type AnalyticsSummary } from '@aidenlive/scape-core';
import { Page } from '../App';
import { Icon, type IconName } from '../components/Icon';
import { Empty, Segmented, Tabs } from '../components/ui';
import { api } from '../lib/api';
import { formatDuration, formatRelative } from '../lib/format';
import { clearRead, markRead, useNotifications } from '../shell/notifications';
import { useSession } from '../lib/store';

const KIND_ICON: Record<string, IconName> = {
  comment: 'note', play: 'headphones', share_opened: 'link', download: 'download', member_invited: 'users', member_joined: 'users',
  stems_ready: 'layers', stems_failed: 'layers', version_added: 'upload',
};

export function ActivityScreen() {
  const [tab, setTab] = useState<'inbox' | 'analytics'>('inbox');
  const { items, unread } = useNotifications();
  const navigate = useNavigate();
  const online = useSession().online;
  return (
    <Page title="Activity" eyebrow={unread ? `${unread} unread` : 'All caught up'} actions={tab === 'inbox' && items.length > 0 && <>
      <button className="btn btn-sm" onClick={() => void markRead()} disabled={!unread}><Icon name="check" size={14} />Mark all read</button>
      <button className="btn btn-sm btn-ghost" onClick={() => void clearRead()}>Clear read</button>
    </>}>
      <Tabs label="Activity" value={tab} onChange={setTab} tabs={[{ value: 'inbox', label: 'Notifications', count: unread }, { value: 'analytics', label: 'Listening analytics' }]} />
      {tab === 'inbox' && (
        !items.length ? <Empty icon="bell" title="Nothing new" body={online ? 'Plays, notes, downloads and collaborator activity appear here as they happen.' : 'You’re offline. Notifications will load when you reconnect.'} /> : (
          <ol className="panel" aria-label="Notifications">
            {items.map((n) => (
              <li key={n.id}>
                <button className="list-row" style={{ width: '100%', textAlign: 'left' }} onClick={() => { void markRead([n.id]); if (n.href) navigate(n.href); }}>
                  <span className={`notif-icon${n.readAt ? '' : ' unread'}`}><Icon name={KIND_ICON[n.kind] ?? 'bell'} size={18} /></span>
                  <span className="col grow" style={{ gap: 2, minWidth: 0 }}>
                    <span style={{ fontWeight: n.readAt ? 450 : 620 }}>{n.title}</span>
                    {n.body && <span className="faint ellipsis" style={{ fontSize: 'var(--fs-1)' }}>{n.body}</span>}
                  </span>
                  <span className="faint" style={{ fontSize: 'var(--fs-1)', whiteSpace: 'nowrap' }}>{formatRelative(n.createdAt)}</span>
                  {!n.readAt && <span className="dot" aria-label="Unread" />}
                </button>
              </li>
            ))}
          </ol>
        )
      )}
      {tab === 'analytics' && <AnalyticsPanel />}
    </Page>
  );
}

/** Listening analytics for the whole library, a project, a track or a share link. */
export function AnalyticsPanel({ projectId, trackId, linkId }: { projectId?: string; trackId?: string; linkId?: string }) {
  const [days, setDays] = useState('30');
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setError(null);
    const q = new URLSearchParams({ days });
    if (projectId) q.set('projectId', projectId);
    if (trackId) q.set('trackId', trackId);
    if (linkId) q.set('linkId', linkId);
    api.get<AnalyticsSummary>(`/api/analytics?${q}`).then((d) => alive && setData(d)).catch((e) => alive && setError(e.status === 0 ? 'Analytics need a connection.' : e.message));
    return () => { alive = false; };
  }, [days, projectId, trackId, linkId]);

  return (
    <div className="col gap-6">
      <div className="row"><Segmented label="Range" value={days} onChange={setDays} options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '365', label: 'Year' }]} /></div>
      {error && <div className="panel panel-pad faint">{error}</div>}
      {!data && !error && <div className="spinner" aria-label="Loading analytics" />}
      {data && (
        <>
          <div className="stats">
            <Stat value={data.totalPlays.toLocaleString()} label="Plays" />
            <Stat value={data.uniqueListeners.toLocaleString()} label="Listeners" />
            <Stat value={data.totalSeconds ? formatDuration(data.totalSeconds) : '0 min'} label="Listened" />
            <Stat value={`${Math.round(data.completionRate * 100)}%`} label="Played to the end" />
            {!trackId && !projectId && <Stat value={data.downloads.toLocaleString()} label="Downloads" />}
          </div>
          <PlaysChart data={data.byDay} />
          {!trackId && data.byTrack.length > 0 && (
            <section aria-labelledby="h-bytrack">
              <h3 id="h-bytrack" className="eyebrow" style={{ marginBottom: 10 }}>By track</h3>
              <table className="table">
                <thead><tr><th scope="col">Track</th><th scope="col" className="num">Plays</th><th scope="col" className="num">Listeners</th><th scope="col" className="num">Avg. heard</th></tr></thead>
                <tbody>{data.byTrack.map((r) => (
                  <tr key={r.trackId}><td><Link to={`/track/${r.trackId}`}>{r.title}</Link></td><td className="num">{r.plays}</td><td className="num">{r.listeners}</td>
                    <td className="num"><span className="meter" aria-hidden="true"><i style={{ width: `${Math.round(r.avgPercent * 100)}%` }} /></span>{Math.round(r.avgPercent * 100)}%</td></tr>
                ))}</tbody>
              </table>
            </section>
          )}
          {!linkId && data.byLink.length > 0 && (
            <section aria-labelledby="h-bylink">
              <h3 id="h-bylink" className="eyebrow" style={{ marginBottom: 10 }}>By share link</h3>
              <table className="table">
                <thead><tr><th scope="col">Link</th><th scope="col" className="num">Opened by</th><th scope="col" className="num">Plays</th><th scope="col" className="num">Listeners</th></tr></thead>
                <tbody>{data.byLink.map((r) => <tr key={r.linkId}><td><Link to={`/shares/${r.linkId}`}>{r.title}</Link></td><td className="num">{r.opens}</td><td className="num">{r.plays}</td><td className="num">{r.listeners}</td></tr>)}</tbody>
              </table>
            </section>
          )}
          <section aria-labelledby="h-recent-listens">
            <h3 id="h-recent-listens" className="eyebrow" style={{ marginBottom: 10 }}>Recent listens</h3>
            {data.recent.length ? (
              <div className="panel">
                {data.recent.map((r, i) => (
                  <div key={i} className="list-row">
                    <Icon name="headphones" size={18} />
                    <span className="col grow" style={{ gap: 0, minWidth: 0 }}>
                      <span className="ellipsis"><strong style={{ fontWeight: 600 }}>{r.listenerName ?? 'Anonymous listener'}</strong> played <Link to={`/track/${r.trackId}`}>{r.title}</Link></span>
                      <span className="faint" style={{ fontSize: 'var(--fs-1)' }}>{r.via ? `via ${r.via} · ` : ''}{formatTime(r.seconds)} heard{r.completed ? ' · to the end' : ''}</span>
                    </span>
                    <span className="faint" style={{ fontSize: 'var(--fs-1)' }}>{formatRelative(r.at)}</span>
                  </div>
                ))}
              </div>
            ) : <p className="faint">No listens from other people in this period. Your own plays aren’t counted.</p>}
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return <div className="stat"><span className="stat-value">{value}</span><span className="stat-label">{label}</span></div>;
}

/** Single-series bar chart of plays per day, with hover tooltips and an accessible summary. */
function PlaysChart({ data }: { data: { day: string; plays: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.plays));
  const W = 720, H = 160, pad = 24;
  const bw = (W - pad) / data.length;
  const ticks = [0, Math.ceil(max / 2), max];
  const total = data.reduce((s, d) => s + d.plays, 0);
  const fmt = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return (
    <figure className="chart" style={{ margin: 0 }}>
      <figcaption className="eyebrow" style={{ marginBottom: 10 }}>Plays per day</figcaption>
      <div style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${W} ${H + 22}`} width="100%" role="img" aria-label={`${total} plays over ${data.length} days, peak ${max} in a day`} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => {
            const y = H - (t / max) * (H - 10);
            return <g key={t}><line x1={pad} x2={W} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} /><text x={0} y={y + 4} fontSize={10} fill="var(--text-3)" fontFamily="var(--font-mono)">{t}</text></g>;
          })}
          {data.map((d, i) => {
            const h = d.plays ? Math.max(3, (d.plays / max) * (H - 10)) : 0;
            const x = pad + i * bw + 1;
            const w = Math.max(1, bw - 2);
            return (
              <g key={d.day} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1}>
                <rect x={pad + i * bw} y={0} width={bw} height={H} fill="transparent" />
                {h > 0 && <path d={roundedTop(x, H - h, w, h, Math.min(4, w / 2))} fill="var(--accent)" opacity={hover === null || hover === i ? 1 : 0.45} />}
              </g>
            );
          })}
          <text x={pad} y={H + 16} fontSize={10} fill="var(--text-3)" fontFamily="var(--font-mono)">{fmt(data[0].day)}</text>
          <text x={W} y={H + 16} fontSize={10} fill="var(--text-3)" fontFamily="var(--font-mono)" textAnchor="end">{fmt(data[data.length - 1].day)}</text>
        </svg>
        {hover !== null && (
          <div className="chart-tip" style={{ left: `${((pad + (hover + 0.5) * bw) / W) * 100}%` }}>
            <span className="faint">{fmt(data[hover].day)}</span> <strong>{data[hover].plays}</strong> play{data[hover].plays === 1 ? '' : 's'}
          </div>
        )}
      </div>
    </figure>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}
