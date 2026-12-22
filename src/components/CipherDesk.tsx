/**
 * STAGE 3 — the reconstruction desk.
 *
 * The desk holds nothing to begin with. The player types in the four slips
 * they recovered, in whatever order they think is right, and turns a wheel
 * that walks every letter back by however many places they choose. It never
 * names the method, never suggests a number, never highlights a "correct"
 * setting and never submits for them: it is a tool, not a solver.
 *
 * Nothing here ships a fragment of the message. Every character on screen was
 * typed by the player.
 */
import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { cx, load, store } from '../lib/util';

const A = 'A'.charCodeAt(0);
const SLOTS = ['Φ I', 'Φ II', 'Φ III', 'Φ IV'];
const KEY = 'kryptos-slips';

/** Walks every letter back by `shift` places. */
export function caesar(text: string, shift: number): string {
  return text.replace(/[A-Za-z]/g, (ch) => {
    const upper = ch === ch.toUpperCase();
    const base = upper ? A : 'a'.charCodeAt(0);
    const i = ch.charCodeAt(0) - base;
    return String.fromCharCode(((i - (shift % 26) + 26) % 26) + base);
  });
}

export function CipherDesk() {
  const [slips, setSlips] = useState<string[]>(() => {
    try {
      const raw = load(KEY);
      const parsed = raw ? (JSON.parse(raw) as string[]) : null;
      if (Array.isArray(parsed) && parsed.length === 4) return parsed.map((v) => String(v ?? ''));
    } catch { /* ignore */ }
    return ['', '', '', ''];
  });
  const [shift, setShift] = useState(0);
  const reduce = useReducedMotion();

  // The player's own working is kept, so a refresh mid-stage costs nothing.
  useEffect(() => { store(KEY, JSON.stringify(slips)); }, [slips]);

  const assembled = useMemo(() => slips.map((s) => s.trim()).filter(Boolean).join(' ').toUpperCase(), [slips]);
  const decoded = useMemo(() => caesar(assembled, shift), [assembled, shift]);
  const letters = useMemo(() => Array.from({ length: 26 }, (_, i) => String.fromCharCode(A + i)), []);
  const filled = slips.filter((s) => s.trim()).length;

  const setSlip = (i: number, v: string) =>
    setSlips((prev) => prev.map((s, j) => (j === i ? v.slice(0, 40) : s)));

  return (
    <div className="panel overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <span className="eyebrow">The reconstruction desk</span>
        <span className="font-mono text-[0.7rem] text-ash">
          {filled} of 4 slips · wheel at {String(shift).padStart(2, '0')} · A → {caesar('A', shift)}
        </span>
      </header>

      {/* the four slips */}
      <div className="grid gap-3 border-b border-white/[0.06] p-5 sm:grid-cols-2 md:p-6">
        {SLOTS.map((mark, i) => (
          <label key={mark} className="block">
            <span className="mb-2 flex items-center gap-2">
              <span className="font-display text-[1.1rem] leading-none text-signal">{mark}</span>
              <span className="eyebrow text-[0.6rem] text-ash-dim">slip {i + 1}</span>
            </span>
            <input
              className="field text-[0.95rem] tracking-[0.16em]"
              value={slips[i]}
              onChange={(e) => setSlip(i, e.target.value)}
              placeholder="what you copied down"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              aria-label={`Slip ${mark}`}
            />
          </label>
        ))}
      </div>

      <div className="grid gap-6 p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-8 md:p-6">
        <div className="min-w-0">
          <div className="eyebrow mb-2 text-[0.62rem]">Laid out in the order you gave them</div>
          <p className="min-h-[1.6em] break-words font-mono text-[0.95rem] tracking-[0.22em] text-ash sm:text-base">
            {assembled || <span className="text-ash-dim">nothing on the desk yet</span>}
          </p>

          <div className="eyebrow mb-2 mt-6 text-[0.62rem]">
            {shift === 0 ? 'The wheel has not been turned' : `Every letter walked back ${shift} ${shift === 1 ? 'place' : 'places'}`}
          </div>
          <p
            className={cx(
              'min-h-[1.6em] break-words font-mono text-lg tracking-[0.14em] transition-colors sm:text-xl',
              shift === 0 || !assembled ? 'text-ash-dim' : 'text-paper',
            )}
          >
            {decoded || '—'}
          </p>

          <div className="mt-7 flex items-center gap-3">
            <button
              type="button"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 text-ash transition-colors hover:border-white/40 hover:text-paper"
              onClick={() => setShift((s) => (s + 25) % 26)}
              aria-label="Turn the wheel back one place"
            >
              <Minus size={16} />
            </button>
            <input
              type="range"
              min={0}
              max={25}
              step={1}
              value={shift}
              onChange={(e) => setShift(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full accent-[#c3cedd]"
              style={{ background: `linear-gradient(to right, var(--color-signal) ${(shift / 25) * 100}%, rgba(255,255,255,0.1) ${(shift / 25) * 100}%)` }}
              aria-label="How far every letter walks back"
            />
            <button
              type="button"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 text-ash transition-colors hover:border-white/40 hover:text-paper"
              onClick={() => setShift((s) => (s + 1) % 26)}
              aria-label="Turn the wheel forward one place"
            >
              <Plus size={16} />
            </button>
            <button
              type="button"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 text-ash transition-colors hover:border-white/40 hover:text-paper"
              onClick={() => { setSlips(['', '', '', '']); setShift(0); }}
              aria-label="Clear the desk"
              title="Clear the desk"
            >
              <RotateCcw size={15} />
            </button>
          </div>
        </div>

        {/* the wheel */}
        <div className="relative mx-auto h-[220px] w-[220px] shrink-0 sm:h-[250px] sm:w-[250px]">
          <div className="absolute left-1/2 top-[-2px] z-10 -translate-x-1/2" aria-hidden>
            <div className="h-0 w-0 border-x-[7px] border-t-[13px] border-x-transparent border-t-signal" />
          </div>
          <div
            className="absolute inset-[18%] rounded-full"
            style={{ background: 'radial-gradient(circle at 50% 36%, rgba(195,206,221,0.07), transparent 70%)' }}
            aria-hidden
          />
          <motion.svg
            viewBox="0 0 200 200"
            className="h-full w-full"
            animate={{ rotate: reduce ? 0 : -shift * (360 / 26) }}
            transition={{ type: 'spring', stiffness: 120, damping: 18 }}
            aria-hidden
          >
            <circle cx="100" cy="100" r="92" fill="none" stroke="rgba(255,255,255,0.1)" />
            <circle cx="100" cy="100" r="66" fill="none" stroke="rgba(255,255,255,0.05)" />
            {letters.map((l, i) => {
              const a = (i / 26) * Math.PI * 2 - Math.PI / 2;
              const x = 100 + Math.cos(a) * 79;
              const y = 100 + Math.sin(a) * 79;
              return (
                <text
                  key={l}
                  x={x}
                  y={y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="11"
                  fontFamily="var(--font-mono)"
                  fill={i === 0 ? '#f2f3f5' : '#8b8d94'}
                  transform={`rotate(${(i / 26) * 360} ${x} ${y})`}
                >
                  {l}
                </text>
              );
            })}
          </motion.svg>
        </div>
      </div>
    </div>
  );
}
