import { formatTime } from '@aidenlive/scape-core';
import { engine, usePlayer, usePosition } from '../audio/engine';
import { useSettings } from '../lib/store';
import { Icon } from './Icon';
import { Range } from './ui';

/** Pitch, tempo, varispeed and A–B loop controls. Shared by Track and Now Playing. */
export function PlaybackControls({ compact }: { compact?: boolean }) {
  const p = usePlayer();
  const settings = useSettings();
  const cents = settings.playback.pitchStep === 'cent';
  const pos = usePosition();
  const fmtPitch = (v: number) => `${v > 0 ? '+' : ''}${cents ? v.toFixed(1) : Math.round(v)} st`;
  const disabled = !p.current;
  return (
    <div className={`pb-controls${compact ? ' compact' : ''}`} role="group" aria-label="Playback controls">
      <Control
        icon="pitch" label="Pitch" value={fmtPitch(p.pitch)} reset={p.pitch !== 0} onReset={() => engine.setPitch(0)}
        onDec={() => engine.setPitch(p.pitch - (cents ? 0.1 : 1))} onInc={() => engine.setPitch(p.pitch + (cents ? 0.1 : 1))} disabled={disabled}
      >
        <Range min={-12} max={12} step={cents ? 0.1 : 1} value={p.pitch} onChange={(v) => engine.setPitch(v)} label="Pitch in semitones" valueText={fmtPitch(p.pitch)} accent={p.pitch !== 0} />
      </Control>
      <Control
        icon="tempo" label="Tempo" value={`${Math.round(p.tempo * 100)}%`} reset={p.tempo !== 1} onReset={() => engine.setTempo(1)}
        onDec={() => engine.setTempo(p.tempo - 0.05)} onInc={() => engine.setTempo(p.tempo + 0.05)} disabled={disabled} hint="Time-stretch · pitch preserved"
      >
        <Range min={0.5} max={2} step={0.01} value={p.tempo} onChange={(v) => engine.setTempo(v)} label="Tempo" valueText={`${Math.round(p.tempo * 100)} percent`} accent={p.tempo !== 1} />
      </Control>
      <Control
        icon="wave" label="Speed" value={`${p.speed.toFixed(2)}×`} reset={p.speed !== 1} onReset={() => engine.setSpeed(1)}
        onDec={() => engine.setSpeed(p.speed - 0.05)} onInc={() => engine.setSpeed(p.speed + 0.05)} disabled={disabled} hint="Varispeed · like tape"
      >
        <Range min={0.5} max={2} step={0.01} value={p.speed} onChange={(v) => engine.setSpeed(v)} label="Speed" valueText={`${p.speed.toFixed(2)} times`} accent={p.speed !== 1} />
      </Control>
      <div className="pb-control">
        <div className="pb-head"><Icon name="loop" size={16} /><span>Loop</span><span className="grow" /><span className="mono">{p.loop ? `${formatTime(p.loop.a, { tenths: true })} – ${formatTime(p.loop.b, { tenths: true })}` : 'off'}</span></div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn btn-sm" onClick={() => engine.setLoopIn()} disabled={disabled} title="Set loop start ([)">A · {formatTime(pos)}</button>
          <button className="btn btn-sm" onClick={() => engine.setLoopOut()} disabled={disabled} title="Set loop end (])">B</button>
          <button className={`btn btn-sm${p.loop?.enabled ? ' btn-contrast' : ''}`} aria-pressed={!!p.loop?.enabled} onClick={() => engine.toggleLoop()} disabled={disabled}>{p.loop?.enabled ? 'Looping' : 'Loop'}</button>
          {p.loop && <button className="icon-btn sm" aria-label="Clear loop" onClick={() => engine.setLoop(null)}><Icon name="close" size={14} /></button>}
        </div>
      </div>
    </div>
  );
}

function Control({ icon, label, value, children, reset, onReset, onDec, onInc, disabled, hint }: {
  icon: 'pitch' | 'tempo' | 'wave'; label: string; value: string; children: React.ReactNode; reset: boolean; onReset: () => void; onDec: () => void; onInc: () => void; disabled?: boolean; hint?: string;
}) {
  return (
    <div className="pb-control" aria-disabled={disabled}>
      <div className="pb-head">
        <Icon name={icon} size={16} /><span>{label}</span>
        {hint && <span className="faint hide-narrow" style={{ fontSize: 11 }}>{hint}</span>}
        <span className="grow" />
        {reset && <button className="badge accent" onClick={onReset} aria-label={`Reset ${label}`}>reset</button>}
        <span className="mono">{value}</span>
      </div>
      <div className="row" style={{ gap: 6 }}>
        <button className="icon-btn sm" aria-label={`Decrease ${label}`} onClick={onDec} disabled={disabled}><Icon name="minus" size={16} /></button>
        <div className="grow">{children}</div>
        <button className="icon-btn sm" aria-label={`Increase ${label}`} onClick={onInc} disabled={disabled}><Icon name="plus" size={16} /></button>
      </div>
    </div>
  );
}
