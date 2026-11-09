import { useEffect, useRef, type CSSProperties } from 'react';
import { engine } from '../audio/engine';
import { createVizState, drawFrame, readPalette, updateBands, type VisualizerMode } from './draw';

export { VISUALIZER_MODES, type VisualizerMode } from './draw';

/**
 * Live visualizer driven by the engine's analyser. Requests the Web Audio
 * graph while mounted. With reduced motion it renders a calm, slow update.
 */
export function Visualizer({ mode, className, style }: { mode: VisualizerMode; className?: string; style?: CSSProperties }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    engine.requestGraph('visualizer');
    const c = canvas.current!;
    const g = c.getContext('2d')!;
    const state = createVizState();
    let w = 0, h = 0, raf = 0, lastDraw = 0;
    let freq: Uint8Array<ArrayBuffer> | null = null;
    const resize = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(c);
    resize();
    let pal = readPalette(c);
    const themeObs = new MutationObserver(() => { pal = readPalette(c); });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const reduced = document.documentElement.dataset.motion === 'reduce';
      if (reduced && t - lastDraw < 250) return;
      lastDraw = t;
      const an = engine.analyser;
      if (an) {
        if (!freq || freq.length !== an.frequencyBinCount) freq = new Uint8Array(an.frequencyBinCount);
        if (engine.state.playing) an.getByteFrequencyData(freq); else freq.fill(0);
      }
      updateBands(state, freq, engine.analyser?.context.sampleRate ?? 48000, reduced ? 0.95 : 0.86);
      drawFrame(g, w, h, modeRef.current, state, pal, reduced ? 0 : t);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      themeObs.disconnect();
      engine.releaseGraph('visualizer');
    };
  }, []);

  return <canvas ref={canvas} className={className} style={{ width: '100%', height: '100%', display: 'block', ...style }} role="img" aria-label={`${mode} visualizer responding to the music`} />;
}
