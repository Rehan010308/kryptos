/**
 * The investigation furniture that holds the five stages together: the stage
 * rail, the evidence board, the current objective, and the Curator's
 * transmissions between stages.
 *
 * None of these components ever show a stage's contents before that stage has
 * been solved: locked evidence is rendered as a sealed slot with no text.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, Lock, Radio } from 'lucide-react';
import { STAGE_BRIEFS, STAGE_ROUTES, STAGE_TITLES } from '../config';
import { currentStage, stageDone } from '../lib/session';
import type { Fragment, TeamState } from '../lib/types';
import { cx } from '../lib/util';
import { Sigil, SplitText } from './Brand';
import { CuratorReply } from './HuntUI';

/* ================================================================== rail */

/**
 * The persistent progress indicator. Fixed to the left edge on wide screens,
 * where there is room for it beside the content.
 */
export function StageRail({ team, active }: { team: TeamState | null; active?: number }) {
  const cur = currentStage(team);
  const navigate = useNavigate();
  return (
    <nav
      aria-label="Investigation progress"
      className="pointer-events-none fixed left-0 top-1/2 z-40 hidden -translate-y-1/2 pl-4 2xl:block"
    >
      <ol className="pointer-events-auto flex flex-col gap-1">
        {[1, 2, 3, 4, 5].map((s) => {
          const done = stageDone(team, s);
          const open = !!team?.unlocked.includes(s);
          const here = active === s || (active == null && (s === cur || (s === 2 && cur === 3)));
          return (
            <li key={s} className="group/rail flex items-center gap-3">
              <button
                type="button"
                disabled={!open && !done}
                onClick={() => navigate(STAGE_ROUTES[s])}
                className="flex items-center gap-3 disabled:cursor-not-allowed"
                aria-current={here ? 'step' : undefined}
                aria-label={`Stage ${s}: ${STAGE_TITLES[s]}, ${done ? 'solved' : open ? 'open' : 'locked'}`}
              >
                <span className="flex flex-col items-center">
                  <span
                    className={cx(
                      'flex h-8 w-8 items-center justify-center rounded-full border font-mono text-[0.68rem] tabular-nums transition-all duration-300',
                      done
                        ? 'border-gold bg-gold text-void shadow-[0_0_22px_-5px_var(--color-gold-glow)]'
                        : here
                          ? 'border-signal text-signal-soft'
                          : open
                            ? 'border-ash/55 text-ash'
                            : 'border-line text-ash-dim',
                    )}
                  >
                    {done ? <Check size={13} strokeWidth={3} /> : open ? String(s).padStart(2, '0') : <Lock size={11} />}
                  </span>
                  {s < 5 && <span className={cx('h-5 w-px', done ? 'bg-gold/60' : 'bg-line')} />}
                </span>
                <span
                  className={cx(
                    'max-w-0 overflow-hidden whitespace-nowrap eyebrow text-[0.62rem] opacity-0 transition-all duration-300 group-hover/rail:max-w-[22rem] group-hover/rail:opacity-100',
                    here ? 'text-paper' : 'text-ash',
                  )}
                >
                  {STAGE_TITLES[s]}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ============================================================== objective */

/** What the player is supposed to be doing right now. Never an answer. */
export function Objective({ team, stage, className }: { team: TeamState | null; stage: number; className?: string }) {
  const done = stageDone(team, stage);
  return (
    <section className={cx('panel p-5', className)} aria-label="Current objective">
      <div className="flex items-center justify-between gap-3">
        <span className="eyebrow">{done ? 'Cleared' : 'Objective'}</span>
        <span className="font-mono text-[0.68rem] text-ash">STAGE {String(stage).padStart(2, '0')}</span>
      </div>
      <h2 className="mt-3 font-display text-[1.35rem] leading-tight tracking-[0.015em]">{STAGE_TITLES[stage]}</h2>
      <p className="mt-2 text-sm text-ash">{STAGE_BRIEFS[stage]}</p>
      {done && (
        <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 font-mono text-[0.68rem] text-gold">
          <Check size={12} strokeWidth={3} className="text-gold" /> SOLVED
        </div>
      )}
    </section>
  );
}

/* ========================================================= evidence board */

const STAGE_OF_FRAGMENT = (f: Fragment) => f.stage;

/**
 * The board fills as the investigation goes on. Stages that are not solved yet
 * are shown as sealed slots: the player can see there is more to find, but
 * nothing about what it is.
 */
export function EvidenceBoard({ team, className, compact = false }: { team: TeamState | null; className?: string; compact?: boolean }) {
  const frags = team?.fragments ?? [];
  const reduce = useReducedMotion();
  const stages = [1, 3, 4, 5];
  const labels: Record<number, string> = {
    1: 'From the bridge',
    3: 'From the archive',
    4: 'From the circle',
    5: 'The confession',
  };

  return (
    <aside className={cx('panel overflow-hidden', className)} aria-label="Evidence board">
      <header className="flex items-center justify-between gap-3 border-b border-line-soft px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Sigil className="h-4 w-4" glow={false} />
          <h2 className="text-sm font-bold tracking-tight">Evidence board</h2>
        </div>
        <span className={cx('font-mono text-[0.68rem]', frags.length ? 'text-gold' : 'text-ash')}>
          {frags.length ? `${frags.length} recovered` : 'nothing yet'}
        </span>
      </header>

      <div className={cx('space-y-5 px-5 py-5', compact && 'max-h-[26rem] overflow-y-auto')}>
        {frags.length === 0 && (
          <p className="text-sm text-ash">
            Everything you recover is pinned here, and nothing leaves it. The Curator's last door asks you for three
            numbers you will have collected long before you reach it.
          </p>
        )}
        {stages.map((s) => {
          const mine = frags.filter((f) => STAGE_OF_FRAGMENT(f) === s);
          const solved = mine.length > 0;
          return (
            <div key={s} data-stage={s}>
              <div className="mb-2 flex items-center gap-2">
                <span className={cx('font-mono text-[0.66rem] tracking-[0.18em]', solved ? 'text-gold' : 'text-ash-dim')}>
                  {String(s).padStart(2, '0')}
                </span>
                <span className={cx('text-[0.78rem] font-semibold', solved ? 'text-paper' : 'text-ash-dim')}>{labels[s]}</span>
              </div>
              {solved ? (
                <ul className="space-y-2.5">
                  <AnimatePresence initial={false}>
                    {mine.map((f) => (
                      <motion.li
                        key={f.label}
                        initial={reduce ? false : { opacity: 0, x: -10, filter: 'blur(4px)' }}
                        animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                        className="evidence-item"
                      >
                        <div className="text-[0.7rem] text-ash">{f.label}</div>
                        <div className="ticker font-mono text-sm tracking-wide text-paper">{f.value}</div>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2.5 text-[0.76rem] text-ash-dim">
                  <Lock size={12} /> Sealed until you get there
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

/* ============================================================ transmission */

export interface NextStep { label: string; to: string }

/** Maps the backend's `next` key to a destination. Presentation only. */
export const NEXT_STEP: Record<string, NextStep> = {
  recording: { label: 'Open the recording', to: '/hunt/recording' },
  speakers: { label: 'Go to the Speakers page', to: '/speakers' },
  confession: { label: "Read the Curator's confession", to: '/hunt/confession' },
};

/**
 * The cinematic hand-off between stages. The Curator speaks, then points at the
 * next door, so nobody has to guess which page to open.
 */
export function Transmission({
  open, lines, next, onClose, title = 'Incoming transmission',
}: {
  open: boolean;
  lines: string[];
  next?: NextStep | null;
  onClose: () => void;
  title?: string;
}) {
  const reduce = useReducedMotion();
  // Held in a ref so the effect below does not depend on it: callers pass an
  // inline arrow, so its identity changes on every render of the page, and this
  // effect's teardown restores body scroll. See the note in HuntUI's Modal.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[60] overflow-y-auto bg-void/96 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45 }}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
            <div className="glow glow-signal absolute left-1/2 top-[62%] h-[52vmin] w-[52vmin] -translate-x-1/2" />
            {!reduce && [0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="ripple-ring"
                style={{ top: '62%' }}
                initial={{ width: 40, height: 40, opacity: 0 }}
                animate={{ width: [40, 1400], height: [40, 1400], opacity: [0, 0.5 - i * 0.14, 0] }}
                transition={{ duration: 5, delay: i * 1.1, repeat: Infinity, ease: [0.16, 1, 0.3, 1] }}
              />
            ))}
          </div>

          <div className="relative mx-auto flex min-h-[100svh] max-w-3xl flex-col justify-center px-5 py-20 md:px-8">
            <motion.div
              initial={reduce ? false : { y: 18, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="flex items-center gap-3">
                <Radio size={16} className="text-signal" />
                <span className="eyebrow text-paper">{title}</span>
                <span className="rec-dot" />
              </div>
              <div className="mt-6">
                <CuratorReply lines={lines} tone="right" />
              </div>
              <div className="mt-10 flex flex-wrap items-center gap-3">
                {next && (
                  <Link to={next.to} className="btn btn-primary" onClick={onClose}>
                    {next.label} <ArrowRight size={17} />
                  </Link>
                )}
                <button type="button" className="btn btn-ghost" onClick={onClose}>
                  Stay here
                </button>
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ============================================================ stage header */

export function CaseHeader({
  stage, title, lead, team, aside,
}: {
  stage: number;
  title: string;
  lead?: string;
  team: TeamState | null;
  aside?: ReactNode;
}) {
  const done = stageDone(team, stage);
  return (
    <header className="relative" data-stage={stage}>
      {/* the stage's own light, pooled behind its title */}
      <div className="accent-pool pointer-events-none absolute -left-24 -top-20 h-64 w-64 opacity-70" aria-hidden />
      <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <motion.div
            className="flex items-center gap-4"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          >
            <span className="stage-chip">
              <span className="stage-chip-dot" />
              Stage {String(stage).padStart(2, '0')}
            </span>
            <span className="accent-rule hidden w-16 sm:block" />
            <span className="eyebrow text-[0.62rem]">{done ? 'cleared' : 'active'}</span>
          </motion.div>
          <SplitText as="h1" text={title} className="mt-5 display" delay={0.12} key={title} />
          {lead && (
            <motion.p
              className="mt-4 max-w-2xl text-ash"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.8, delay: 0.24 }}
            >
              {lead}
            </motion.p>
          )}
        </div>
        {aside}
      </div>
    </header>
  );
}
