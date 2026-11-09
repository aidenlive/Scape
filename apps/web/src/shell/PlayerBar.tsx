import { formatTime } from '@aidenlive/scape-core';
import { engine, usePlayer, usePosition } from '../audio/engine';
import { Icon } from '../components/Icon';
import { Artwork, Range } from '../components/ui';
import { Waveform } from '../components/Waveform';
import { store } from '../lib/store';
import { haptic } from '../lib/platform';

export function PlayerBar({ onOpen }: { onOpen: () => void }) {
  const p = usePlayer();
  const c = p.current;
  if (!c) return null;
  const project = store.get('projects', store.get('tracks', c.trackId)?.projectId);
  return (
    <section className="playerbar" aria-label="Player">
      <div className="now">
        <button className="now-open" onClick={onOpen} aria-label={`Open now playing: ${c.title}`}>
          <Artwork src={c.artworkUrl} seed={project?.id ?? c.trackId} color={project?.color} size={48} />
          <span className="col" style={{ gap: 0, minWidth: 0 }}>
            <span className="ellipsis" style={{ fontWeight: 600, fontSize: 'var(--fs-2)' }}>{c.title}</span>
            <span className="ellipsis faint" style={{ fontSize: 'var(--fs-1)' }}>
              {c.artist}{c.artist ? ' · ' : ''}<span className="mono">{c.versionLabel}</span>
              {p.source === 'offline' && <> · <Icon name="check-circle" size={11} style={{ display: 'inline', verticalAlign: -1 }} label="Playing offline copy" /></>}
            </span>
          </span>
        </button>
      </div>
      <div className="center">
        <div className="transport">
          <button className={`icon-btn sm hide-narrow${p.shuffle ? ' on' : ''}`} aria-pressed={p.shuffle} aria-label="Shuffle" onClick={() => engine.setShuffle(!p.shuffle)}><Icon name="shuffle" size={18} /></button>
          <button className="icon-btn hide-narrow" aria-label="Previous" onClick={() => void engine.previous()}><Icon name="prev" /></button>
          <button className="play-btn" aria-label={p.playing ? 'Pause' : 'Play'} onClick={() => { haptic(); engine.toggle(); }}>
            {p.buffering && p.playing ? <span className="spinner" style={{ borderTopColor: 'var(--bg)' }} /> : <Icon name={p.playing ? 'pause' : 'play'} size={20} />}
          </button>
          <button className="icon-btn" aria-label="Next" onClick={() => void engine.next()}><Icon name="next" /></button>
          <button
            className={`icon-btn sm hide-narrow${p.repeat !== 'off' ? ' on' : ''}`} aria-label={`Repeat: ${p.repeat}`} aria-pressed={p.repeat !== 'off'}
            onClick={() => engine.setRepeat(p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off')}
          ><Icon name={p.repeat === 'one' ? 'repeat-one' : 'repeat'} size={18} /></button>
        </div>
        <Scrub />
      </div>
      <div className="right">
        {p.error && <span className="danger-text ellipsis" role="alert" style={{ fontSize: 'var(--fs-1)', maxWidth: 160 }}>{p.error}</span>}
        <PlaybackBadges />
        <button className={`icon-btn sm${p.loop?.enabled ? ' on' : ''}`} aria-pressed={!!p.loop?.enabled} aria-label="Loop region" title="Loop (L)" onClick={() => engine.toggleLoop()}><Icon name="loop" size={18} /></button>
        <button className="icon-btn sm" aria-label={p.muted ? 'Unmute' : 'Mute'} onClick={() => engine.toggleMute()}><Icon name={p.muted || p.volume === 0 ? 'volume-off' : 'volume'} size={18} /></button>
        <div className="vol"><Range value={p.muted ? 0 : p.volume} min={0} max={1} step={0.01} onChange={(v) => engine.setVolume(v)} label="Volume" valueText={`${Math.round(p.volume * 100)}%`} /></div>
        <button className="icon-btn sm" aria-label="Expand player" onClick={onOpen}><Icon name="chevron-up" size={18} /></button>
      </div>
      <MiniProgress />
    </section>
  );
}

function Scrub() {
  const p = usePlayer();
  const pos = usePosition();
  const c = p.current!;
  return (
    <div className="scrub">
      <span className="time">{formatTime(pos)}</span>
      <Waveform
        className="mini-wave" peaks={c.peaks ?? []} duration={p.duration} versionId={c.versionId} height={28}
        loop={p.loop} trim={{ start: c.trimStart, end: c.trimEnd }} onSeek={(t) => engine.seek(t)} label="Seek"
        onRegion={(a, b) => engine.setLoop({ a, b, enabled: true })}
      />
      <span className="time end">{formatTime(p.duration)}</span>
    </div>
  );
}

function MiniProgress() {
  const p = usePlayer();
  const pos = usePosition();
  return <div className="mini-progress" aria-hidden="true"><i style={{ width: `${p.duration ? (pos / p.duration) * 100 : 0}%` }} /></div>;
}

function PlaybackBadges() {
  const p = usePlayer();
  const parts: string[] = [];
  if (p.pitch) parts.push(`${p.pitch > 0 ? '+' : ''}${p.pitch.toFixed(Number.isInteger(p.pitch) ? 0 : 1)} st`);
  if (p.tempo !== 1) parts.push(`${Math.round(p.tempo * 100)}%`);
  if (p.speed !== 1) parts.push(`${p.speed.toFixed(2)}×`);
  if (!parts.length) return null;
  return <button className="badge accent" onClick={() => engine.resetPlayback()} title="Reset pitch, tempo and speed">{parts.join(' · ')} <Icon name="close" size={11} /></button>;
}
