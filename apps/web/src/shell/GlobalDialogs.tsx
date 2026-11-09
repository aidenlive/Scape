import { useEffect, useState } from 'react';
import type { ShareTargetType } from '@aidenlive/scape-core';
import { DEFAULT_SHORTCUTS } from '@aidenlive/scape-core';
import { ShareDialog } from '../screens/ShareDialog';
import { MoveTracksDialog } from '../components/library';
import { Dialog } from '../components/ui';
import { SHORTCUT_LABELS, prettyCombo } from './shortcuts';
import { useSettings } from '../lib/store';

/** Dialogs opened from anywhere via window events (menus, shortcuts). */
export function GlobalDialogs() {
  const [share, setShare] = useState<{ targetType: ShareTargetType; targetId: string } | null>(null);
  const [move, setMove] = useState<string[] | null>(null);
  const [help, setHelp] = useState(false);
  const settings = useSettings();
  useEffect(() => {
    const onShare = (e: Event) => setShare((e as CustomEvent).detail);
    const onMove = (e: Event) => setMove((e as CustomEvent).detail.ids);
    const onHelp = () => setHelp(true);
    window.addEventListener('scape:share', onShare);
    window.addEventListener('scape:move-tracks', onMove);
    window.addEventListener('scape:shortcuts-help', onHelp);
    return () => {
      window.removeEventListener('scape:share', onShare);
      window.removeEventListener('scape:move-tracks', onMove);
      window.removeEventListener('scape:shortcuts-help', onHelp);
    };
  }, []);
  return (
    <>
      {share && <ShareDialog open targetType={share.targetType} targetId={share.targetId} onClose={() => setShare(null)} />}
      <MoveTracksDialog open={!!move} ids={move ?? []} onClose={() => setMove(null)} />
      <Dialog open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts" wide>
        <div className="dialog-body">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '4px 24px' }}>
            {Object.keys(DEFAULT_SHORTCUTS).map((k) => (
              <div key={k} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                <span>{SHORTCUT_LABELS[k] ?? k}</span>
                <span className="kbd">{prettyCombo(settings.shortcuts[k] ?? DEFAULT_SHORTCUTS[k])}</span>
              </div>
            ))}
          </div>
          <p className="faint">Shift-drag on any waveform to select a loop region. Customise shortcuts in Settings → Shortcuts.</p>
        </div>
      </Dialog>
    </>
  );
}
