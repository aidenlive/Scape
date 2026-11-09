import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { formatTime } from '@aidenlive/scape-core';
import { engine, usePlayer, usePosition } from '../audio/engine';
import { Icon } from '../components/Icon';
import { Artwork, Range, Segmented, MenuButton } from '../components/ui';
import { Waveform } from '../components/Waveform';
import { PlaybackControls } from '../components/PlaybackControls';
import { store, trackArtwork, trackVersions } from '../lib/store';
import { queueItemFor } from '../lib/playback';
import { Visualizer, VISUALIZER_MODES, type VisualizerMode } from '../visualizer/Visualizer';
import { ShareExportDialog } from '../visualizer/ShareExport';
import { haptic } from '../lib/platform';
import { coverVar } from '../lib/tokens';

export function NowPlaying({ open, onClose }: { open: boolean; onClose: () => void }) {
  const p = usePlayer();
  const [view, setView] = useState<'art' | 'visual'>(() => (localStorage.getItem('scape.npView') as 'art' | 'visual') ?? 'art');
  const [mode, setMode] = useState<VisualizerMode>(() => (localStorage.getItem('scape.vizMode') as VisualizerMode) ?? 'horizon');
  const [side, setSide] = useState<'controls' | 'queue'>('controls');
  const [exporting, setExporting] = useState(false);
  useEffect(() => { localStorage.setItem('scape.npView', view); localStorage.setItem('scape.vizMode', mode); }, [view, mode]);
  useEffect(() => {
    const onViz = () => setView((v) => (v === 'visual' ? 'art' : 'visual'));
    window.addEventListener('scape:visualizer', onViz);
    return () => window.removeEventListener('scape:visualizer', onViz);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const c = p.current;
  const t = c ? store.get('tracks', c.trackId) : undefined;
  const proj = t ? store.get('projects', t.projectId) : undefined;
  const versions = c ? trackVersions(c.trackId) : [];

  return createPortal(
    <div className="nowplaying" role="dialog" aria-modal="true" aria-label="Now playing">
      <div className="np-bg" aria-hidden="true" style={{ ['--np-color' as string]: coverVar(proj?.color) }} />
      <header className="np-head">
        <button className="icon-btn" onClick={onClose} aria-label="Close now playing"><Icon name="chevron-down" /></button>
        <div className="col grow" style={{ gap: 0, alignItems: 'center', minWidth: 0 }}>
          <span className="eyebrow">Playing from</span>
          <span className="ellipsis" style={{ fontSize: 'var(--fs-2)', fontWeight: 550 }}>{c?.context?.title ?? '—'}</span>
        </div>
        <MenuButton label="Now playing options" className="icon-btn" items={[
          { label: view === 'visual' ? 'Show artwork' : 'Show visualizer', icon: 'visualizer', shortcut: 'V', onSelect: () => setView(view === 'visual' ? 'art' : 'visual') },
          { heading: 'Visualizer' },
          ...VISUALIZER_MODES.map((m) => ({ label: m.label, checked: mode === m.value, onSelect: () => { setMode(m.value); setView('visual'); } })),
          { separator: true },
          { label: 'Export video for social…', icon: 'film', disabled: !c, onSelect: () => setExporting(true) },
          ...(c ? [{ label: 'Go to track', icon: 'wave' as const, onSelect: () => { onClose(); location.assign(`/track/${c.trackId}`); } }] : []),
        ]} />
      </header>

      {!c ? (
        <div className="empty"><h2>Nothing playing</h2><p>Pick something from your library.</p></div>
      ) : (
        <div className="np-body">
          <div className="np-stage">
            <div className="np-visual">
              {view === 'visual' ? <Visualizer mode={mode} className="np-viz" /> : <Artwork blobId={trackArtwork(c.trackId)} src={c.artworkUrl} seed={proj?.id ?? c.trackId} color={proj?.color} className="np-art" />}
            </div>
            <div className="np-title">
              <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
                <Link to={`/track/${c.trackId}`} onClick={onClose} className="display display-m ellipsis" style={{ display: 'block' }}>{c.title}</Link>
                <span className="muted ellipsis">{c.artist}</span>
              </div>
              {versions.length > 1 && (
                <Segmented label="Version" value={c.versionId} onChange={(vid) => { const item = queueItemFor(c.trackId, vid); if (item) void engine.setQueue([item], 0, { at: engine.position, autoplay: p.playing }); }}
                  options={versions.slice(-4).map((v) => ({ value: v.id, label: <span className="mono">{v.label}</span>, title: v.filename }))} />
              )}
            </div>
            <NPWave />
            <div className="np-transport">
              <button className={`icon-btn${p.shuffle ? ' on' : ''}`} aria-pressed={p.shuffle} aria-label="Shuffle" onClick={() => engine.setShuffle(!p.shuffle)}><Icon name="shuffle" /></button>
              <button className="icon-btn lg" aria-label={`Back ${store.session().settings.playback.skipSeconds} seconds`} onClick={() => engine.skip(-store.session().settings.playback.skipSeconds)}><Icon name="undo" /></button>
              <button className="icon-btn lg" aria-label="Previous" onClick={() => void engine.previous()}><Icon name="prev" size={26} /></button>
              <button className="play-btn xl" aria-label={p.playing ? 'Pause' : 'Play'} onClick={() => { haptic('medium'); engine.toggle(); }}><Icon name={p.playing ? 'pause' : 'play'} size={30} /></button>
              <button className="icon-btn lg" aria-label="Next" onClick={() => void engine.next()}><Icon name="next" size={26} /></button>
              <button className="icon-btn lg" aria-label={`Forward ${store.session().settings.playback.skipSeconds} seconds`} onClick={() => engine.skip(store.session().settings.playback.skipSeconds)}><Icon name="redo" /></button>
              <button className={`icon-btn${p.repeat !== 'off' ? ' on' : ''}`} aria-pressed={p.repeat !== 'off'} aria-label={`Repeat: ${p.repeat}`} onClick={() => engine.setRepeat(p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off')}><Icon name={p.repeat === 'one' ? 'repeat-one' : 'repeat'} /></button>
            </div>
            <div className="row" style={{ maxWidth: 360, margin: '0 auto', width: '100%' }}>
              <Icon name="volume-off" size={16} />
              <Range value={p.muted ? 0 : p.volume} min={0} max={1} step={0.01} onChange={(v) => engine.setVolume(v)} label="Volume" valueText={`${Math.round(p.volume * 100)}%`} />
              <Icon name="volume" size={16} />
            </div>
          </div>
          <aside className="np-side">
            <Segmented label="Panel" value={side} onChange={setSide} options={[{ value: 'controls', label: 'Practice' }, { value: 'queue', label: `Queue · ${p.queue.length}` }]} />
            {side === 'controls' ? (
              <>
                <PlaybackControls />
                {p.stems && (
                  <div className="panel panel-pad col">
                    <span className="eyebrow">Stems</span>
                    {p.stems.sources.map((s) => {
                      const m = p.stems!.mix[s.id];
                      return (
                        <div key={s.id} className="row">
                          <span className="grow" style={{ textTransform: 'capitalize' }}>{s.name.replace('_', ' ')}</span>
                          <button className="chip" aria-pressed={m?.mute} onClick={() => engine.setStemMix(s.id, { mute: !m?.mute })}>M</button>
                          <button className="chip" aria-pressed={m?.solo} onClick={() => engine.setStemMix(s.id, { solo: !m?.solo })}>S</button>
                        </div>
                      );
                    })}
                    <button className="btn btn-sm" onClick={() => void engine.setStems(null)}>Full mix</button>
                  </div>
                )}
              </>
            ) : <Queue />}
          </aside>
        </div>
      )}
      {c && <ShareExportDialog open={exporting} onClose={() => setExporting(false)} trackId={c.trackId} versionId={c.versionId} />}
    </div>,
    document.body,
  );
}

function NPWave() {
  const p = usePlayer();
  const pos = usePosition();
  const c = p.current!;
  const comments = [...store.table('comments').values()].filter((x) => x.trackId === c.trackId && !x.deletedAt && x.at !== null && !x.resolved);
  return (
    <div className="col" style={{ gap: 6 }}>
      <Waveform peaks={c.peaks ?? []} duration={p.duration} versionId={c.versionId} height={72} loop={p.loop} trim={{ start: c.trimStart, end: c.trimEnd }}
        markers={comments.map((x) => ({ id: x.id, at: x.at!, label: `${x.authorName}: ${x.body}` }))}
        onSeek={(t) => engine.seek(t)} onRegion={(a, b) => engine.setLoop({ a, b, enabled: true })} onMarker={(m) => engine.seek(m.at)} label="Seek" />
      <div className="row between mono faint" style={{ fontSize: 12 }}><span>{formatTime(pos)}</span><span>-{formatTime(Math.max(0, p.duration - pos))}</span></div>
    </div>
  );
}

function Queue() {
  const p = usePlayer();
  const [drag, setDrag] = useState<number | null>(null);
  return (
    <ol className="queue" aria-label="Queue">
      {p.queue.map((q, i) => (
        <li key={q.versionId + i} className={`queue-item${i === p.index ? ' active' : ''}`} draggable
          onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null && drag !== i) engine.moveInQueue(drag, i); setDrag(null); }}>
          <button className="row grow" style={{ gap: 10, minWidth: 0, textAlign: 'left' }} onClick={() => void engine.setQueue(p.queue, i)}>
            <span className="mono faint" style={{ width: 20, fontSize: 11 }}>{i === p.index ? <span className={`eq${p.playing ? '' : ' paused'}`}><i /><i /><i /></span> : i + 1}</span>
            <span className="col grow" style={{ gap: 0, minWidth: 0 }}><span className="ellipsis" style={{ fontWeight: 550 }}>{q.title}</span><span className="faint ellipsis" style={{ fontSize: 'var(--fs-1)' }}>{q.versionLabel} · {formatTime(q.duration)}</span></span>
          </button>
          {i !== p.index && <button className="icon-btn sm" aria-label={`Remove ${q.title} from queue`} onClick={() => engine.removeFromQueue(i)}><Icon name="close" size={14} /></button>}
        </li>
      ))}
    </ol>
  );
}
