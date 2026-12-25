import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, Lock, LockOpen, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { config, STAGE_BRIEFS, STAGE_ROUTES, STAGE_TITLES } from '../config';
import { api } from '../lib/api';
import { currentStage, stageDone, useSession } from '../lib/session';
import type { StageContent } from '../lib/types';
import { cx, dateTime } from '../lib/util';
import { DecodeText, RecIndicator, Relic, Spinner, Horizon, Wordmark } from '../components/Brand';
import { AnswerForm, Countdown, CuratorReply, PuzzleBlocks, StageTracker, SuccessPanel } from '../components/HuntUI';
import { HintBox } from '../components/Hints';
import { BridgeScene } from '../components/BridgeScene';
import { EvidenceBoard, Objective } from '../components/Investigation';
import { Page } from '../components/Layout';
import { CompetitionClockLarge, ResultSummary } from '../components/Competition';

export default function Hunt() {
  const loc = useLocation();
  useEffect(() => {
    const target = (loc.state as { scrollTo?: string } | null)?.scrollTo;
    if (target) setTimeout(() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
    else window.scrollTo(0, 0);
  }, [loc.state, loc.key]);

  return (
    <Page>
      <Hero />
      <CaseFile />
      <HowItWorks />
      <Trail />
      <Bridge />
      <SessionPanel />
      <Rules />
    </Page>
  );
}

/* ------------------------------------------------------------------ hero */
function Hero() {
  const { status, team, refresh, live } = useSession();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const launchAt = status?.launchAt ?? new Date(config.launchAt).toISOString();
  const state = status?.state ?? 'live';
  const onLaunch = useCallback(() => { void refresh(); }, [refresh]);
  const d = (s: number) => (reduce ? 0 : s);
  const solved = team ? [1, 3, 4, 5].filter((s) => team.solved[String(s) as '1' | '3' | '4' | '5']).length : 0;

  return (
    <section className="relative flex min-h-[100svh] flex-col overflow-hidden pb-20 pt-28 md:pb-24" aria-labelledby="hero-title">
      <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: d(2.6), delay: d(0.4), ease: 'easeOut' }}>
        <Horizon />
      </motion.div>
      {/* the relic hangs behind the type, lit from the horizon */}
      <motion.div
        className="pointer-events-none absolute left-1/2 top-[8%] h-[48vh] w-[108vw] -translate-x-1/2 opacity-[0.16] md:top-[2%] md:h-[64vh] md:w-[52vw] md:opacity-35"
        style={{ maskImage: 'radial-gradient(55% 55% at 50% 42%, #000 26%, transparent 88%)', WebkitMaskImage: 'radial-gradient(55% 55% at 50% 42%, #000 26%, transparent 88%)' }}
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: d(2.2), delay: d(0.5), ease: [0.16, 1, 0.3, 1] }}
      >
        <Relic className="h-full w-full" />
      </motion.div>

      <div className="relative mx-auto flex w-full max-w-[86rem] flex-1 flex-col px-5 md:px-10">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: d(0.15), duration: d(1) }} className="flex items-center justify-between">
          <RecIndicator />
          <span className="text-[0.68rem] uppercase tracking-[0.2em] text-ash">{config.eventName}</span>
        </motion.div>

        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: d(1.1), duration: d(0.9) }}
            className="eyebrow text-ash-dim"
          >
            {config.huntSubtitle}
          </motion.p>

          <motion.h1
            id="hero-title"
            className="mt-7 w-full"
            initial={{ opacity: 0, filter: 'blur(16px)', scale: 1.04 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            transition={{ delay: d(0.5), duration: d(1.9), ease: [0.16, 1, 0.3, 1] }}
          >
            <Wordmark glow className="text-[clamp(2.9rem,12.5vw,9.5rem)]" />
          </motion.h1>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: d(1.5), duration: d(1) }}
            className="mt-8 flex w-full max-w-xl items-center justify-center gap-4 md:mt-10"
          >
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-white/15" />
            <span className="whitespace-nowrap text-[0.68rem] uppercase tracking-[0.26em] text-ash">
              {config.caseNumber} · <DecodeText text={config.caseName} trigger={2} className="text-paper" />
            </span>
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-white/15" />
          </motion.div>

          <motion.blockquote
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: d(1.8), duration: d(0.9) }}
            className="mt-10 max-w-xl"
          >
            <p className="font-display text-[1.35rem] leading-[1.45] text-paper/90 md:text-[1.6rem]">“{config.curatorLine}”</p>
            <footer className="mt-3 text-[0.72rem] uppercase tracking-[0.22em] text-ash">The Curator</footer>
          </motion.blockquote>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: d(2.05), duration: d(0.9) }}
            className="mt-11 flex flex-col items-center gap-6"
          >
            {state === 'scheduled' && (
              <div>
                <p className="mb-4 text-sm text-ash">The trail opens in</p>
                <Countdown target={launchAt} onDone={onLaunch} />
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  // In the competition, nothing happens until the hour has been
                  // started, so send them to the entry page rather than a stage.
                  if (live && !team?.competition) { navigate('/join'); return; }
                  const c = team ? currentStage(team) : 1;
                  if (c <= 1) document.getElementById('bridge')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  else navigate(STAGE_ROUTES[Math.min(c, 5)]);
                }}
              >
                {live && !team?.competition
                  ? 'Enter the competition'
                  : team?.finish ? 'See your result' : solved ? 'Continue the investigation' : 'Begin the investigation'} <ArrowRight size={16} />
              </button>
              <button type="button" className="btn btn-ghost backdrop-blur" onClick={() => document.getElementById('trail')?.scrollIntoView({ behavior: 'smooth' })}>
                The five stages
              </button>
            </div>

            {state === 'live' && (
              <div className="inline-flex items-center gap-2.5 text-[0.82rem] text-ash">
                <span className="rec-dot" />
                <span>
                  {live && !team?.competition
                    ? 'Sign in, name your team, and start the clock when you are ready.'
                    : solved ? `${solved} of 4 keys recovered` : 'The trail is open. Start at the bridge.'}
                </span>
              </div>
            )}
            {state === 'paused' && <p className="text-[0.95rem] text-ash">The hunt is paused. Hold on to your answers.</p>}
            {state === 'ended' && <p className="text-[0.95rem] text-ash">The idea has been found. <Link to="/hunt/leaderboard" className="link">See who found it</Link>.</p>}
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: d(2.5), duration: d(1) }}
          className="flex items-center justify-between text-[0.68rem] uppercase tracking-[0.2em] text-ash-dim"
        >
          <span>{config.eventDateLabel} · {config.launchTimeLabel}</span>
          <span className="hidden items-center gap-2 sm:inline-flex">
            Scroll <ChevronDown size={13} className="animate-bounce" />
          </span>
        </motion.div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- case file */
function Redacted({ children }: { children: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="redact" data-open={open} tabIndex={0} role="button" aria-label={open ? children : 'Redacted. Press to reveal.'} onClick={() => setOpen((o) => !o)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen((o) => !o))}>
      {children}
    </span>
  );
}

function CaseFile() {
  return (
    <section className="relative z-10 px-5 py-24 md:px-8 md:py-32" aria-labelledby="case-title">
      <div className="mx-auto max-w-6xl">
        <span className="eyebrow">{config.caseNumber}</span>
        <h2 id="case-title" className="mt-4 display">The case file</h2>
        <div className="panel relative mt-10 overflow-hidden">
          <div className="stamp pointer-events-none absolute bottom-5 right-5 px-3.5 py-1 text-[0.6rem] uppercase md:bottom-9 md:right-9 md:text-[0.65rem]">Classified</div>
          <div className="grid gap-0 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
            <dl className="space-y-5 border-b border-line-soft p-6 md:border-b-0 md:border-r md:p-10">
              {[
                ['Reported', 'The night before the event'],
                ['Missing', <>The <Redacted>closing talk</Redacted>. No slides, no script, no title.</>],
                ['Evidence', 'One line in the event inbox, and two minutes of screen recording.'],
                ['Suspect', 'Signs only as “The Curator”'],
                ['Status', 'Open. Five doors between you and the idea.'],
              ].map(([k, v], i) => (
                <div key={i}>
                  <dt className="eyebrow">{k}</dt>
                  <dd className="mt-1.5 text-[1.02rem]">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="p-6 md:p-10">
              <p className="max-w-[62ch] text-lg leading-relaxed text-paper/90 md:text-xl">
                The night before the event, the closing talk vanished from our servers. No slides, no script, no title. All we found was a single line in the event inbox, signed <span className="font-semibold">The Curator</span>.
              </p>
              <figure className="panel-flush mt-8 p-5 md:p-6">
                <div className="flex items-center justify-between font-mono text-[0.72rem] text-ash">
                  <span>From: curator@<Redacted>unknown.sender</Redacted></span>
                  <span>23:58</span>
                </div>
                <blockquote className="mt-4 font-mono text-[1.02rem] leading-relaxed md:text-lg">
                  “An idea isn't worth spreading until someone works to find it. I've left you a trail. Start at the bridge.”
                </blockquote>
              </figure>
              <p className="mt-8 text-lg font-semibold">Find the idea before anyone else, and bring it home.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- how it works */
function HowItWorks() {
  const steps = [
    { t: 'Open the site and play', b: 'No sign-in, no account, no registration form, no Team ID and no PIN. The trail is open the moment the page loads.' },
    { t: 'Work the evidence', b: 'Five stages, in order: a riddle, a recovered screen recording, a message, our own Speakers page, and a confession. Each one hands you something the next one needs.' },
    { t: 'Keep what you find', b: 'Everything you recover is pinned to your evidence board. The last door asks you to count something you picked up three stages earlier.' },
    { t: 'Bring the idea home', b: 'Progress is kept in this browser, so you can close the tab and come back. Finish all five and the Curator tells you what you actually found.' },
  ];
  return (
    <section className="relative z-10 border-t border-line-soft px-5 py-24 md:px-8 md:py-28" aria-labelledby="how-title">
      <div className="mx-auto grid max-w-6xl gap-12 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div>
          <span className="eyebrow">Briefing</span>
          <h2 id="how-title" className="mt-4 display">How the hunt works</h2>
          <p className="mt-5 max-w-sm text-ash">Everything happens on your phone or laptop. Answers are checked away from the browser, so there is nothing to find by reading the page source.</p>
        </div>
        <ol className="space-y-0">
          {steps.map((s, i) => (
            <li key={s.t} className="grid grid-cols-[3rem_1fr] gap-4 border-t border-line-soft py-6 first:border-t-0 first:pt-0 md:grid-cols-[4rem_1fr]">
              <span className="font-mono text-sm text-signal">{String(i + 1).padStart(2, '0')}</span>
              <div>
                <h3 className="text-xl font-bold tracking-tight">{s.t}</h3>
                <p className="mt-2 max-w-[60ch] text-ash">{s.b}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- trail */
function Trail() {
  const { team, status } = useSession();
  const navigate = useNavigate();
  const live = status?.state === 'live' || status?.state === 'ended' || status?.state === 'paused';
  return (
    <section id="trail" className="relative z-10 border-t border-line-soft px-5 py-24 md:px-8 md:py-28" aria-labelledby="trail-title">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <span className="eyebrow">The trail</span>
            <h2 id="trail-title" className="mt-4 display">Five doors</h2>
          </div>
          {team && <StageTracker team={team} />}
        </div>
        <ul className="mt-10 border-t border-line-soft">
          {[1, 2, 3, 4, 5].map((s) => {
            const done = stageDone(team, s);
            const open = live && (team ? team.unlocked.includes(s) : s === 1);
            const label = done ? 'Solved' : open ? 'Open' : s === 1 && !live ? 'Opens at launch' : 'Locked';
            const go = () => {
              if (s === 1) document.getElementById('bridge')?.scrollIntoView({ behavior: 'smooth' });
              else navigate(STAGE_ROUTES[s]);
            };
            return (
              <li key={s} className="border-b border-line-soft">
                <button
                  type="button"
                  onClick={go}
                  disabled={!open && !done}
                  className={cx('group grid w-full grid-cols-[2.75rem_1fr_auto] items-center gap-3 py-5 text-left transition-colors md:grid-cols-[5rem_1fr_auto] md:py-7', open || done ? 'hover:bg-paper/[0.03]' : 'cursor-not-allowed')}
                >
                  <span className={cx('font-mono text-sm md:text-base', done ? 'text-signal' : open ? 'text-paper' : 'text-ash-dim')}>{String(s).padStart(2, '0')}</span>
                  <span className="min-w-0">
                    <span className={cx('block font-display text-[1.3rem] leading-tight tracking-[0.02em] md:text-[2rem]', done || open ? 'text-paper' : 'text-ash-dim')}>{STAGE_TITLES[s]}</span>
                    <span className={cx('mt-1 block max-w-[52ch] text-sm', open || done ? 'text-ash' : 'text-ash-dim/70')}>
                      {open || done ? STAGE_BRIEFS[s] : 'Sealed until the door before it opens.'}
                    </span>
                  </span>
                  <span className={cx('flex items-center gap-2 text-xs md:text-sm', done ? 'text-signal' : open ? 'text-paper' : 'text-ash-dim')}>
                    <span className="hidden sm:inline">{label}</span>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span key={done ? 'd' : open ? 'o' : 'l'} initial={{ rotate: -40, opacity: 0, scale: 0.6 }} animate={{ rotate: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ duration: 0.35 }} className={cx('flex h-9 w-9 items-center justify-center rounded-full border', done ? 'border-signal bg-signal text-void' : open ? 'border-paper' : 'border-line')}>
                        {done ? <Check size={16} strokeWidth={3} /> : open ? <LockOpen size={15} /> : <Lock size={15} />}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* --------------------------------------------------------- stage 1 panel */
function Bridge() {
  const navigate = useNavigate();
  const { team, token, status } = useSession();
  const [content, setContent] = useState<StageContent[1] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const visible = !!team && !!token && status?.state !== 'scheduled';
  const waiting = !visible;

  useEffect(() => {
    if (!visible || !token) return;
    let alive = true;
    api.stage(token, 1).then((r) => {
      if (!alive) return;
      if (r.ok) setContent(r.content);
      else setErr(r.message);
    });
    return () => { alive = false; };
  }, [visible, token]);

  const solved = !!team?.solved['1'];

  return (
    <section id="bridge" data-stage="1" className="relative z-10 scroll-mt-20 border-t border-line-soft px-5 py-24 md:px-8 md:py-28" aria-labelledby="bridge-title">
      <div className="accent-pool pointer-events-none absolute left-[8%] top-10 h-72 w-72 opacity-60" aria-hidden />
      <div className="relative mx-auto max-w-6xl">
        <div className="flex items-center gap-3">
          <span className="stage-chip"><span className="stage-chip-dot" />Stage 01</span>
          <span className="accent-rule hidden w-14 sm:block" />
          <span className="eyebrow text-[0.62rem]">{solved ? 'cleared' : 'active'}</span>
        </div>
        <h2 id="bridge-title" className="mt-4 display">THE BRIDGE AT MIDNIGHT</h2>
        <p className="mt-4 max-w-2xl text-ash">{STAGE_BRIEFS[1]}</p>

        <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,0.85fr)]">
          <div className="space-y-8">
            <BridgeScene />
            <div className="panel p-6 md:p-9">
              {content ? <PuzzleBlocks blocks={content.blocks} /> : err ? <CuratorReply lines={[err]} tone="wrong" /> : <Spinner label={waiting ? 'Opening your session' : 'Opening the riddle'} />}
            </div>
            {solved ? (
              <SuccessPanel
                lines={['The bridge is behind you. What you recovered is on your evidence board.', 'Next: the recording. Everything on that screen was done on purpose.']}
                action={<Link to="/hunt/recording" className="btn btn-primary">Open the recording <ArrowRight size={16} /></Link>}
              />
            ) : (
              <div className="panel p-6 md:p-8">
                <AnswerForm
                  stage={1}
                  large
                  disabled={waiting}
                  fields={[{ name: 'answer', label: 'Your key', placeholder: 'e.g. WORD00', hint: 'A word and a number, run together. Capitals and spaces do not matter.' }]}
                  submitLabel="Unlock"
                  onCorrect={(r) => navigate('/hunt/note/1', { state: { lines: r.message } })}
                />
              </div>
            )}
          </div>
          <div className="space-y-6">
            <Objective team={team} stage={1} />
            <EvidenceBoard team={team} />
            {!solved && <HintBox stage={1} />}
          </div>
        </div>
      </div>

    </section>
  );
}

/* ---------------------------------------------------------------- session */
function SessionPanel() {
  const { team, status, restart, live, signOut } = useSession();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const solvedCount = team ? [1, 3, 4, 5].filter((s) => team.solved[String(s) as '1' | '3' | '4' | '5']).length : 0;
  const competition = team?.competition ?? null;

  const doRestart = async () => {
    setBusy(true);
    await restart();
    setBusy(false);
    setConfirming(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <section id="session" className="relative z-10 scroll-mt-20 border-t border-line-soft px-5 py-24 md:px-8 md:py-28" aria-labelledby="session-title">
      <div className="mx-auto grid max-w-6xl items-start gap-12 md:grid-cols-2">
        <div>
          <span className="eyebrow">Your file</span>
          <h2 id="session-title" className="mt-4 display">Your session</h2>
          {live ? (
            <>
              <p className="mt-5 max-w-md text-ash">
                Your attempt lives on our servers, not in this browser. Refresh the page, close the laptop, sign in on your
                phone — the same hour is still running and every stage you have solved is still solved.
              </p>
              <p className="mt-4 max-w-md text-ash">
                There is no restart. One attempt per team is what makes the leaderboard mean anything.
              </p>
            </>
          ) : (
            <>
              <p className="mt-5 max-w-md text-ash">
                There is nothing to sign in to. This build keeps your progress in this browser, so you can close the tab,
                refresh, or come back later and pick the trail up where you left it.
              </p>
              <p className="mt-4 max-w-md text-ash">
                Restarting wipes every solved stage, the Curator's hidden card and your final attempts, and puts you back
                at the bridge.
              </p>
            </>
          )}
          <Link to="/organiser" className="mt-6 inline-flex items-center gap-2 text-paper underline decoration-signal underline-offset-4">
            <SlidersHorizontal size={16} /> Organiser control room
          </Link>
        </div>
        <div className="space-y-6">
          {team?.finish && <ResultSummary />}
          {competition && !team?.finish && <CompetitionClockLarge />}
          <div className="panel p-6 md:p-8">
            <span className="eyebrow">Playing as</span>
            <div className="mt-2 text-2xl font-bold">{team?.teamName ?? (live ? 'Not signed in' : 'Opening your session')}</div>
            <div className="mt-1 font-mono text-sm text-ash">
              {solvedCount} of 4 keys recovered
              {live ? ` · ${team?.hints?.used ?? 0} of ${team?.hints?.allowance ?? 3} hints used` : ' · no account needed'}
            </div>
            <div className="mt-6"><StageTracker team={team} /></div>
            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                className="btn btn-primary"
                disabled={status?.state === 'scheduled' || (!live && !team)}
                onClick={() => {
                  if (live && !competition) { navigate('/join'); return; }
                  if (!team) return;
                  const c = currentStage(team);
                  if (c === 1) document.getElementById('bridge')?.scrollIntoView({ behavior: 'smooth' });
                  else navigate(STAGE_ROUTES[Math.min(c, 5)]);
                }}
              >
                {status?.state === 'scheduled' ? 'Waiting for launch'
                  : live && !competition ? 'Enter the competition'
                    : team?.finish ? 'See your result' : solvedCount ? 'Continue' : 'Start the hunt'}
              </button>
              {live ? (
                team && (
                  <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>Sign out</button>
                )
              ) : confirming ? (
                <>
                  <button type="button" className="btn btn-primary" onClick={doRestart} disabled={busy}>
                    {busy ? <Spinner label="Resetting" /> : 'Yes, wipe my progress'}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)} disabled={busy}>Keep playing</button>
                </>
              ) : (
                <button type="button" className="btn btn-ghost" onClick={() => setConfirming(true)} disabled={!team}>
                  <RotateCcw size={16} /> Restart the hunt
                </button>
              )}
            </div>
            {confirming && !live && <p className="mt-4 text-sm text-ash">This cannot be undone. All five stages lock again.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- rules */
function Rules() {
  const { status, live } = useSession();
  const competitionRules = [
    'One hour for all five stages. The clock starts when you press Begin and runs on our servers.',
    'Play alone or with up to three other people around the same screen.',
    'All five stages must be solved in order. Nothing can be skipped.',
    'Answers are checked on the server. Nothing in the page source is a shortcut.',
    'Capitals, spaces and punctuation never matter in an answer.',
    'Three hints for the whole competition. An organiser writes each one by hand, so you will wait a little.',
    'One attempt per team. Signing in on another device continues the same attempt.',
    'The final stage asks for a word and a moment, and checks them together.',
  ];
  const openRules = [
    'No account, no registration and no Team ID. Open the page and play.',
    'Play alone or with up to three other people around the same screen.',
    'All five stages must be solved in order. Nothing can be skipped.',
    'Every answer is checked against a hash, so reading the page source is no shortcut.',
    'Capitals, spaces and punctuation never matter in an answer.',
    'Hints release on a timer once you reach a stage. They are never required.',
    'Your progress lives in this browser. Clearing site data restarts the hunt.',
    'The final stage asks for a word and a moment, and checks them together.',
  ];
  const rules = live ? competitionRules : openRules;
  return (
    <section id="rules" className="relative z-10 border-t border-line-soft px-5 py-24 md:px-8 md:py-28" aria-labelledby="rules-title">
      <div className="mx-auto grid max-w-6xl gap-12 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div>
          <span className="eyebrow">Conduct</span>
          <h2 id="rules-title" className="mt-4 display">Rules and fair play</h2>
          {status?.launchAt && (
            <p className="mt-5 text-ash">
              {live
                ? `The competition has been open since ${dateTime(status.launchAt)} (your local time).`
                : `The trail has been open on this device since ${dateTime(status.launchAt)} (your local time).`}
            </p>
          )}
        </div>
        <ul className="grid gap-x-10 sm:grid-cols-2">
          {rules.map((r) => (
            <li key={r} className="flex gap-3 border-t border-line-soft py-4 text-[1.02rem]">
              <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-signal" />
              {r}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
