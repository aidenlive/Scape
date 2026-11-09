/**
 * Visualizer renderers. Pure canvas drawing shared by the live visualizer
 * and the social video exporter, so exports look exactly like the app.
 */
export type VisualizerMode = 'horizon' | 'rings' | 'bars' | 'grain';

export const VISUALIZER_MODES: { value: VisualizerMode; label: string }[] = [
  { value: 'horizon', label: 'Horizon' },
  { value: 'rings', label: 'Rings' },
  { value: 'bars', label: 'Bars' },
  { value: 'grain', label: 'Grain' },
];

export interface Palette { ink: string; accent: string; bg: string }

export interface VizState {
  bands: Float32Array; // smoothed 0..1 energies
  peaks: Float32Array;
  particles: { x: number; y: number; vx: number; vy: number; life: number; size: number }[];
  bass: number;
  last: number;
}

const BANDS = 96;

export function createVizState(): VizState {
  return { bands: new Float32Array(BANDS), peaks: new Float32Array(BANDS), particles: [], bass: 0, last: 0 };
}

export function readPalette(el: Element): Palette {
  const css = getComputedStyle(el);
  return {
    ink: css.getPropertyValue('--text').trim() || '#EFE9DD',
    accent: css.getPropertyValue('--accent').trim() || '#FF6A3D',
    bg: css.getPropertyValue('--bg').trim() || '#0D0C0A',
  };
}

/** Fold an FFT magnitude array (0..255) into log-spaced, smoothed bands. */
export function updateBands(state: VizState, freq: Uint8Array | null, sampleRate: number, smoothing: number) {
  const n = freq?.length ?? 0;
  const nyq = sampleRate / 2;
  const fMin = 30, fMax = Math.min(16000, nyq);
  for (let b = 0; b < BANDS; b++) {
    let v = 0;
    if (n) {
      const lo = fMin * Math.pow(fMax / fMin, b / BANDS);
      const hi = fMin * Math.pow(fMax / fMin, (b + 1) / BANDS);
      const i0 = Math.max(0, Math.floor((lo / nyq) * n));
      const i1 = Math.min(n - 1, Math.max(i0 + 1, Math.ceil((hi / nyq) * n)));
      let m = 0;
      for (let i = i0; i < i1; i++) m = Math.max(m, freq![i]);
      // Gentle tilt so highs read as clearly as lows.
      v = Math.pow(m / 255, 1.6) * (0.85 + (b / BANDS) * 0.45);
    }
    const prev = state.bands[b];
    state.bands[b] = v > prev ? prev + (v - prev) * 0.6 : prev * smoothing + v * (1 - smoothing);
    state.peaks[b] = Math.max(state.bands[b], state.peaks[b] - 0.008);
  }
  let bass = 0;
  for (let b = 0; b < 12; b++) bass += state.bands[b];
  state.bass = state.bass * 0.7 + (bass / 12) * 0.3;
}

function band(state: VizState, x: number): number {
  const f = Math.max(0, Math.min(1, x)) * (BANDS - 1);
  const i = Math.floor(f);
  const t = f - i;
  return state.bands[i] * (1 - t) + state.bands[Math.min(BANDS - 1, i + 1)] * t;
}

export function drawFrame(g: CanvasRenderingContext2D, w: number, h: number, mode: VisualizerMode, state: VizState, pal: Palette, t: number, opts: { clear?: boolean; area?: { x: number; y: number; w: number; h: number } } = {}) {
  const a = opts.area ?? { x: 0, y: 0, w, h };
  if (opts.clear !== false) g.clearRect(a.x, a.y, a.w, a.h);
  g.save();
  g.beginPath();
  g.rect(a.x, a.y, a.w, a.h);
  g.clip();
  g.translate(a.x, a.y);
  const W = a.w, H = a.h;
  const unit = Math.min(W, H);
  switch (mode) {
    case 'horizon': {
      const horizon = H * 0.58;
      const sunR = unit * (0.09 + state.bass * 0.06);
      g.fillStyle = pal.accent;
      g.globalAlpha = 0.95;
      g.beginPath();
      g.arc(W * 0.5, horizon - unit * 0.17, sunR, 0, Math.PI * 2);
      g.fill();
      const layers = 9;
      for (let l = 0; l < layers; l++) {
        const depth = l / (layers - 1); // 0 = far, 1 = near
        const base = horizon + depth * depth * (H - horizon) * 0.92;
        const amp = unit * (0.05 + depth * 0.22);
        const shift = (l * 0.137 + t * 0.00002 * (1 + depth)) % 1;
        g.beginPath();
        for (let x = 0; x <= W; x += Math.max(2, W / 240)) {
          const u = x / W;
          const mirror = Math.abs(u - 0.5) * 2; // centre = lows
          const e = band(state, ((1 - mirror) * 0.75 + shift * 0.25) % 1);
          const swell = Math.pow(Math.sin(u * Math.PI), 1.5);
          const y = base - e * amp * (0.35 + swell) - Math.sin(u * 9 + l * 1.7 + t * 0.0004) * amp * 0.04;
          if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        // Occlude what is behind with the background, then stroke.
        g.lineTo(W, H); g.lineTo(0, H); g.closePath();
        g.globalAlpha = 1;
        g.fillStyle = pal.bg;
        g.fill();
        g.strokeStyle = pal.ink;
        g.globalAlpha = 0.25 + depth * 0.7;
        g.lineWidth = Math.max(1, unit * (0.0015 + depth * 0.003));
        g.stroke();
      }
      break;
    }
    case 'rings': {
      const cx = W / 2, cy = H / 2;
      const rings = 7;
      for (let r = 0; r < rings; r++) {
        const k = r / (rings - 1);
        const R = unit * (0.1 + k * 0.32);
        g.beginPath();
        const steps = 180;
        for (let i = 0; i <= steps; i++) {
          const ang = (i / steps) * Math.PI * 2;
          const u = Math.abs(((i / steps) * 2) % 2 - 1); // symmetric around the circle
          const e = band(state, (u * 0.8 + k * 0.2) % 1);
          const rr = R + e * unit * (0.05 + k * 0.08) * (r === rings - 1 ? 1.3 : 1);
          const x = cx + Math.cos(ang - Math.PI / 2 + t * 0.00005 * (r % 2 ? 1 : -1)) * rr;
          const y = cy + Math.sin(ang - Math.PI / 2 + t * 0.00005 * (r % 2 ? 1 : -1)) * rr;
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.closePath();
        g.strokeStyle = r === rings - 1 ? pal.accent : pal.ink;
        g.globalAlpha = r === rings - 1 ? 0.95 : 0.2 + k * 0.6;
        g.lineWidth = Math.max(1, unit * (r === rings - 1 ? 0.005 : 0.0025));
        g.stroke();
      }
      g.globalAlpha = 1;
      g.fillStyle = pal.accent;
      g.beginPath();
      g.arc(cx, cy, unit * (0.035 + state.bass * 0.05), 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'bars': {
      const n = Math.min(BANDS, Math.max(24, Math.floor(W / 9)));
      const gap = W / n;
      const bw = Math.max(1, gap * 0.34);
      const mid = H / 2;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const mirror = Math.abs(u - 0.5) * 2;
        const e = band(state, mirror);
        const pk = state.peaks[Math.floor(mirror * (BANDS - 1))];
        const bh = Math.max(unit * 0.004, e * H * 0.42);
        const x = i * gap + (gap - bw) / 2;
        g.globalAlpha = 0.45 + e * 0.55;
        g.fillStyle = pal.ink;
        g.fillRect(x, mid - bh, bw, bh * 2);
        g.globalAlpha = 0.9;
        g.fillStyle = pal.accent;
        const py = pk * H * 0.42 + unit * 0.012;
        g.fillRect(x, mid - py, bw, Math.max(1, unit * 0.003));
        g.fillRect(x, mid + py, bw, Math.max(1, unit * 0.003));
      }
      break;
    }
    case 'grain': {
      const dt = Math.min(64, t - state.last || 16);
      const energy = state.bands.reduce((s, v) => s + v, 0) / BANDS;
      const spawn = Math.floor(2 + energy * 26 + state.bass * 20);
      for (let i = 0; i < spawn && state.particles.length < 1600; i++) {
        const u = Math.random();
        const e = band(state, Math.abs(u - 0.5) * 2);
        state.particles.push({ x: u * W, y: H * 0.72, vx: (Math.random() - 0.5) * 0.04 * unit / 100, vy: -(0.02 + e * 0.35 + Math.random() * 0.05) * unit / 100, life: 1, size: 0.6 + Math.random() * 1.6 + e * 2 });
      }
      g.fillStyle = pal.ink;
      for (const p of state.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy *= 0.995;
        p.life -= dt / 2600;
      }
      state.particles = state.particles.filter((p) => p.life > 0 && p.y > -10);
      for (const p of state.particles) {
        g.globalAlpha = Math.max(0, p.life) * 0.85;
        g.fillRect(p.x, p.y, p.size * unit / 600, p.size * unit / 600);
      }
      g.globalAlpha = 1;
      g.strokeStyle = pal.accent;
      g.lineWidth = Math.max(1, unit * 0.003);
      g.beginPath();
      for (let x = 0; x <= W; x += Math.max(2, W / 200)) {
        const u = x / W;
        const y = H * 0.72 - band(state, Math.abs(u - 0.5) * 2) * unit * 0.06;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      break;
    }
  }
  g.restore();
  g.globalAlpha = 1;
  state.last = t;
}
