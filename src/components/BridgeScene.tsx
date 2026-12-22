/**
 * STAGE 1 — the bridge, drawn, animated and dragged.
 *
 * This is a diagram of the problem, not a solver: the four speakers wait on the
 * near bank with their crossing times, the lantern throws light around whoever
 * is holding it, and the player can walk a pair across to feel the rules. It
 * never plays the optimal solution and never shows a total, so nothing here
 * gives the answer away.
 *
 * HOW IT IS BUILT
 *
 * Every moving thing is positioned with `transform: translate3d`, written
 * straight to the DOM from one requestAnimationFrame loop. React state changes
 * only when the *game* changes — a selection, a committed crossing — never
 * while a finger is down. So a drag costs no re-renders at all, and the only
 * work per frame is a handful of transform writes the compositor can take.
 *
 * Positions are springs, not transitions: each token carries a position and a
 * velocity and is pulled toward its target by a critically-damped spring. That
 * is what removes the choppiness. Picking a token up does not cancel and
 * restart a CSS transition, it just moves the target, so there is no snap, no
 * jump and no flicker when the state changes mid-flight.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { RotateCcw } from 'lucide-react';
import { cx } from '../lib/util';

interface Walker { id: string; name: string; minutes: number }
const WALKERS: Walker[] = [
  { id: 'ira', name: 'Ira', minutes: 1 },
  { id: 'dev', name: 'Dev', minutes: 3 },
  { id: 'elena', name: 'Elena', minutes: 6 },
  { id: 'arjun', name: 'Arjun', minutes: 8 },
];

type Side = 'near' | 'far';
const other = (s: Side): Side => (s === 'near' ? 'far' : 'near');

/* ------------------------------------------------------------------ layout */
/* Normalised 0..1 across the scene, so the same numbers work at any size. */
const BANK = { near: 0.185, far: 0.815 };
const DECK_Y = 0.5;       // where a token sits on its bank

/**
 * How a bank arranges whoever is standing on it.
 *
 * Four tokens across a 720px scene is comfortable; across a 340px phone it is
 * not, so below that the bank stacks them two by two instead of letting them
 * overlap. The step is always derived from the measured token width, so the
 * tokens cannot touch at any size.
 */
function bankLayout(sceneW: number, tokenW: number) {
  const step = (tokenW + 10) / Math.max(1, sceneW);   // normalised, never less than a token
  const stacked = sceneW < 520;
  // a stacked bank sits higher, so its lower row clears the venue marker
  return { cols: stacked ? 2 : 4, step: Math.max(step, 0.085), rowStep: 0.22, deckY: stacked ? 0.42 : DECK_Y };
}

/** Where walker `id` belongs right now, in normalised scene coordinates. */
function restingPlace(id: string, side: Side, order: string[], L: ReturnType<typeof bankLayout>) {
  const i = Math.max(0, order.indexOf(id));
  const n = Math.max(1, order.length);
  const cols = Math.min(L.cols, n);
  const rows = Math.ceil(n / cols);
  const col = i % cols;
  const row = Math.floor(i / cols);
  const inRow = Math.min(cols, n - row * cols);
  // centre each row on the bank, and centre the rows on the deck
  const x = BANK[side] + (col - (inRow - 1) / 2) * L.step;
  const y = L.deckY + (row - (rows - 1) / 2) * L.rowStep;
  return { x, y };
}

/* ------------------------------------------------------------------ spring */
interface Node { x: number; y: number; vx: number; vy: number; tx: number; ty: number }

/** Critically damped, frame-rate independent. */
function step(n: Node, dt: number, stiffness: number, damping: number) {
  // sub-step so a dropped frame cannot make the spring explode
  const steps = Math.min(4, Math.max(1, Math.ceil(dt / 0.016)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    n.vx += (-stiffness * (n.x - n.tx) - damping * n.vx) * h;
    n.vy += (-stiffness * (n.y - n.ty) - damping * n.vy) * h;
    n.x += n.vx * h;
    n.y += n.vy * h;
  }
}

export function BridgeScene() {
  const reduce = useReducedMotion();

  /* ----------------------------------------------------------- game state */
  const [side, setSide] = useState<Record<string, Side>>(
    () => Object.fromEntries(WALKERS.map((w) => [w.id, 'near' as Side])),
  );
  const [lantern, setLantern] = useState<Side>('near');
  const [picked, setPicked] = useState<string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [crossing, setCrossing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** Which token is under the finger. Mirrored into a ref for the rAF loop. */
  const [dragId, setDragId] = useState<string | null>(null);
  /** 'ok' while a drag is over a legal drop, 'no' while it is not. */
  const [dropHint, setDropHint] = useState<'ok' | 'no' | null>(null);

  const sceneRef = useRef<HTMLDivElement>(null);
  const tokenEls = useRef<Record<string, HTMLDivElement | null>>({});
  const lanternEl = useRef<HTMLDivElement>(null);

  /* ------------------------------------------- everything the loop reads */
  /* Kept in refs so the loop never closes over stale state and never needs to
     be torn down and rebuilt when the game changes. */
  const nodes = useRef<Record<string, Node>>({});
  const lanternNode = useRef<Node>({ x: BANK.near, y: DECK_Y, vx: 0, vy: 0, tx: BANK.near, ty: DECK_Y });
  const drag = useRef<{ id: string; pointer: number; x: number; y: number; x0: number; y0: number } | null>(null);
  const view = useRef({ w: 1, h: 1, tw: 46 });
  const game = useRef({ side, lantern, picked, crossing });
  game.current = { side, lantern, picked, crossing };

  if (!Object.keys(nodes.current).length) {
    const ids = WALKERS.map((x) => x.id);
    const L = bankLayout(720, 46);
    for (const w of WALKERS) {
      const p = restingPlace(w.id, 'near', ids, L);
      nodes.current[w.id] = { x: p.x, y: p.y, vx: 0, vy: 0, tx: p.x, ty: p.y };
    }
  }

  /* --------------------------------------------------------- derived sets */
  const onLantern = useMemo(
    () => WALKERS.filter((w) => side[w.id] === lantern),
    [side, lantern],
  );
  const allAcross = useMemo(() => WALKERS.every((w) => side[w.id] === 'far'), [side]);

  /* ------------------------------------------------------------ the loop */
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const measure = () => {
      const el = sceneRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const any = Object.values(tokenEls.current).find(Boolean);
      view.current = { w: r.width || 1, h: r.height || 1, tw: any?.offsetWidth || 46 };
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (sceneRef.current) ro.observe(sceneRef.current);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { w, h, tw } = view.current;
      const L = bankLayout(w, tw);
      const { side: s, lantern: lan, picked: pick } = game.current;
      const d = drag.current;

      // group the tokens by bank so each bank lays itself out without overlap
      const order: Record<Side, string[]> = { near: [], far: [] };
      for (const wk of WALKERS) order[s[wk.id]].push(wk.id);

      for (const wk of WALKERS) {
        const n = nodes.current[wk.id];
        if (d && d.id === wk.id) {
          // the dragged token follows the finger exactly: no spring, no lag
          n.tx = d.x; n.ty = d.y;
          n.x = d.x; n.y = d.y;
          n.vx = 0; n.vy = 0;
        } else {
          const p = restingPlace(wk.id, s[wk.id], order[s[wk.id]], L);
          n.tx = p.x;
          // a selected walker stands a little forward, so the pick reads
          n.ty = p.y - (pick.includes(wk.id) ? 0.055 : 0);
          step(n, reduce ? 1 : dt, 190, 27);
        }
        const el = tokenEls.current[wk.id];
        if (el) {
          el.style.transform = `translate3d(${(n.x * w - tw / 2).toFixed(2)}px, ${(n.y * h).toFixed(2)}px, 0)`;
        }
      }

      // the lantern sits with whoever is holding it, and rides along on a drag
      const ln = lanternNode.current;
      const carrying = d && s[d.id] === lan;
      ln.tx = carrying ? d.x : BANK[lan];
      ln.ty = carrying ? d.y : L.deckY;
      step(ln, reduce ? 1 : dt, 120, 24);
      if (lanternEl.current) {
        lanternEl.current.style.transform =
          `translate3d(${(ln.x * w).toFixed(2)}px, ${(ln.y * h).toFixed(2)}px, 0)`;
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [reduce]);

  /* ------------------------------------------------------------ the rules */
  /** Why this walker cannot be moved right now, or null if they can. */
  const refusal = useCallback((id: string): string | null => {
    const g = game.current;
    if (g.crossing) return null;
    if (g.side[id] !== g.lantern) return 'The lantern is on the other bank. Whoever crosses has to be carrying it.';
    if (!g.picked.includes(id) && g.picked.length >= 2) return 'The bridge takes two at a time and not one more.';
    return null;
  }, []);

  const toggle = useCallback((id: string) => {
    const why = refusal(id);
    if (why) { setNote(why); return; }
    setNote(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }, [refusal]);

  /** Commits a crossing. The walk itself is the spring settling, not a timer. */
  const cross = useCallback((ids?: string[]) => {
    const g = game.current;
    const party = (ids?.length ? ids : g.picked).filter((id) => g.side[id] === g.lantern);
    if (!party.length || g.crossing) return;
    const to = other(g.lantern);
    const cost = Math.max(...party.map((id) => WALKERS.find((w) => w.id === id)!.minutes));

    setCrossing(true);
    setPicked([]);
    setNote(null);
    setSide((s) => {
      const next = { ...s };
      party.forEach((id) => { next[id] = to; });
      return next;
    });
    setLantern(to);
    setElapsed((e) => e + cost);
    // released once the springs have visibly arrived; nothing depends on it
    window.setTimeout(() => setCrossing(false), reduce ? 0 : 420);
  }, [reduce]);

  const reset = useCallback(() => {
    setSide(Object.fromEntries(WALKERS.map((w) => [w.id, 'near' as Side])));
    setLantern('near');
    setPicked([]);
    setElapsed(0);
    setCrossing(false);
    setNote(null);
    setDragId(null);
    setDropHint(null);
    drag.current = null;
  }, []);

  /* ------------------------------------------------------------- pointers */
  const toScene = (e: PointerEvent | React.PointerEvent) => {
    const el = sceneRef.current;
    if (!el) return { x: 0.5, y: DECK_Y };
    const r = el.getBoundingClientRect();
    return {
      x: Math.min(0.97, Math.max(0.03, (e.clientX - r.left) / r.width)),
      y: Math.min(0.92, Math.max(0.1, (e.clientY - r.top) / r.height)),
    };
  };

  const onPointerDown = (id: string) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (game.current.crossing) return;
    // Only the primary button/contact starts a drag, so a right-click or a
    // second finger can never pick up a second walker.
    if (e.button !== 0 || drag.current) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = toScene(e);
    drag.current = { id, pointer: e.pointerId, x: p.x, y: p.y, x0: p.x, y0: p.y };
    setDragId(id);
    setDropHint(null);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    e.preventDefault();
    const p = toScene(e);
    d.x = p.x; d.y = p.y;
    // live legality, so the player is told before they let go
    const g = game.current;
    const target: Side = p.x > 0.5 ? 'far' : 'near';
    if (target === g.side[d.id]) setDropHint(null);
    else setDropHint(g.side[d.id] === g.lantern ? 'ok' : 'no');
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);

    const g = game.current;
    const from = g.side[d.id];
    const target: Side = d.x > 0.5 ? 'far' : 'near';
    // a gesture is a drag only if the pointer actually travelled; measured
    // from where it went down, not from where the token happens to rest
    const moved = Math.hypot(d.x - d.x0, d.y - d.y0) > 0.02;

    drag.current = null;
    setDragId(null);
    setDropHint(null);

    if (target !== from) {
      const why = refusal(d.id);
      if (why) { setNote(why); return; }
      // dropping on the far bank sends this walker and anyone already picked
      cross([...new Set([...g.picked, d.id])]);
      return;
    }
    // a drop back on the same bank is a tap: treat it as a selection
    if (!moved) toggle(d.id);
  };

  /* --------------------------------------------------------------- render */
  const partyLabel =
    picked.length === 2 ? 'Send both across'
      : picked.length === 1 ? 'Send across'
        : 'Pick who crosses';

  return (
    <div className="panel overflow-hidden" data-stage="1">
      <div
        ref={sceneRef}
        className="relative h-[330px] touch-none select-none overflow-hidden bg-gradient-to-b from-[#0a0610] to-[#140a12] sm:h-[340px]"
        style={{ contain: 'layout paint' }}
      >
        {/* stars: static, so they cost nothing per frame */}
        <div aria-hidden className="absolute inset-0">
          {Array.from({ length: 30 }).map((_, i) => {
            const x = (i * 83) % 100;
            const y = (i * 37) % 44;
            return (
              <span
                key={i}
                className="absolute h-px w-px rounded-full bg-paper"
                style={{ left: `${x}%`, top: `${y}%`, opacity: 0.18 + ((i * 17) % 50) / 160 }}
              />
            );
          })}
        </div>

        {/* the gorge */}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-b from-transparent to-black/85" />

        {/* banks, highlighted while a drag is deciding where to land */}
        <div
          aria-hidden
          className={cx(
            'absolute bottom-0 left-0 h-[36%] w-[27%] rounded-tr-[2rem] transition-colors duration-200',
            dragId && dropHint && side[dragId] !== 'near' ? (dropHint === 'ok' ? 'bg-[#1d1017] ring-1 ring-signal/50' : 'bg-[#1a1114] ring-1 ring-refuse/40') : 'bg-[#17101a]',
          )}
        />
        <div
          aria-hidden
          className={cx(
            'absolute bottom-0 right-0 h-[36%] w-[27%] rounded-tl-[2rem] transition-colors duration-200',
            dragId && dropHint && side[dragId] !== 'far' ? (dropHint === 'ok' ? 'bg-[#1d1017] ring-1 ring-signal/50' : 'bg-[#1a1114] ring-1 ring-refuse/40') : 'bg-[#17101a]',
          )}
        />

        {/* ropes */}
        <svg aria-hidden viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute bottom-[27%] left-[25%] h-[17%] w-[50%]">
          <path d="M0 6 Q50 26 100 6" stroke="#3b2a35" strokeWidth="0.7" fill="none" />
          <path d="M0 16 Q50 36 100 16" stroke="#2e212b" strokeWidth="1.6" fill="none" />
          {Array.from({ length: 11 }).map((_, i) => {
            const x = (i / 10) * 100;
            const y1 = 6 + 20 * (4 * (x / 100) * (1 - x / 100));
            const y2 = 16 + 20 * (4 * (x / 100) * (1 - x / 100));
            return <line key={i} x1={x} y1={y1} x2={x} y2={y2} stroke="#2e212b" strokeWidth="0.5" />;
          })}
        </svg>

        {/* the venue on the far side */}
        <div aria-hidden className="absolute bottom-[33%] right-[4%] flex flex-col items-center">
          <div className="h-10 w-16 rounded-t-md bg-[#1d141f]" />
          <div className="mt-[-2px] h-1 w-20 bg-signal/70 shadow-[0_0_26px_5px_var(--color-signal-glow)]" />
          <span className="mt-2 font-mono text-[0.6rem] uppercase tracking-[0.2em] text-ash">venue</span>
        </div>

        {/* the lantern: its own object, with its own light */}
        <div ref={lanternEl} className="pointer-events-none absolute left-0 top-0 will-change-transform" aria-hidden>
          <div className="relative -translate-x-1/2 -translate-y-1/2">
            <div
              className={cx('absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full', !reduce && 'animate-[lantern_3.4s_ease-in-out_infinite]')}
              style={{ background: 'radial-gradient(circle, rgba(255,186,120,0.3), rgba(255,140,90,0.08) 42%, transparent 68%)' }}
            />
            <div className="relative h-3 w-3 rounded-full bg-[#ffd79a] shadow-[0_0_14px_4px_rgba(255,180,110,0.75)]" />
          </div>
        </div>

        {/* the walkers */}
        {WALKERS.map((w) => {
          const isPicked = picked.includes(w.id);
          const isDragging = dragId === w.id;
          const reachable = side[w.id] === lantern && !crossing;
          return (
            <div
              key={w.id}
              ref={(el) => { tokenEls.current[w.id] = el; }}
              className="absolute left-0 top-0 w-[38px] will-change-transform sm:w-[46px]"
              style={{ zIndex: isDragging ? 30 : isPicked ? 20 : 10 }}
            >
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isPicked}
                aria-label={`${w.name}, ${w.minutes} minute${w.minutes > 1 ? 's' : ''}, on the ${side[w.id]} bank${reachable ? '' : ', cannot move: the lantern is on the other bank'}`}
                onPointerDown={onPointerDown(w.id)}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(w.id); }
                }}
                className={cx(
                  'group flex -translate-x-0 -translate-y-1/2 cursor-grab touch-none select-none flex-col items-center gap-1 rounded-xl px-2 py-1.5 outline-none transition-[background,box-shadow] duration-200',
                  isDragging && 'cursor-grabbing',
                  isPicked ? 'bg-signal/[0.14] shadow-[0_0_24px_-6px_var(--color-signal-glow)]' : reachable ? 'hover:bg-paper/[0.06]' : 'opacity-55',
                  'focus-visible:ring-1 focus-visible:ring-signal',
                )}
              >
                <span
                  className={cx(
                    'block h-8 w-[10px] rounded-full transition-colors duration-200',
                    isPicked ? 'bg-signal shadow-[0_0_14px_var(--color-signal-glow)]' : reachable ? 'bg-[#8a7a86] group-hover:bg-[#b3a0ad]' : 'bg-[#564b55]',
                  )}
                />
                <span className="font-mono text-[0.58rem] uppercase tracking-wider text-ash">{w.name}</span>
                <span className={cx('font-mono text-[0.58rem] tabular-nums', isPicked ? 'text-signal-soft' : 'text-ash-dim')}>{w.minutes}m</span>
              </div>
            </div>
          );
        })}

        {/* a one-line read of what the pointer is about to do */}
        {dragId && dropHint && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
            <span className={cx(
              'rounded-full border px-3 py-1 font-mono text-[0.62rem] uppercase tracking-[0.18em] backdrop-blur',
              dropHint === 'ok' ? 'border-signal/50 bg-signal/10 text-signal-soft' : 'border-refuse/50 bg-refuse/10 text-refuse',
            )}>
              {dropHint === 'ok' ? 'release to cross' : 'the lantern is not here'}
            </span>
          </div>
        )}
      </div>

      {/* controls */}
      <div className="border-t border-line-soft p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="eyebrow">Minutes spent</span>
            <span className="ticker font-mono text-2xl text-paper">{String(elapsed).padStart(2, '0')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={reset}>
              <RotateCcw size={14} /> Reset
            </button>
            <button
              type="button"
              className="btn btn-primary min-h-10 px-5 py-2 text-sm"
              onClick={() => cross()}
              disabled={!picked.length || crossing}
            >
              {partyLabel}
            </button>
          </div>
        </div>
        <p className="mt-3 min-h-[2.6em] text-sm text-ash">
          {allAcross
            ? `Everyone is across in ${elapsed} minutes. Can it be done in fewer?`
            : note
              ? note
              : `Drag a walker to the far bank, or pick one or two standing with the lantern (${onLantern.map((w) => w.name).join(', ') || 'nobody'}) and send them. Two walk at the slower pace.`}
        </p>
      </div>
    </div>
  );
}
