import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { RotateCcw, Film } from 'lucide-react';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { sound } from '../lib/sound';
import type { Finish, StageContent } from '../lib/types';
import { clockTime, ordinal } from '../lib/util';
import { Sigil, Spinner, Wordmark } from '../components/Brand';
import { humanDuration } from '../components/Competition';
import { AnswerForm, CuratorReply, StageGate, StageTracker } from '../components/HuntUI';
import { HintBox } from '../components/Hints';
import { EvidenceBoard, Objective } from '../components/Investigation';
import { Page } from '../components/Layout';

export default function Confession() {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <Page className="min-h-[100svh] bg-black" data-stage="5">
      <StageGate stage={5}>
        <ConfessionInner />
      </StageGate>
    </Page>
  );
}

function ConfessionInner() {
  const { token, team } = useSession();
  const reduce = useReducedMotion();
  const [content, setContent] = useState<StageContent[5] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [shown, setShown] = useState(0);
  const [finish, setFinish] = useState<Finish | null>(team?.finish ?? null);
  const [playReveal, setPlayReveal] = useState(false);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    api.stage(token, 5).then((r) => {
      if (!alive) return;
      if (r.ok) setContent(r.content);
      else setErr(r.message);
    });
    return () => { alive = false; };
  }, [token]);

  const total = content ? content.lines.length + 1 : 0;
  useEffect(() => {
    if (!content) return;
    if (reduce || team?.finish) { setShown(total); return; }
    if (shown >= total) return;
    const id = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 1200 : 1350);
    return () => clearTimeout(id);
  }, [content, shown, total, reduce, team?.finish]);

  useEffect(() => { if (team?.finish) setFinish(team.finish); }, [team?.finish]);

  const done = shown >= total;
  const outOfTries = !!team && !team.finish && !team.unlimitedTries && team.finalTriesLeft <= 0;

  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[60vh] overflow-hidden" aria-hidden>
        <div className="glow glow-signal absolute left-1/2 top-[-18%] h-[46vmin] w-[46vmin] -translate-x-1/2 opacity-40" />
      </div>

      <div className="relative mx-auto flex min-h-[100svh] max-w-4xl flex-col px-5 pb-24 pt-32 md:px-10 md:pt-40">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: done ? 1 : 0.35 }} transition={{ duration: 1 }} className="flex items-center justify-between gap-4">
          <span className="eyebrow text-signal">Stage 05</span>
          <StageTracker team={team} active={5} />
        </motion.div>

        {!content && !err && <div className="mt-24"><Spinner label="Something is being typed" /></div>}
        {err && <div className="mt-24"><CuratorReply lines={[err]} tone="wrong" /></div>}

        {content && (
          <section aria-labelledby="conf-title" className="mt-14 md:mt-20">
            <h1 id="conf-title" className="sr-only">{content.title}</h1>
            <div className="space-y-5 font-mono text-[1.05rem] leading-[1.78] md:space-y-6 md:text-[1.3rem]" aria-live="polite">
              {content.lines.map((l, i) => (
                <AnimatePresence key={i}>
                  {i < shown && (
                    <motion.p
                      initial={reduce ? false : { opacity: 0, filter: 'blur(6px)', y: 6 }}
                      animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                      transition={{ duration: 1.1, ease: 'easeOut' }}
                      className={i === content.lines.length - 1 ? 'pt-4 text-paper' : i >= 5 ? 'text-paper' : 'text-paper/80'}
                    >
                      {l}
                    </motion.p>
                  )}
                </AnimatePresence>
              ))}
              {shown > content.lines.length && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-3 text-ash">
                  {content.signature} <Sigil className="h-5 w-5" glow={false} />
                </motion.p>
              )}
            </div>

            {!done && (
              <button type="button" className="mt-10 font-mono text-xs text-ash underline underline-offset-4 hover:text-paper" onClick={() => setShown(total)}>
                Show everything now
              </button>
            )}

            <AnimatePresence>
              {done && (
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: reduce ? 0 : 0.4 }} className="mt-16 grid items-start gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)]">
                  <div className="panel p-6 md:p-8">
                    {finish ? (
                      <div>
                        <p className="text-lg font-semibold">You have already brought the idea home.</p>
                        <p className="mt-2 text-ash">
                          {finish.rank
                            ? `Finished ${ordinal(finish.rank)} at ${clockTime(finish.at)}.`
                            : `Finished at ${clockTime(finish.at)}. Your position is still being confirmed.`}
                        </p>
                        <button type="button" className="btn btn-primary mt-6" onClick={() => setPlayReveal(true)}><RotateCcw size={16} /> Replay the ending</button>
                      </div>
                    ) : outOfTries ? (
                      <CuratorReply lines={['You have used all five attempts. The idea stays with me.', 'Watch the leaderboard. Someone else may still bring it home.']} tone="wrong" />
                    ) : (
                      <>
                        <h2 className="text-xl font-bold">Bring me the word, and the moment it existed.</h2>
                        <p className="mt-2 text-sm text-ash">
                          Both are checked together.{' '}
                          <span className="text-paper">
                            {team?.unlimitedTries ? 'Testing mode: attempts are not limited.' : `${team?.finalTriesLeft ?? 5} of 5 attempts left.`}
                          </span>{' '}
                          A timestamp the Curator cannot read does not cost an attempt.
                        </p>
                        <div className="mt-6">
                          <AnswerForm
                            stage={5}
                            large
                            fields={[
                              { name: 'answer', label: 'Hidden word', placeholder: 'WORD' },
                              { name: 'time', label: 'Timestamp', placeholder: 'm:ss', inputMode: 'text', hint: 'Written as 0:42, 00:42 or 42 seconds.' },
                            ]}
                            submitLabel="Submit final answer"
                            footer={
                              <Link to="/hunt/recording" className="inline-flex items-center gap-2 text-sm text-ash underline decoration-signal underline-offset-4 hover:text-paper">
                                <Film size={14} /> Rewatch the recording
                              </Link>
                            }
                            onCorrect={(r) => {
                              if (r.finish) setFinish(r.finish);
                              setPlayReveal(true);
                            }}
                          />
                        </div>
                      </>
                    )}
                  </div>
                  <div className="space-y-6">
                    <Objective team={team} stage={5} />
                    <EvidenceBoard team={team} />
                    {!finish && !outOfTries && <HintBox stage={5} />}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        )}
      </div>

      {createPortal(<AnimatePresence>{playReveal && finish && <FinalReveal finish={finish} onClose={() => setPlayReveal(false)} />}</AnimatePresence>, document.body)}
    </div>
  );
}

/* --------------------------------------------------------------- reveal */
function FinalReveal({ finish, onClose }: { finish: Finish; onClose: () => void }) {
  const reduce = useReducedMotion();
  const { team } = useSession();
  // How much of the hour was left when the answer landed. Both ends of the sum
  // are server timestamps, so this is the real figure rather than a local one.
  const baseDeadline = team?.competition?.baseDeadlineAt;
  const spare = baseDeadline && finish.withinLimit !== false
    ? Math.max(0, Math.round((Date.parse(baseDeadline) - Date.parse(finish.at)) / 1000))
    : finish.withinLimit === false ? 0 : null;
  const [phase, setPhase] = useState(reduce ? 3 : 0);
  useEffect(() => {
    sound.play('reveal');
    if (reduce) return;
    const t = [setTimeout(() => setPhase(1), 900), setTimeout(() => setPhase(2), 2600), setTimeout(() => setPhase(3), 2600 + finish.lines.length * 650 + 400)];
    return () => t.forEach(clearTimeout);
  }, [reduce, finish.lines.length]);
  // Same reason as the overlays: an inline onClose would re-run this on every
  // render, and this effect holds body scroll for as long as the reveal is up.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, []);

  const word = `${finish.word || 'THE IDEA'}.`;
  return (
    <motion.div
      className="fixed inset-0 z-[65] overflow-y-auto bg-black"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6 }}
      role="dialog"
      aria-modal="true"
      aria-label="The idea is found"
    >
      {/*
        The ending is the circle doing what the Curator said it does: an idea
        leaving it and coming back. An ember blooms where the stage would be,
        rings keep leaving it, and the one red on the site is finally let off
        its leash — for this screen only.
      */}
      {!reduce && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
          <div
            className="bloom h-[86vmin] w-[86vmin]"
            style={{ background: 'radial-gradient(circle, rgba(200,55,42,0.3), rgba(125,28,20,0.12) 44%, transparent 68%)' }}
          />
          <motion.div
            className="fixed left-1/2 top-1/2 h-[40vmin] w-[40vmin] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(236,238,242,0.14), transparent 62%)' }}
            initial={{ scale: 0.3, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 2.8, ease: [0.16, 1, 0.3, 1] }}
          />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <motion.span
              key={i}
              className="ripple-ring"
              style={{ borderColor: i % 2 ? 'rgba(200,55,42,0.5)' : 'rgba(226,232,242,0.4)' }}
              initial={{ width: 24, height: 24, opacity: 0 }}
              animate={{ width: [24, 2400], height: [24, 2400], opacity: [0, 0.85 - i * 0.11, 0] }}
              transition={{ duration: 5, delay: 0.6 + i * 0.6, repeat: Infinity, repeatDelay: 2.4, ease: [0.16, 1, 0.3, 1] }}
            />
          ))}
          {/* embers drifting up out of the circle */}
          {Array.from({ length: 18 }).map((_, i) => (
            <motion.span
              key={`e${i}`}
              className="absolute bottom-[-4vh] h-[3px] w-[3px] rounded-full"
              style={{ left: `${8 + ((i * 37) % 84)}%`, background: i % 3 ? 'rgba(200,55,42,0.75)' : 'rgba(236,238,242,0.6)' }}
              initial={{ opacity: 0, y: 0 }}
              animate={{ opacity: [0, 0.9, 0], y: [-20, -(60 + ((i * 53) % 55)) * 10] }}
              transition={{ duration: 9 + (i % 5) * 1.6, delay: 1.2 + i * 0.42, repeat: Infinity, ease: 'linear' }}
            />
          ))}
        </div>
      )}

      <div className="relative mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center px-6 py-20 text-center">
        <motion.div
          initial={reduce ? false : { opacity: 0 }}
          animate={phase >= 1 ? { opacity: 1 } : {}}
          transition={{ duration: 1 }}
          className="mb-8 text-[0.7rem]"
        >
          <Wordmark className="text-2xl" />
        </motion.div>

        <h2 className="flex font-display text-[clamp(4rem,19vw,12rem)] font-normal leading-[0.95] tracking-[0.06em]" aria-label={finish.word || 'The idea'}>
          {word.split('').map((c, i) => (
            <motion.span
              key={i}
              className={c === '.' ? 'text-ember' : ''}
              initial={reduce ? false : { opacity: 0, filter: 'blur(18px)', scale: 1.25 }}
              animate={phase >= 1 || reduce ? { opacity: 1, filter: 'blur(0px)', scale: 1 } : {}}
              transition={{ duration: 1.1, delay: i * 0.28, ease: [0.16, 1, 0.3, 1] }}
            >
              {c}
            </motion.span>
          ))}
        </h2>

        <div className="mt-10 space-y-2 font-mono text-[1.02rem] leading-relaxed md:text-lg">
          {finish.lines.map((l, i) => (
            <motion.p
              key={i}
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={phase >= 2 || reduce ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.8, delay: reduce ? 0 : i * 0.65 }}
              className={i >= finish.lines.length - 2 ? 'pt-3 text-xl font-semibold text-paper md:text-2xl' : 'text-paper/80'}
            >
              {l}
            </motion.p>
          ))}
        </div>

        <motion.div initial={reduce ? false : { opacity: 0, y: 10 }} animate={phase >= 3 ? { opacity: 1, y: 0 } : {}} transition={{ duration: 0.8 }} className="mt-14 w-full">
          <dl className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
            <div className="bg-black p-5">
              <dt className="eyebrow">Investigator</dt>
              <dd className="mt-1 text-lg font-bold">{finish.teamName}</dd>
            </div>
            <div className="bg-black p-5">
              <dt className="eyebrow">Finishing position</dt>
              <dd className="mt-1 text-lg font-bold">{finish.rank ? ordinal(finish.rank) : 'Confirming'}</dd>
            </div>
            <div className="bg-black p-5">
              <dt className="eyebrow">Completed at</dt>
              <dd className="mt-1 font-mono text-lg tabular-nums">{clockTime(finish.at)}</dd>
              <dd className="font-mono text-[0.68rem] text-ash">{new Date(finish.at).toLocaleDateString()} (server time)</dd>
            </div>
            {finish.totalSeconds != null && (
              <>
                <div className="bg-black p-5">
                  <dt className="eyebrow">Total time</dt>
                  <dd className="mt-1 font-mono text-lg tabular-nums">{humanDuration(finish.totalSeconds)}</dd>
                  <dd className="font-mono text-[0.68rem] text-ash">
                    {finish.withinLimit === false ? 'after the time limit' : 'inside the hour'}
                  </dd>
                </div>
                <div className="bg-black p-5">
                  <dt className="eyebrow">Time to spare</dt>
                  <dd className="mt-1 font-mono text-lg tabular-nums">{spare != null ? humanDuration(spare) : '—'}</dd>
                </div>
                <div className="bg-black p-5">
                  <dt className="eyebrow">Hints used</dt>
                  <dd className="mt-1 font-mono text-lg tabular-nums">{finish.hintsUsed ?? 0}</dd>
                </div>
              </>
            )}
          </dl>
          <p className="mt-10 font-display text-[1.35rem] leading-relaxed text-paper/75 md:text-[1.6rem]">“Now go and be insufferable about it.”</p>
          <p className="mt-2 text-[0.72rem] uppercase tracking-[0.22em] text-ash-dim">The Curator</p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link to="/hunt/leaderboard" className="btn btn-primary">See the leaderboard</Link>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
