/**
 * STAGE 1 — the bridge, drawn and animated.
 *
 * This is a diagram of the problem, not a solver: the four speakers wait on the
 * near bank with their crossing times, the lantern throws light around whoever
 * is holding it, and the player can walk a pair across to feel the rules. It
 * never plays the optimal solution and never shows a total, so nothing here
 * gives the answer away.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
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

export function BridgeScene() {
  const reduce = useReducedMotion();
  const [side, setSide] = useState<Record<string, Side>>({ ira: 'near', dev: 'near', elena: 'near', arjun: 'near' });
  const [lantern, setLantern] = useState<Side>('near');
  const [picked, setPicked] = useState<string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [crossing, setCrossing] = useState<{ ids: string[]; to: Side } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const onLantern = useMemo(() => WALKERS.filter((w) => side[w.id] === lantern), [side, lantern]);
  const allAcross = WALKERS.every((w) => side[w.id] === 'far');

  const toggle = (id: string) => {
    if (crossing) return;
    if (side[id] !== lantern) {
      setNote('The lantern is on the other bank. Whoever crosses has to carry it.');
      return;
    }
    setNote(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 2 ? p : [...p, id]));
  };

  const cross = () => {
    if (!picked.length || crossing) return;
    const to: Side = lantern === 'near' ? 'far' : 'near';
    const cost = Math.max(...picked.map((id) => WALKERS.find((w) => w.id === id)!.minutes));
    setCrossing({ ids: picked, to });
    const run = () => {
      setSide((s) => {
        const next = { ...s };
        picked.forEach((id) => { next[id] = to; });
        return next;
      });
      setLantern(to);
      setElapsed((e) => e + cost);
      setPicked([]);
      setCrossing(null);
    };
    if (reduce) run();
    else timer.current = window.setTimeout(run, 900);
  };

  const reset = () => {
    if (timer.current) window.clearTimeout(timer.current);
    setSide({ ira: 'near', dev: 'near', elena: 'near', arjun: 'near' });
    setLantern('near');
    setPicked([]);
    setElapsed(0);
    setCrossing(null);
    setNote(null);
  };

  return (
    <div className="panel overflow-hidden">
      {/* the scene */}
      <div className="relative h-[270px] overflow-hidden bg-gradient-to-b from-[#07070c] to-[#0d0a10] sm:h-[300px]">
        {/* stars */}
        <div aria-hidden className="absolute inset-0">
          {Array.from({ length: 26 }).map((_, i) => {
            const x = (i * 83) % 100;
            const y = (i * 37) % 42;
            return <span key={i} className="absolute h-px w-px rounded-full bg-paper/60" style={{ left: `${x}%`, top: `${y}%`, opacity: 0.25 + ((i * 17) % 50) / 100 }} />;
          })}
        </div>

        {/* the gorge */}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[42%] bg-gradient-to-b from-transparent to-black/80" />
        {/* banks */}
        <div aria-hidden className="absolute bottom-0 left-0 h-[34%] w-[26%] rounded-tr-[2rem] bg-[#15131a]" />
        <div aria-hidden className="absolute bottom-0 right-0 h-[34%] w-[26%] rounded-tl-[2rem] bg-[#15131a]" />
        {/* ropes */}
        <svg aria-hidden viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute bottom-[26%] left-[24%] h-[16%] w-[52%]">
          <path d="M0 6 Q50 26 100 6" stroke="#3a3440" strokeWidth="0.7" fill="none" />
          <path d="M0 16 Q50 36 100 16" stroke="#2c2832" strokeWidth="1.6" fill="none" />
          {Array.from({ length: 11 }).map((_, i) => {
            const x = (i / 10) * 100;
            const y1 = 6 + 20 * (4 * (x / 100) * (1 - x / 100));
            const y2 = 16 + 20 * (4 * (x / 100) * (1 - x / 100));
            return <line key={i} x1={x} y1={y1} x2={x} y2={y2} stroke="#2c2832" strokeWidth="0.5" />;
          })}
        </svg>

        {/* the venue on the far side */}
        <div aria-hidden className="absolute bottom-[32%] right-[4%] flex flex-col items-center">
          <div className="h-10 w-16 rounded-t-md bg-[#1b1820]" />
          <div className="mt-[-2px] h-1 w-20 bg-signal/70 shadow-[0_0_24px_4px_rgba(195,206,221,0.3)]" />
          <span className="mt-2 font-mono text-[0.6rem] uppercase tracking-[0.2em] text-ash">venue</span>
        </div>

        {/* lantern glow */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute bottom-[30%] h-32 w-32 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(255,186,120,0.28), transparent 68%)' }}
          animate={{ left: crossing ? '42%' : lantern === 'near' ? '10%' : '74%' }}
          transition={{ duration: reduce ? 0 : 0.9, ease: 'easeInOut' }}
        />

        {/* walkers */}
        {WALKERS.map((w, i) => {
          const isCrossing = crossing?.ids.includes(w.id);
          const at = isCrossing ? (crossing!.to === 'far' ? 'far' : 'near') : side[w.id];
          // Wide enough apart that the names never collide on a phone.
          const base = at === 'near' ? 3 + i * 6.5 : 66 + i * 6.5;
          return (
            <motion.div
              key={w.id}
              className="absolute bottom-[31%]"
              initial={false}
              animate={{ left: `${base}%` }}
              transition={{ duration: reduce ? 0 : 0.9, ease: 'easeInOut' }}
            >
              <button
                type="button"
                onClick={() => toggle(w.id)}
                disabled={!!crossing}
                className={cx(
                  'group relative flex flex-col items-center gap-1 rounded-lg px-1.5 py-1 transition-colors',
                  picked.includes(w.id) ? 'bg-signal/15' : 'hover:bg-paper/5',
                )}
                aria-pressed={picked.includes(w.id)}
                aria-label={`${w.name}, ${w.minutes} minute${w.minutes > 1 ? 's' : ''}, on the ${side[w.id]} side`}
              >
                <span className={cx('block h-7 w-[9px] rounded-full transition-colors', picked.includes(w.id) ? 'bg-signal' : 'bg-[#6a6475] group-hover:bg-[#8e8799]')} />
                <span className="font-mono text-[0.58rem] uppercase tracking-wider text-ash">{w.name}</span>
                <span className={cx('font-mono text-[0.58rem]', picked.includes(w.id) ? 'text-signal' : 'text-ash-dim')}>{w.minutes}m</span>
              </button>
            </motion.div>
          );
        })}
      </div>

      {/* controls */}
      <div className="border-t border-line-soft p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="eyebrow">Minutes spent</span>
            <span className="font-mono text-2xl tabular-nums text-paper">{String(elapsed).padStart(2, '0')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={reset}>
              <RotateCcw size={14} /> Reset
            </button>
            <button type="button" className="btn btn-primary min-h-10 px-5 py-2 text-sm" onClick={cross} disabled={!picked.length || !!crossing}>
              {picked.length === 2 ? 'Send both across' : picked.length === 1 ? 'Send across' : 'Pick who crosses'}
            </button>
          </div>
        </div>
        <p className="mt-3 text-sm text-ash">
          {allAcross
            ? `Everyone is across in ${elapsed} minutes. Can it be done in fewer?`
            : note
              ? note
              : `Pick one or two people standing with the lantern (${onLantern.map((w) => w.name).join(', ') || 'nobody'}), then send them. Two walk at the slower pace.`}
        </p>
      </div>
    </div>
  );
}
