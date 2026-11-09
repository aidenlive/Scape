import { Icon } from '../components/Icon';
import { haptic } from '../lib/platform';

/**
 * Narrow-layout floating dock: exactly two controls — the menu on the left,
 * the primary action (upload) on the right. Playback lives in its own bar.
 */
export function Dock({ onMenu }: { onMenu: () => void }) {
  return (
    <div className="dock">
      <button className="dock-btn" aria-label="Open navigation" onClick={() => { haptic(); onMenu(); }}><Icon name="menu" size={22} /></button>
      <button className="dock-btn primary" aria-label="Upload music" onClick={() => { haptic(); document.getElementById('global-upload')?.click(); }}><Icon name="plus" size={24} /></button>
    </div>
  );
}
