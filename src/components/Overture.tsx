/**
 * The opening title. Plays once per browser session, is skippable with any key
 * or click, and never blocks the hunt: if anything goes wrong it simply is not
 * there. Reduced motion skips it entirely.
 */
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { config } from '../config';
import { load, store } from '../lib/util';
import { Sigil, Wordmark } from './Brand';

const KEY = 'kryptos-overture';

export function Overture() {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (reduce) return;
    if (load(KEY) === 'seen') return;
    setOpen(true);
    store(KEY, 'seen');
    timers.current.push(window.setTimeout(() => setOpen(false), 4200));
    return () => { timers.current.forEach(clearTimeout); };
  }, [reduce]);

  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    window.addEventListener('keydown', dismiss);
    window.addEventListener('pointerdown', dismiss);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', dismiss);
      window.removeEventListener('pointerdown', dismiss);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-black"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, filter: 'blur(8px)' }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          aria-hidden
        >
          <motion.div
            className="pointer-events-none absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.5, 0.2, 0.6] }}
            transition={{ duration: 3.4, times: [0, 0.3, 0.6, 1] }}
            style={{ background: 'radial-gradient(60% 50% at 50% 115%, rgba(195,206,221,0.3), transparent 62%)' }}
          />

          <motion.div
            className="absolute left-6 top-6 flex items-center gap-2.5 font-mono text-[0.7rem] tracking-[0.3em] text-paper/70"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            <span className="rec-dot" /> REC
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 1.08, filter: 'blur(14px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            transition={{ duration: 1.5, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="relative px-6 text-center"
          >
            <Wordmark className="text-[clamp(2.6rem,11vw,7.5rem)]" />
            <motion.div
              className="mx-auto mt-6 h-px bg-signal"
              initial={{ width: 0 }}
              animate={{ width: '70%' }}
              transition={{ duration: 1.1, delay: 1.5, ease: [0.16, 1, 0.3, 1] }}
            />
            <motion.p
              className="mt-6 font-mono text-[0.7rem] uppercase tracking-[0.42em] text-ash sm:text-xs"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9, delay: 1.9 }}
            >
              {config.caseNumber} · {config.caseName}
            </motion.p>
          </motion.div>

          <motion.div
            className="absolute bottom-10 flex items-center gap-3 font-mono text-[0.66rem] uppercase tracking-[0.3em] text-ash-dim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 2.6 }}
          >
            <Sigil className="h-3.5 w-3.5" glow={false} /> press any key
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
