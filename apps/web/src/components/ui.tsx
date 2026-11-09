import {
  createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState,
  type ReactNode, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';
import { useToasts, dismiss } from '../lib/toast';
import { useImage } from '../lib/offline';
import { coverVar, familyFor } from '../lib/tokens';

// ------------------------------------------------------------------ dialog
export function Dialog({
  open, onClose, title, children, footer, wide, labelledBy, sheet = true, initialFocus,
}: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean; labelledBy?: string; sheet?: boolean; initialFocus?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const first = (initialFocus ? node?.querySelector<HTMLElement>(initialFocus) : null)
      ?? node?.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select, button:not([data-close])')
      ?? node;
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab' && node) trapFocus(e, node);
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  }, [open, onClose, initialFocus]);
  if (!open) return null;
  return createPortal(
    <div className={`scrim${sheet ? ' sheet-mode' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className={`dialog${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy ?? (title ? id : undefined)} tabIndex={-1}>
        {title !== undefined && (
          <div className="dialog-head">
            <h2 id={id} className="dialog-title grow">{title}</h2>
            <button className="icon-btn" data-close onClick={onClose} aria-label="Close"><Icon name="close" /></button>
          </div>
        )}
        {children}
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

function trapFocus(e: KeyboardEvent, root: HTMLElement) {
  const items = [...root.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

// ------------------------------------------------------- confirm / prompt
type ConfirmOpts = { title: string; body?: ReactNode; confirm?: string; danger?: boolean; input?: { label: string; value?: string; placeholder?: string; type?: string } };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<string | boolean | null>>(async () => null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: string | boolean | null) => void }) | null>(null);
  const [value, setValue] = useState('');
  const ask = useCallback((o: ConfirmOpts) => new Promise<string | boolean | null>((resolve) => { setValue(o.input?.value ?? ''); setState({ ...o, resolve }); }), []);
  const close = (v: string | boolean | null) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Dialog
        open={!!state} onClose={() => close(null)} title={state?.title}
        footer={<>
          <button className="btn btn-ghost" onClick={() => close(null)}>Cancel</button>
          <button className={`btn ${state?.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(state?.input ? value : true)} disabled={!!state?.input && !value.trim()}>{state?.confirm ?? 'OK'}</button>
        </>}
      >
        <div className="dialog-body">
          {state?.body && <div className="muted">{state.body}</div>}
          {state?.input && (
            <form className="field" onSubmit={(e) => { e.preventDefault(); if (value.trim()) close(value); }}>
              <label htmlFor="confirm-input">{state.input.label}</label>
              <input id="confirm-input" className="input" type={state.input.type ?? 'text'} value={value} placeholder={state.input.placeholder} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
            </form>
          )}
        </div>
      </Dialog>
    </ConfirmCtx.Provider>
  );
}

export function useConfirm() {
  const ask = useContext(ConfirmCtx);
  return {
    confirm: (o: Omit<ConfirmOpts, 'input'>) => ask(o).then((v) => v === true),
    prompt: (o: ConfirmOpts & { input: NonNullable<ConfirmOpts['input']> }) => ask(o).then((v) => (typeof v === 'string' ? v.trim() : null)),
  };
}

// ------------------------------------------------------------------ menus
export interface MenuItem {
  label?: string;
  icon?: IconName;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  shortcut?: string;
  separator?: boolean;
  heading?: string;
  checked?: boolean;
  submenu?: MenuItem[];
}

export function Popover({ anchor, onClose, children, align = 'start', style, label }: { anchor: DOMRect | { x: number; y: number }; onClose: () => void; children: ReactNode; align?: 'start' | 'end'; style?: CSSProperties; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const a = 'width' in anchor ? anchor : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
    let left = align === 'end' ? a.right - r.width : a.left;
    let top = a.bottom + 6;
    if (top + r.height > innerHeight - 8) top = Math.max(8, a.top - r.height - 6);
    left = Math.max(8, Math.min(innerWidth - r.width - 8, left));
    setPos({ left, top });
  }, [anchor, align]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onScroll = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    setTimeout(() => document.addEventListener('pointerdown', onDown), 0);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onClose);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onClose);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [onClose]);
  return createPortal(
    <div ref={ref} className="popover" role="dialog" aria-label={label} style={{ ...style, left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}>{children}</div>,
    document.body,
  );
}

export function Menu({ items, anchor, onClose, align, label = 'Menu' }: { items: MenuItem[]; anchor: DOMRect | { x: number; y: number }; onClose: () => void; align?: 'start' | 'end'; label?: string }) {
  const [sub, setSub] = useState<{ items: MenuItem[]; rect: DOMRect } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => { listRef.current?.querySelector<HTMLElement>('[role=menuitem]:not([aria-disabled=true])')?.focus(); }, []);
  const onKey = (e: ReactKeyboardEvent) => {
    const els = [...(listRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not([aria-disabled=true]), [role=menuitemcheckbox]') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
    if (e.key === 'Home') { e.preventDefault(); els[0]?.focus(); }
    if (e.key === 'End') { e.preventDefault(); els[els.length - 1]?.focus(); }
    if (e.key === 'Tab') onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} align={align} label={label}>
      <div ref={listRef} role="menu" aria-label={label} onKeyDown={onKey}>
        {items.map((it, i) => {
          if (it.separator) return <div key={i} className="menu-sep" role="separator" />;
          if (it.heading) return <div key={i} className="menu-label eyebrow">{it.heading}</div>;
          const role = it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem';
          return (
            <button
              key={i} role={role} aria-checked={it.checked} aria-disabled={it.disabled || undefined} aria-haspopup={it.submenu ? 'menu' : undefined}
              className={`menu-item${it.danger ? ' danger' : ''}`}
              onClick={(e) => {
                if (it.disabled) return;
                if (it.submenu) { setSub({ items: it.submenu, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() }); return; }
                onClose();
                it.onSelect?.();
              }}
              onKeyDown={(e) => { if (it.submenu && e.key === 'ArrowRight') { e.preventDefault(); setSub({ items: it.submenu, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() }); } }}
            >
              {it.icon ? <Icon name={it.icon} size={18} /> : it.checked !== undefined ? <span style={{ width: 18, display: 'grid', placeItems: 'center' }}>{it.checked && <Icon name="check" size={16} />}</span> : null}
              <span className="grow ellipsis">{it.label}</span>
              {it.shortcut && <span className="kbd">{it.shortcut}</span>}
              {it.submenu && <Icon name="chevron-right" size={16} />}
            </button>
          );
        })}
      </div>
      {sub && <Menu items={sub.items} anchor={new DOMRect(sub.rect.right - 8, sub.rect.top - 6, 0, 0)} onClose={() => { setSub(null); onClose(); }} />}
    </Popover>
  );
}

/** A button that opens a menu. */
export function MenuButton({ items, label, icon = 'more', className = 'icon-btn', children, align = 'end' }: { items: MenuItem[] | (() => MenuItem[]); label: string; icon?: IconName; className?: string; children?: ReactNode; align?: 'start' | 'end' }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  return (
    <>
      <button className={className} aria-label={label} aria-haspopup="menu" aria-expanded={!!rect} onClick={(e) => { e.stopPropagation(); setRect((e.currentTarget as HTMLElement).getBoundingClientRect()); }}>
        {children ?? <Icon name={icon} />}
      </button>
      {rect && <Menu items={typeof items === 'function' ? items() : items} anchor={rect} onClose={() => setRect(null)} align={align} label={label} />}
    </>
  );
}

/** Right-click / long-press context menus. */
export function useContextMenu(items: () => MenuItem[]) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bind = {
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); setAt({ x: e.clientX, y: e.clientY }); },
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      timer.current = setTimeout(() => setAt({ x: t.clientX, y: t.clientY }), 520);
    },
    onTouchEnd: () => { if (timer.current) clearTimeout(timer.current); },
    onTouchMove: () => { if (timer.current) clearTimeout(timer.current); },
  };
  const menu = at ? <Menu items={items()} anchor={at} onClose={() => setAt(null)} /> : null;
  return { bind, menu };
}

// ---------------------------------------------------------------- controls
export function Switch({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; id?: string }) {
  return (
    <span className="switch">
      <input id={id} type="checkbox" role="switch" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden="true" />
    </span>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} aria-pressed={o.value === value} title={o.title} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Range({ value, min, max, step, onChange, label, valueText, accent, style }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string; valueText?: string; accent?: boolean; style?: CSSProperties }) {
  const fill = `${((value - min) / (max - min)) * 100}%`;
  return (
    <input
      type="range" className={`range${accent ? ' accent' : ''}`} min={min} max={max} step={step} value={value} aria-label={label} aria-valuetext={valueText}
      style={{ ...style, ['--fill' as string]: fill }} onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export function Tabs<T extends string>({ value, tabs, onChange, label }: { value: T; tabs: { value: T; label: string; count?: number }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.value} role="tab" className="tab" aria-selected={t.value === value} id={`tab-${t.value}`} aria-controls={`panel-${t.value}`}
          tabIndex={t.value === value ? 0 : -1} onClick={() => onChange(t.value)}
          onKeyDown={(e) => {
            const i = tabs.findIndex((x) => x.value === value);
            if (e.key === 'ArrowRight') onChange(tabs[(i + 1) % tabs.length].value);
            if (e.key === 'ArrowLeft') onChange(tabs[(i - 1 + tabs.length) % tabs.length].value);
          }}
        >
          {t.label}{t.count !== undefined && t.count > 0 && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- media
/**
 * Artwork with a generative fallback: a "scape" — layered horizon lines
 * seeded by the record id, so every project has a recognisable cover.
 */
export function Artwork({ blobId, seed, color, size, className = '', round, src, alt = '' }: { blobId?: string | null; seed: string; color?: string; size?: number | string; className?: string; round?: boolean; src?: string | null; alt?: string }) {
  const url = useImage(blobId, src ?? null);
  return (
    <div className={`art${round ? ' round' : ''} ${className}`} style={{ width: size, ['--art-bg' as string]: coverVar(color) }}>
      {url ? <img src={url} alt={alt} loading="lazy" decoding="async" draggable={false} /> : <GeneratedArt seed={seed} color={coverVar(color)} />}
    </div>
  );
}

function rand(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
}

function GeneratedArt({ seed, color }: { seed: string; color: string }) {
  const r = rand(seed);
  const lines = 9 + Math.floor(r() * 6);
  const ring = { x: 24 + r() * 52, y: 20 + r() * 16, r: 5 + r() * 6 };
  const paths: string[] = [];
  for (let i = 0; i < lines; i++) {
    const y = 44 + i * (54 / lines);
    const amp = (1 - i / lines) * (5 + r() * 11);
    const f = 0.8 + r() * 2.4;
    const ph = r() * Math.PI * 2;
    let d = `M0 ${y.toFixed(2)}`;
    for (let x = 0; x <= 100; x += 2.5) d += ` L${x} ${(y - Math.abs(Math.sin((x / 100) * Math.PI * f + ph)) * amp).toFixed(2)}`;
    paths.push(d);
  }
  const id = `g${seed.replace(/[^a-z0-9]/gi, '').slice(0, 12)}`;
  return (
    <svg className="art-gen" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-product-art-line)" stopOpacity="0.1" />
          <stop offset="0.7" stopColor="var(--color-product-art-line)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={color} />
      <rect width="100" height="100" fill={`url(#${id})`} />
      <circle cx={ring.x} cy={ring.y} r={ring.r} fill="none" stroke="var(--color-product-art-mark)" strokeWidth="0.7" opacity="0.75" />
      {paths.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="var(--color-product-art-line)" strokeWidth={0.35 + (i / lines) * 0.4} opacity={0.18 + (i / lines) * 0.62} />
      ))}
    </svg>
  );
}


export function Avatar({ name, blobId, size }: { name: string; blobId?: string | null; size?: 'sm' }) {
  const url = useImage(blobId);
  const initials = name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase() || '?';
  const fam = familyFor(name);
  return (
    <span className={`avatar${size ? ' ' + size : ''}`} style={{ background: `var(--color-cat-${fam}-surface)`, color: `var(--color-cat-${fam})` }} aria-hidden="true">
      {url ? <img src={url} alt="" /> : initials}
    </span>
  );
}

// ---------------------------------------------------------------- toasts
export function Toasts() {
  const toasts = useToasts();
  return (
    <div className="toasts" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
          {t.tone === 'success' && <Icon name="check" size={18} />}
          <span className="grow">{t.message}</span>
          {t.action && <button onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
          <button aria-label="Dismiss" onClick={() => dismiss(t.id)} style={{ padding: 6 }}><Icon name="close" size={16} /></button>
        </div>
      ))}
    </div>
  );
}

export function Empty({ title, body, action, icon }: { title: string; body?: ReactNode; action?: ReactNode; icon?: IconName }) {
  return (
    <div className="empty enter">
      {icon && <Icon name={icon} size={28} />}
      <h2>{title}</h2>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

/** Announce text to screen readers. */
let liveEl: HTMLElement | null = null;
export function announce(text: string) {
  if (!liveEl) {
    liveEl = document.createElement('div');
    liveEl.className = 'sr-only';
    liveEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(liveEl);
  }
  liveEl.textContent = '';
  setTimeout(() => { if (liveEl) liveEl.textContent = text; }, 30);
}
