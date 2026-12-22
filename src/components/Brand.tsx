import { Suspense, lazy, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useReducedMotion } from 'framer-motion';
import { config } from '../config';
import { cx, timecode } from '../lib/util';

const RelicCanvas = lazy(() => import('./Relic'));

/**
 * The Curator's mark: phi, struck through a circle. The same figure that sits
 * in the middle of the wordmark, drawn rather than set, so it keeps its weight
 * at any size.
 */
export function Sigil({ className, strokeWidth = 5, glow = false, title }: { className?: string; strokeWidth?: number; glow?: boolean; title?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={cx('text-signal', glow && 'drop-shadow-[0_0_14px_rgba(224,31,61,0.5)]', className)}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      fill="none"
    >
      <ellipse cx="50" cy="50" rx="27" ry="24" stroke="currentColor" strokeWidth={strokeWidth} />
      <path d="M50 11 L50 89" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
    </svg>
  );
}

/** KRYPT Φ S, cut from brushed metal. */
export function Wordmark({ className, style, glow = false }: { className?: string; style?: CSSProperties; glow?: boolean }) {
  return (
    <span className={cx('wordmark', glow && 'wordmark-glow', className)} style={style}>
      <span aria-hidden>{config.brandLead}</span>
      <span className="phi" aria-hidden>{config.brandPhi}</span>
      <span aria-hidden>{config.brandTail}</span>
      <span className="sr-only">{config.brandPlain}</span>
    </span>
  );
}

/**
 * A line of type that resolves one glyph at a time.
 *
 * Each letter is its own inline-block with its own animation delay; the delay
 * grows with the square root of the index rather than linearly, so a long
 * title lands in roughly the same time as a short one. Words are wrapped so
 * the line still breaks between them and never inside one.
 *
 * The whole string is also present as screen-reader text, because a heading
 * chopped into eighteen spans is not a heading to a screen reader.
 */
export function SplitText({
  text, className, as: Tag = 'span', delay = 0, stagger = 0.045, style,
}: {
  text: string;
  className?: string;
  as?: 'span' | 'h1' | 'h2' | 'h3' | 'p';
  delay?: number;
  stagger?: number;
  style?: CSSProperties;
}) {
  const reduce = useReducedMotion();
  if (reduce) return <Tag className={className} style={style}>{text}</Tag>;
  const words = text.split(' ');
  let i = 0;
  return (
    <Tag className={className} style={style}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {words.map((word, w) => (
          <span key={w} className="inline-block whitespace-nowrap">
            {[...word].map((ch) => {
              const d = delay + Math.sqrt(i++) * stagger;
              return <span key={d + ch} className="glyph" style={{ animationDelay: `${d.toFixed(3)}s` }}>{ch}</span>;
            })}
            {w < words.length - 1 && <span className="glyph" style={{ animationDelay: `${(delay + Math.sqrt(i++) * stagger).toFixed(3)}s` }}>{' '}</span>}
          </span>
        ))}
      </span>
    </Tag>
  );
}

/** A slow pulse with a running timecode: the file is still recording. */
export function RecIndicator({ className, label = 'REC' }: { className?: string; label?: string }) {
  const [t, setT] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    const start = performance.now();
    const id = setInterval(() => setT((performance.now() - start) / 1000), 1000 / 10);
    return () => clearInterval(id);
  }, [reduce]);
  return (
    <div className={cx('inline-flex items-center gap-2.5 font-mono text-[0.68rem] tracking-[0.22em] text-ash', className)} aria-hidden>
      <span className="rec-dot" />
      <span>{label}</span>
      <span className="tabular-nums text-ash-dim">{timecode(t, true)}</span>
    </div>
  );
}

/** Text that resolves out of a blur once, the way a decrypt settles. */
export function DecodeText({ text, className, as: Tag = 'span', trigger = 0, style }: { text: string; className?: string; as?: 'span' | 'h1' | 'h2' | 'h3' | 'p'; trigger?: number; style?: CSSProperties }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    el.classList.remove('is-decoding');
    void el.offsetWidth;
    el.classList.add('is-decoding');
    const id = setTimeout(() => el.classList.remove('is-decoding'), 900);
    return () => clearTimeout(id);
  }, [trigger, reduce]);
  return (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    <Tag ref={ref as any} className={cx('decode', className)} style={style}>
      {text}
    </Tag>
  );
}

/** The cold pool of light the brand stands in. */
export function Horizon({ className }: { className?: string }) {
  return (
    <div className={cx('pointer-events-none absolute inset-0 overflow-hidden', className)} aria-hidden>
      <div className="stage-spot" />
      <div className="horizon" />
      <div className="horizon-line" />
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5 text-xs tracking-[0.1em] text-ash" role="status">
      <span className="h-3 w-3 animate-spin rounded-full border border-line border-t-signal" />
      {label}
    </span>
  );
}

/**
 * The 3D relic, with every reason it might not run handled: reduced motion,
 * no WebGL, a slow device, or a runtime failure inside the canvas.
 */
export function Relic({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    if (reduce) { setAllowed(false); return; }
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      const cores = navigator.hardwareConcurrency ?? 4;
      setAllowed(!!gl && cores >= 2);
    } catch {
      setAllowed(false);
    }
  }, [reduce]);

  if (allowed === false) return <RelicStill className={className} />;
  if (allowed === null) return <div className={className} aria-hidden />;
  return (
    <RelicBoundary fallback={<RelicStill className={className} />}>
      <Suspense fallback={<RelicStill className={className} />}>
        <RelicCanvas className={className} />
      </Suspense>
    </RelicBoundary>
  );
}

/** A still of the same object, drawn in SVG. Used whenever WebGL is off. */
export function RelicStill({ className }: { className?: string }) {
  return (
    <div className={cx('flex items-center justify-center', className)} aria-hidden>
      <svg viewBox="0 0 200 200" className="h-[62%] w-[62%] max-h-[420px] max-w-[420px]">
        <defs>
          <radialGradient id="relic-core" cx="50%" cy="34%">
            <stop offset="0%" stopColor="#23262c" />
            <stop offset="100%" stopColor="#0a0a0c" />
          </radialGradient>
        </defs>
        <g>
          <polygon points="100,18 168,58 168,142 100,182 32,142 32,58" fill="url(#relic-core)" stroke="#e01f3d" strokeWidth="1" strokeOpacity="0.55" />
          <polygon points="100,52 142,76 142,124 100,148 58,124 58,76" fill="none" stroke="#e01f3d" strokeWidth="0.8" strokeOpacity="0.32" />
          <path d="M100 18 L100 52 M32 58 L58 76 M168 58 L142 76 M32 142 L58 124 M168 142 L142 124 M100 182 L100 148" stroke="#e01f3d" strokeWidth="0.7" strokeOpacity="0.25" />
        </g>
      </svg>
    </div>
  );
}

/* A tiny error boundary, so a WebGL failure never takes the page with it. */
import { Component, type ReactNode } from 'react';
class RelicBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
