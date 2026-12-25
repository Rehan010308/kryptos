import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { asset, config, type Speaker } from '../config';
import { api, sha256Hex } from '../lib/api';
import { useSession } from '../lib/session';
import { sound } from '../lib/sound';
import { logValidation } from '../lib/testing';
import type { CuratorCard, StageContent } from '../lib/types';
import { cx } from '../lib/util';
import { Sigil, SplitText } from '../components/Brand';
import { AnswerForm, Modal, StageTracker, SuccessPanel } from '../components/HuntUI';
import { HintBox } from '../components/Hints';
import { CaseHeader, EvidenceBoard } from '../components/Investigation';
import { Page } from '../components/Layout';

const PATH_KEY = 'mi-curator-path';

/**
 * The seal on the archive. A struck disc with the Curator's mark at the
 * centre and the order of sealing set around its rim, turning once every
 * couple of minutes — slow enough that it reads as weight rather than
 * animation. Nothing behind it is rendered: there is no grid in the DOM to
 * read, and no record to count.
 */
function SealedArchive() {
  const reduce = useReducedMotion();
  const rim = 'SEALED BY ORDER OF THE EVENTS TEAM \u00b7 CASE FILE 001 \u00b7 THE MISSING IDEA \u00b7 ';
  return (
    <motion.section
      className="relative mx-auto mt-16 max-w-2xl text-center"
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      aria-label="The archive is sealed"
    >
      <div className="accent-pool pointer-events-none absolute left-1/2 top-4 h-[38vmin] w-[38vmin] -translate-x-1/2 opacity-60" aria-hidden />

      <div className="relative mx-auto h-44 w-44">
        <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden>
          <defs>
            <path id="seal-rim" d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0" />
            <radialGradient id="seal-face" cx="38%" cy="30%">
              <stop offset="0%" stopColor="rgba(246,239,232,0.10)" />
              <stop offset="60%" stopColor="rgba(246,239,232,0.03)" />
              <stop offset="100%" stopColor="rgba(246,239,232,0)" />
            </radialGradient>
          </defs>
          <circle cx="100" cy="100" r="86" fill="url(#seal-face)" />
          <circle cx="100" cy="100" r="86" fill="none" stroke="rgba(246,239,232,0.13)" />
          <circle cx="100" cy="100" r="60" fill="none" stroke="rgba(246,239,232,0.09)" />
          <g className={reduce ? undefined : 'seal-rim'} style={{ transformOrigin: '100px 100px' }}>
            <text className="fill-ash-dim font-mono" fontSize="8.4" letterSpacing="3.1">
              <textPath href="#seal-rim" startOffset="0">{rim + rim}</textPath>
            </text>
          </g>
        </svg>
        <Sigil className="absolute left-1/2 top-1/2 h-11 w-11 -translate-x-1/2 -translate-y-1/2 opacity-80" strokeWidth={5} />
      </div>

      <span className="eyebrow mt-9 block text-[0.6rem]">Restricted · Stage 04</span>
      <SplitText as="h2" text="THE ARCHIVE IS SEALED" className="display mt-4" delay={0.3} stagger={0.06} />
      <p className="mx-auto mt-6 max-w-xl text-[1.02rem] leading-relaxed text-paper/80">
        Somebody spent the night of the event quietly editing this archive, so it was closed the moment we
        realised and it has stayed closed since. The records inside were repaired the following morning.
      </p>
      <p className="mx-auto mt-4 max-w-xl text-[1.02rem] leading-relaxed text-paper/80">
        Nothing in here will help you yet. What the Curator altered survives in one place only — the two
        minutes they left running on their own laptop. Read what those records said that night, work out
        what they were spelling, and the seal comes off.
      </p>

      <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
        <Link to="/hunt/recording" className="btn btn-primary">
          Go back to the recording <ArrowRight size={16} />
        </Link>
        <Link to="/hunt" className="btn btn-ghost">The case file</Link>
      </div>
    </motion.section>
  );
}

/**
 * What the Curator says when four cards have been opened and they were not
 * the four. Each line is deliberately uninformative: it confirms that the
 * sequence is being watched and nothing else.
 */
const MISSES = [
  'Four cards, and not one of them in the order I used. Try again — I am not counting your mistakes, only your last four.',
  'No. You are opening them the way a person reads a page. I did not read that page.',
  'Still wrong, and still free. Go back to the recording and watch my hand rather than my screen.',
  'You are close enough to be irritating. The order is on the laptop, not in your instincts.',
];

/** A card that leans toward the pointer. Pure CSS 3D, no WebGL. */
function useTilt(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || !enabled) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.transform = `perspective(900px) rotateX(${(0.5 - py) * 9}deg) rotateY(${(px - 0.5) * 11}deg) translateZ(0)`;
    el.style.setProperty('--mx', `${px * 100}%`);
    el.style.setProperty('--my', `${py * 100}%`);
  };
  const onLeave = () => {
    const el = ref.current;
    if (el) el.style.transform = '';
  };
  return { ref, onMove, onLeave };
}

export default function Speakers() {
  const navigate = useNavigate();
  const { team, token } = useSession();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState<Speaker | null>(null);
  const [stage4, setStage4] = useState<StageContent[4] | null>(null);
  const [card, setCard] = useState<CuratorCard | null>(null);
  const [riddleOpen, setRiddleOpen] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [pulse, setPulse] = useState(0);
  const clicks = useRef<string[]>([]);
  const [miss, setMiss] = useState<string | null>(null);
  const missCount = useRef(0);
  const onStage4 = !!team?.unlocked.includes(4);
  const solved = !!team?.solved['4'];

  useEffect(() => { window.scrollTo(0, 0); }, []);

  useEffect(() => {
    if (!token || !onStage4) return;
    let alive = true;
    api.stage(token, 4).then(async (r) => {
      if (!alive || !r.ok) return;
      setStage4(r.content);
      if (r.content.card) { setCard(r.content.card); return; }
      // Re-reveal after a reload in the same browser session.
      try {
        const saved = JSON.parse(sessionStorage.getItem(PATH_KEY) || 'null') as string[] | null;
        if (saved) {
          const rv = await api.revealCurator(token, saved);
          if (alive && rv.ok) setCard(rv.card);
        }
      } catch { /* ignore */ }
    });
    return () => { alive = false; };
  }, [token, onStage4]);

  /**
   * Judges the four cards most recently opened.
   *
   * Against the real backend there is no hash to check: the four ids are posted
   * and the server answers yes or no, so the order never exists in the browser.
   * The no-backend testing build has no server to ask, so it compares a salted
   * hash instead — the same comparison, just performed locally.
   */
  const evaluate = useCallback(async () => {
    if (!stage4 || card || !token) return;
    const attempt = clicks.current.slice();
    if (attempt.length < stage4.pathLength) return;

    const describe = () => attempt.map((p) => p.replace('speaker-', '')).join(' → ');

    if (stage4.pathHash && stage4.pathSalt) {
      const hash = await sha256Hex(stage4.pathSalt + '|' + attempt.join('|'));
      if (hash !== stage4.pathHash) {
        logValidation({ stage: 'path', answer: describe(), verdict: 'wrong', message: 'Not the order the Curator clicked. Nothing revealed.' });
        // one line, and it says nothing about which card or which position
        setMiss(MISSES[missCount.current % MISSES.length]);
        missCount.current += 1;
        sound.play('wrong');
        return;
      }
    }

    const rv = await api.revealCurator(token, attempt);
    logValidation({
      stage: 'path',
      answer: describe(),
      verdict: rv.ok ? 'correct' : 'rejected',
      message: rv.ok ? 'Sequence accepted. The hidden card is revealed.' : rv.message,
    });
    if (rv.ok) {
      try { sessionStorage.setItem(PATH_KEY, JSON.stringify(attempt)); } catch { /* ignore */ }
      sound.play('unlock');
      setRevealing(true);
      setTimeout(() => { setCard(rv.card); setRevealing(false); }, reduce ? 0 : 1500);
      return;
    }
    if (rv.error === 'WRONG_PATH') {
      setMiss(MISSES[missCount.current % MISSES.length]);
      missCount.current += 1;
      sound.play('wrong');
    }
  }, [stage4, card, token, reduce]);

  const recordClick = useCallback((id: string) => {
    if (card) return;
    // The click is counted even if the stage's content has not arrived yet, so
    // somebody who starts clicking the instant the grid paints is not quietly
    // one card short. The effect below judges the sequence once it can.
    clicks.current = [...clicks.current, id].slice(-(stage4?.pathLength ?? 4));
    setPulse(clicks.current.length);
    void evaluate();
  }, [card, stage4, evaluate]);

  // Covers the case where the four cards were opened before the stage's content
  // had loaded: the moment it arrives, the recorded sequence is judged.
  useEffect(() => { void evaluate(); }, [evaluate]);

  const openSpeaker = (s: Speaker) => {
    setMiss(null);
    setOpen(s);
    recordClick(s.id);
  };

  return (
    <Page className="px-5 pb-24 pt-32 md:px-10 md:pt-36" data-stage="4">
      <div className="mx-auto max-w-[86rem]">
        <CaseHeader
          stage={4}
          title="Speakers"
          lead={onStage4
            ? 'Everyone who was scheduled to speak this year. Open a card to read the talk and the archive record filed under it.'
            : 'The directory of everyone who was scheduled to speak this year. Closed to visitors since the night of the event.'}
          team={team}
          aside={team && onStage4 ? <StageTracker team={team} active={4} /> : undefined}
        />

        {!onStage4 && <SealedArchive />}

        {team && onStage4 && !solved && (
          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.78fr)]">
            <div className="panel panel-ember p-5 md:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="stage-chip"><span className="stage-chip-dot" />Stage 04 — active</span>
                  <h2 className="mt-2 font-display text-[1.6rem] leading-tight tracking-[0.015em]">THE SPEAKER WHO NEVER SPOKE</h2>
                </div>
                <SequenceMeter count={card ? 4 : pulse} total={stage4?.pathLength ?? 4} />
              </div>
              {card ? (
                <p className="mt-3 max-w-2xl text-sm text-ash">
                  You found the seat nobody filled. Open the card.
                </p>
              ) : (
                <>
                  <p className="mt-3 max-w-2xl text-[0.95rem] leading-relaxed text-paper/85">
                    “The cursor never wandered. Every card it opened, it opened on purpose, and it closed each one
                    before it reached for the next. The archive still remembers the order I touched them in — so does
                    the recording, if you would rather watch it again than guess.”
                  </p>
                  <p className="mt-3 text-[0.72rem] uppercase tracking-[0.22em] text-ash-dim">The Curator</p>
                  <p className="mt-4 max-w-2xl text-sm text-ash">
                    Open four cards in the order the Curator opened them. Opening the wrong one costs you nothing —
                    keep going and the four most recent are the ones that count.
                  </p>
                </>
              )}
            </div>
            <HintBox stage={4} />
          </div>
        )}

        <AnimatePresence>
          {miss && !card && (
            <motion.div
              className="mt-4"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="rounded-xl border border-refuse/35 bg-refuse/[0.05] px-4 py-3 prose-curator text-[0.86rem] text-paper/85">
                {miss}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {onStage4 && (<>
        <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {config.speakers.map((s, i) => (
            <SpeakerCard key={s.id} speaker={s} index={i} onOpen={() => openSpeaker(s)} enabled={!reduce} />
          ))}

          {/* the slot the hidden card materialises into */}
          <AnimatePresence>
            {(revealing || card) && (
              <motion.li
                key="curator"
                initial={reduce ? { opacity: 1 } : { opacity: 0, scale: 0.9 }}
                animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                className="relative"
              >
                {revealing && !card ? <RevealingSlot /> : card ? (
                  <CuratorCardView card={card} onOpen={() => setRiddleOpen(true)} index={config.speakers.length} />
                ) : null}
              </motion.li>
            )}
          </AnimatePresence>
        </ul>

        <div className="mt-14 grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.78fr)]">
          <p className="max-w-2xl text-sm text-ash">
            Talks and portraits are the speakers' own, from their pages on{' '}
            <a href="https://www.ted.com/talks" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-paper underline decoration-signal underline-offset-4">
              ted.com <ExternalLink size={12} />
            </a>
            . TED and TEDx talks are marked with the event each was given at.
          </p>
          {team && <EvidenceBoard team={team} compact />}
        </div>
        </>)}
      </div>

      {/* a speaker's detail */}
      <Modal open={!!open} onClose={() => setOpen(null)} label={open ? open.name : 'Speaker'} wide>
        {open && (
          <div>
            <div className="flex items-start gap-5">
              <img src={asset(open.photo)} alt="" className="h-24 w-20 shrink-0 rounded-xl object-cover" loading="lazy" />
              <div className="min-w-0">
                <h2 className="font-display text-[2rem] leading-tight">{open.name}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="evidence-chip">{open.topic}</span>
                </div>
              </div>
            </div>
            <h3 className="mt-7 text-lg font-semibold text-paper">{open.talk}</h3>
            <p className="mt-2 text-ash">{open.description}</p>
            {/*
              The catalogue record, rendered exactly the same way for every
              speaker. Four of the eight carry a value that is not what that
              field is supposed to hold, and nothing here says which: no
              highlight, no tooltip, no ordering, no label.
            */}
            <section className="mt-8 rounded-xl border border-line-soft bg-paper/[0.015] p-4 sm:p-5">
              <header className="mb-3 flex items-center justify-between gap-3">
                <span className="eyebrow text-[0.58rem]">Catalogue record</span>
                <span className="font-mono text-[0.62rem] text-ash-dim">{open.event} · {open.year}</span>
              </header>
              <dl className="grid grid-cols-1 gap-x-8 gap-y-2.5 text-[0.82rem] sm:grid-cols-2">
                {[
                  ['Accession', open.record.ref],
                  ['Shelfmark', open.record.shelfmark],
                  ['Catalogued as', open.record.catalogued],
                  ['Transcript', open.record.transcript],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line-soft/60 pb-2 last:border-0 sm:last:border-b">
                    <dt className="shrink-0 text-ash">{k}</dt>
                    <dd className="truncate text-right font-mono text-paper" title={v}>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <button type="button" className="btn btn-ghost mt-8" onClick={() => setOpen(null)}>Close</button>
          </div>
        )}
      </Modal>

      {/* the Curator's riddle */}
      <Modal open={riddleOpen} onClose={() => setRiddleOpen(false)} label="The Curator's riddle" wide>
        {card && (
          <div>
            <div className="flex items-center gap-3">
              <Sigil className="h-8 w-8" />
              <div>
                <div className="font-bold">{card.name}</div>
                <div className="font-mono text-xs text-ash">{card.talk}, {card.duration.toLowerCase()}</div>
              </div>
            </div>
            <div className="prose-curator mt-8 space-y-1 text-[1.02rem] md:text-lg">
              {card.riddle.map((l, i) => (
                <motion.p key={i} initial={reduce ? false : { opacity: 0, filter: 'blur(4px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} transition={{ delay: reduce ? 0 : 0.25 + i * 0.35 }}>{l}</motion.p>
              ))}
            </div>
            <p className="mt-6 border-l-2 border-signal pl-4 font-mono text-sm italic">{card.instruction}</p>
            <div className="mt-8">
              {solved ? (
                <SuccessPanel
                  lines={['You stood where every speaker stands. One door left.']}
                  action={<Link to="/hunt/confession" className="btn btn-primary">Open the confession <ArrowRight size={16} /></Link>}
                />
              ) : (
                <AnswerForm
                  stage={4}
                  large
                  fields={[{ name: 'answer', label: 'Name it', placeholder: 'TWOWORDS', hint: 'Two words, written as one.' }]}
                  submitLabel="Open the last door"
                  onCorrect={(r) => { setRiddleOpen(false); navigate('/hunt/note/3', { state: { lines: r.message } }); }}
                />
              )}
            </div>
          </div>
        )}
      </Modal>

    </Page>
  );
}

/* ------------------------------------------------------------- the cards */
function SpeakerCard({ speaker, index, onOpen, enabled }: { speaker: Speaker; index: number; onOpen: () => void; enabled: boolean }) {
  const { ref, onMove, onLeave } = useTilt(enabled);
  const [loaded, setLoaded] = useState(false);
  return (
    <li className="group/card">
      <div ref={ref} className="tilt h-full" onPointerMove={onMove} onPointerLeave={onLeave}>
        <button
          type="button"
          onClick={onOpen}
          data-speaker-id={speaker.id}
          className="panel relative flex h-full w-full flex-col overflow-hidden text-left transition-colors duration-300 hover:border-ash/55"
          aria-label={`${index + 1}. ${speaker.name}: ${speaker.talk}`}
        >
          <span className="tilt-sheen rounded-[20px]" aria-hidden />
          <span className="tilt-edge rounded-[22px]" aria-hidden />
          <div className="relative aspect-[4/5] w-full overflow-hidden bg-smoke">
            {!loaded && <div className="skeleton absolute inset-0" aria-hidden />}
            <img
              src={asset(speaker.photo)}
              alt={`${speaker.name} on stage`}
              loading={index < 4 ? 'eager' : 'lazy'}
              decoding="async"
              width={800}
              height={1000}
              onLoad={() => setLoaded(true)}
              onError={() => setLoaded(true)}
              className={cx(
                'h-full w-full object-cover grayscale transition-all duration-700 group-hover/card:grayscale-0',
                loaded ? 'opacity-100' : 'opacity-0',
              )}
            />
            {/* the scrim, plus a warm pool that only lights up under the pointer */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-void via-void/30 to-transparent" aria-hidden />
            <div
              className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-700 group-hover/card:opacity-100"
              style={{ background: 'radial-gradient(90% 70% at 50% 100%, rgba(200,55,42,0.22), transparent 70%)' }}
              aria-hidden
            />
            <span className="absolute left-3 top-3 font-mono text-[0.7rem] text-paper/70">{String(index + 1).padStart(2, '0')}</span>
            <span className="absolute right-3 top-3 rounded-full border border-paper/15 bg-void/70 px-2 py-0.5 font-mono text-[0.6rem] text-paper/75 backdrop-blur">
              {speaker.event}
            </span>
          </div>
          <div className="tilt-inner flex flex-1 flex-col p-4">
            <div className="text-[1.02rem] font-semibold leading-tight tracking-[-0.012em] sm:text-lg">{speaker.name}</div>
            <div className="mt-1.5 line-clamp-2 text-sm text-ash">{speaker.talk}</div>
            <div className="mt-3 flex items-center justify-between">
              <span className="eyebrow text-[0.6rem] text-ash-dim">{speaker.topic}</span>
              <span className="font-mono text-[0.62rem] text-ash-dim">{speaker.year}</span>
            </div>
          </div>
          {/* a hairline that draws itself along the bottom edge on hover */}
          <span
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px origin-left scale-x-0 bg-gradient-to-r from-transparent via-ember/70 to-transparent transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/card:scale-x-100"
            aria-hidden
          />
        </button>
      </div>
    </li>
  );
}

/** The dark slot that forms before the hidden card appears. */
function RevealingSlot() {
  return (
    <motion.div
      className="panel relative flex aspect-[4/5] items-center justify-center overflow-hidden border-signal/50"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 0.25, 1, 0.5, 1] }}
      transition={{ duration: 1.4, times: [0, 0.15, 0.3, 0.5, 0.7, 1] }}
    >
      <div className="scanlines absolute inset-0" aria-hidden />
      <motion.div
        className="absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-signal/25 to-transparent"
        initial={{ top: '-20%' }}
        animate={{ top: '110%' }}
        transition={{ duration: 1.3, ease: 'linear' }}
        aria-hidden
      />
      <span className="font-mono text-[0.68rem] uppercase tracking-[0.3em] text-signal">recovering</span>
    </motion.div>
  );
}

function CuratorCardView({ card, onOpen, index }: { card: CuratorCard; onOpen: () => void; index: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? { opacity: 1 } : { opacity: 0, rotateY: -22, scale: 0.94 }}
      animate={{ opacity: 1, rotateY: 0, scale: 1 }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      style={{ perspective: 900 }}
      className="h-full"
    >
      <button
        type="button"
        onClick={onOpen}
        className="card-curator group relative flex h-full w-full flex-col overflow-hidden rounded-[20px] text-left"
        aria-label="THE CURATOR: THE IDEA I NEVER GAVE. Open the riddle."
      >
        <div className="scanlines relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden">
          {/* the seat nobody filled: a silhouette that never resolves */}
          <svg viewBox="0 0 100 120" className="absolute bottom-0 h-[82%] opacity-[0.06]" aria-hidden>
            <circle cx="50" cy="38" r="20" fill="#e58a7e" />
            <path d="M10 120 C12 80 30 66 50 66 C70 66 88 80 90 120 Z" fill="#e58a7e" />
          </svg>
          {/* the circle, seen from directly above, for the only time on the site */}
          <motion.span
            className="pointer-events-none absolute left-1/2 top-1/2 h-[62%] w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(200,55,42,0.3), rgba(125,28,20,0.1) 62%, transparent 72%)' }}
            animate={reduce ? undefined : { opacity: [0.55, 0.9, 0.55], scale: [0.97, 1.03, 0.97] }}
            transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden
          />
          <Sigil
            strokeWidth={3.4}
            className="relative h-24 w-24 text-[#f0cfc9] drop-shadow-[0_0_30px_rgba(200,55,42,0.55)] transition-all duration-700 group-hover:scale-105 sm:h-28 sm:w-28"
          />
          <span className="absolute left-3 top-3 font-mono text-[0.7rem] text-[#e58a7e]">{String(index + 1).padStart(2, '0')}</span>
          <span className="stamp-recovered absolute right-3 top-3 font-mono">Recovered</span>
        </div>
        <div className="relative flex flex-1 flex-col p-4">
          <div className="font-display text-[1.3rem] leading-tight tracking-[0.02em] sm:text-[1.45rem]">{card.name}</div>
          <div className="mt-1 text-sm text-paper/75">{card.talk}</div>
          <div className="mt-2 font-mono text-[0.7rem] text-[#e58a7e]">{card.duration}</div>
        </div>
      </button>
    </motion.div>
  );
}

/**
 * How many cards have been opened in a row, and nothing else: never which
 * cards, never whether they were the right ones. It exists so the player can
 * see that opening cards is being counted at all.
 */
function SequenceMeter({ count, total }: { count: number; total: number }) {
  return (
    <div className="shrink-0 text-right">
      <div className="flex items-center justify-end gap-2">
        <span className="eyebrow text-[0.6rem]">cards opened</span>
        <div className="flex gap-1.5" role="img" aria-label={`${Math.min(count, total)} of ${total} cards opened in a row`}>
          {Array.from({ length: total }).map((_, i) => (
            <span
              key={i}
              className={cx(
                'h-1.5 w-5 rounded-full transition-all duration-300',
                i < Math.min(count, total) ? 'bg-signal shadow-[0_0_10px_var(--color-signal-glow)]' : 'bg-line',
              )}
            />
          ))}
        </div>
      </div>
      <span className="mt-1.5 block font-mono text-[0.6rem] text-ash-dim">
        {count >= total ? 'the last four are being read' : `${total - Math.min(count, total)} more`}
      </span>
    </div>
  );
}
