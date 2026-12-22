import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { asset, config, type Speaker } from '../config';
import { api, sha256Hex } from '../lib/api';
import { useSession } from '../lib/session';
import { sound } from '../lib/sound';
import { logValidation } from '../lib/testing';
import type { CuratorCard, StageContent } from '../lib/types';
import { cx } from '../lib/util';
import { Sigil } from '../components/Brand';
import { AnswerForm, HintPanel, Modal, StageTracker, SuccessPanel } from '../components/HuntUI';
import { CaseHeader, EvidenceBoard, NEXT_STEP, Transmission } from '../components/Investigation';
import { Page } from '../components/Layout';

const PATH_KEY = 'mi-curator-path';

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
  const { team, token } = useSession();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState<Speaker | null>(null);
  const [stage4, setStage4] = useState<StageContent[4] | null>(null);
  const [card, setCard] = useState<CuratorCard | null>(null);
  const [riddleOpen, setRiddleOpen] = useState(false);
  const [transmission, setTransmission] = useState<string[] | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [pulse, setPulse] = useState(0);
  const clicks = useRef<string[]>([]);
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

  const recordClick = useCallback(async (id: string) => {
    if (!stage4 || card || !token) return;
    clicks.current = [...clicks.current, id].slice(-stage4.pathLength);
    setPulse(clicks.current.length);
    if (clicks.current.length < stage4.pathLength) return;
    const attempt = clicks.current.slice();
    const hash = await sha256Hex(stage4.pathSalt + '|' + attempt.join('|'));
    if (hash !== stage4.pathHash) {
      logValidation({ stage: 'path', answer: attempt.map((p) => p.replace('speaker-', '')).join(' → '), verdict: 'wrong', message: 'Not the order the Curator clicked. Nothing revealed.' });
      return;
    }
    const rv = await api.revealCurator(token, attempt);
    logValidation({
      stage: 'path',
      answer: attempt.map((p) => p.replace('speaker-', '')).join(' → '),
      verdict: rv.ok ? 'correct' : 'rejected',
      message: rv.ok ? 'Sequence accepted. The hidden card is revealed.' : rv.message,
    });
    if (rv.ok) {
      try { sessionStorage.setItem(PATH_KEY, JSON.stringify(attempt)); } catch { /* ignore */ }
      sound.play('unlock');
      setRevealing(true);
      setTimeout(() => { setCard(rv.card); setRevealing(false); }, reduce ? 0 : 1500);
    }
  }, [stage4, card, token, reduce]);

  const openSpeaker = (s: Speaker) => {
    setOpen(s);
    void recordClick(s.id);
  };

  return (
    <Page className="px-5 pb-24 pt-32 md:px-10 md:pt-36" data-stage="4">
      <div className="mx-auto max-w-[86rem]">
        <CaseHeader
          stage={4}
          title="Speakers"
          lead="The voices on our red circle this year. Select a speaker to read about their talk."
          team={team}
          aside={team && onStage4 ? <StageTracker team={team} active={4} /> : undefined}
        />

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
              <p className="mt-3 max-w-2xl text-sm text-ash">
                {card
                  ? 'You found the seat nobody filled. Open the card.'
                  : 'Somewhere on this page is a seat nobody filled. The Curator already showed you how to find it — you watched them do it.'}
              </p>
            </div>
            <HintPanel stage={4} />
          </div>
        )}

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
          {team && onStage4 && <EvidenceBoard team={team} compact />}
        </div>
      </div>

      {/* a speaker's detail */}
      <Modal open={!!open} onClose={() => setOpen(null)} label={open ? open.name : 'Speaker'} wide>
        {open && (
          <div>
            <div className="flex items-start gap-5">
              <img src={asset(open.photo)} alt="" className="h-24 w-20 shrink-0 rounded-xl object-cover" loading="lazy" />
              <div className="min-w-0">
                <h2 className="font-display text-[2rem] leading-tight">{open.name}</h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className="evidence-chip">{open.event} · {open.year}</span>
                  <span className="evidence-chip text-ash">{open.topic}</span>
                </div>
              </div>
            </div>
            <h3 className="mt-7 text-lg font-semibold text-paper">{open.talk}</h3>
            <p className="mt-2 text-ash">{open.description}</p>
            {open.slip && (
              <figure className="mt-7 flex items-start gap-4 rounded-xl border border-dashed border-white/12 bg-white/[0.02] p-4">
                <span className="font-display text-[1.45rem] leading-none text-signal">{open.slip.mark}</span>
                <figcaption className="min-w-0">
                  <span className="block font-mono text-[1.05rem] tracking-[0.22em] text-paper">{open.slip.text}</span>
                  <span className="mt-1.5 block text-[0.76rem] text-ash-dim">
                    Catalogue slip found clipped to this card. Left in the archive as received.
                  </span>
                </figcaption>
              </figure>
            )}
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
                  lines={transmission ?? ['You stood where every speaker stands. One door left.']}
                  action={<Link to="/hunt/confession" className="btn btn-primary">Open the confession <ArrowRight size={16} /></Link>}
                />
              ) : (
                <AnswerForm
                  stage={4}
                  large
                  fields={[{ name: 'answer', label: 'Name it', placeholder: 'TWOWORDS', hint: 'Two words, written as one.' }]}
                  submitLabel="Open the last door"
                  onCorrect={(r) => { setRiddleOpen(false); setTransmission(r.message); }}
                />
              )}
            </div>
          </div>
        )}
      </Modal>

      <Transmission
        open={!!transmission}
        lines={transmission ?? []}
        next={NEXT_STEP.confession}
        onClose={() => setTransmission(null)}
      />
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

/** Four quiet dots: how many cards you have opened in a row. No order shown. */
function SequenceMeter({ count, total }: { count: number; total: number }) {
  return (
    <div className="flex items-center gap-2" title="Cards opened in this run">
      <span className="eyebrow text-[0.6rem]">sequence</span>
      <div className="flex gap-1.5">
        {Array.from({ length: total }).map((_, i) => (
          <span key={i} className={cx('h-1.5 w-5 rounded-full transition-colors duration-300', i < Math.min(count, total) ? 'bg-signal' : 'bg-line')} />
        ))}
      </div>
    </div>
  );
}
