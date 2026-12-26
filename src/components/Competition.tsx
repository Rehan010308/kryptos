/**
 * THE ONE-HOUR CLOCK, and the three screens around it.
 *
 * None of these components is the authority on the time. The authority is
 * `deadline_at`, written once by the database when the participant pressed
 * Begin, and the offset between that clock and this browser's is measured on
 * every request. The interval in the session provider only moves the digits;
 * changing the computer's clock changes nothing but how fast they appear to
 * move, and every submission is judged on the server regardless.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, ArrowRight, Clock, Hourglass, Trophy } from 'lucide-react';
import { useSession } from '../lib/session';
import { cx, ordinal } from '../lib/util';
import { Sigil, Spinner, Wordmark } from './Brand';

/** 01:00:00 from milliseconds. Always three pairs, so the width never jumps. */
export function hms(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

/** "48 minutes", "1 hour 4 minutes", "2:07" — for prose rather than a dial. */
export function humanDuration(seconds: number | null | undefined): string {
  if (seconds == null || !isFinite(seconds)) return '—';
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}

type Urgency = 'calm' | 'warm' | 'hot' | 'critical' | 'over';

function urgencyOf(remainingMs: number | null, expired: boolean): Urgency {
  if (expired) return 'over';
  if (remainingMs == null) return 'calm';
  const mins = remainingMs / 60000;
  if (mins <= 1) return 'critical';
  if (mins <= 5) return 'hot';
  if (mins <= 15) return 'warm';
  return 'calm';
}

const URGENCY_CLASS: Record<Urgency, string> = {
  calm: 'border-white/12 text-paper',
  warm: 'border-gold/45 text-amber',
  hot: 'border-signal/55 text-signal-soft',
  critical: 'border-signal bg-signal/[0.08] text-signal-soft',
  over: 'border-refuse/50 bg-refuse/[0.07] text-refuse',
};

/**
 * The persistent countdown. Rendered in the header, so it is in the same place
 * on every page of the competition, and it keeps its value across a refresh
 * because it is read from the server rather than from anything local.
 */
export function CompetitionClock({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { team, remainingMs, timeExpired, live } = useSession();
  const reduce = useReducedMotion();
  const competition = team?.competition ?? null;
  const finished = competition?.status === 'completed';

  // Announce once a minute rather than once a second: a polite live region
  // that updated every tick would make a screen reader unusable.
  const [spoken, setSpoken] = useState('');
  const lastMinute = useRef(-1);
  useEffect(() => {
    if (remainingMs == null) return;
    const mins = Math.ceil(remainingMs / 60000);
    if (mins !== lastMinute.current) {
      lastMinute.current = mins;
      setSpoken(mins <= 0 ? 'Time has expired.' : `${mins} minute${mins === 1 ? '' : 's'} remaining.`);
    }
  }, [remainingMs]);

  if (!live || !competition) return null;

  const urgency: Urgency = finished ? 'calm' : urgencyOf(remainingMs, timeExpired);
  const label = finished
    ? 'FINISHED'
    : timeExpired
      ? 'TIME EXPIRED'
      : hms(remainingMs ?? 0);

  return (
    <div
      className={cx(
        'inline-flex items-center gap-2 rounded-full border bg-void/70 backdrop-blur transition-colors duration-700',
        compact ? 'px-2.5 py-1' : 'px-3.5 py-1.5',
        URGENCY_CLASS[urgency],
        className,
      )}
      role="timer"
      aria-label="Time remaining in the competition"
    >
      <motion.span
        aria-hidden
        animate={urgency === 'critical' && !reduce ? { opacity: [1, 0.25, 1] } : { opacity: 1 }}
        transition={urgency === 'critical' ? { duration: 1, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.4 }}
        className="flex items-center"
      >
        {timeExpired ? <AlertTriangle size={compact ? 12 : 13} /> : <Clock size={compact ? 12 : 13} />}
      </motion.span>
      <span className={cx('font-mono tabular-nums tracking-[0.06em]', compact ? 'text-[0.76rem]' : 'text-[0.9rem]')}>
        {label}
      </span>
      <span className="sr-only" aria-live="polite">{spoken}</span>
    </div>
  );
}

/** The same clock, large, for the hero and the stage pages. */
export function CompetitionClockLarge() {
  const { team, remainingMs, timeExpired, live } = useSession();
  const competition = team?.competition ?? null;
  if (!live || !competition) return null;
  const finished = competition.status === 'completed';
  const urgency = finished ? 'calm' : urgencyOf(remainingMs, timeExpired);
  const pct = competition.durationSeconds > 0 && remainingMs != null
    ? Math.min(100, Math.max(0, (remainingMs / ((competition.durationSeconds + competition.extraSeconds) * 1000)) * 100))
    : 0;

  return (
    <div className="panel-flush p-5">
      <div className="flex items-baseline justify-between gap-4">
        <span className="eyebrow text-[0.6rem]">{finished ? 'Final time' : 'Time remaining'}</span>
        {competition.extraSeconds > 0 && (
          <span className="font-mono text-[0.62rem] uppercase tracking-[0.18em] text-gold">+{Math.round(competition.extraSeconds / 60)} min granted</span>
        )}
      </div>
      <div
        className={cx(
          'mt-2 font-mono text-[2.3rem] leading-none tabular-nums tracking-[0.02em] transition-colors duration-700',
          urgency === 'over' ? 'text-refuse' : urgency === 'critical' || urgency === 'hot' ? 'text-signal-soft' : urgency === 'warm' ? 'text-amber' : 'text-paper',
        )}
      >
        {finished
          ? humanDuration(team?.finish?.totalSeconds)
          : timeExpired ? '00:00:00' : hms(remainingMs ?? 0)}
      </div>
      {!finished && (
        <div className="mt-4 h-1 overflow-hidden rounded-full bg-line" aria-hidden>
          <div
            className={cx('h-full transition-[width] duration-1000 ease-linear', urgency === 'over' ? 'bg-refuse' : urgency === 'critical' || urgency === 'hot' ? 'bg-signal' : urgency === 'warm' ? 'bg-gold' : 'bg-paper/70')}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
      <p className="mt-3 text-[0.78rem] leading-snug text-ash">
        {finished
          ? 'Your attempt is closed and your time is recorded.'
          : timeExpired
            ? 'The hour is over. Your progress has been saved exactly as it stood.'
            : 'One hour for all five stages. The clock runs on our servers, so closing the tab does not pause it.'}
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- screens */

function Shell({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[72vh] max-w-2xl flex-col items-center justify-center px-6 pt-24 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="relative mb-8 flex h-20 w-20 items-center justify-center rounded-full border border-line"
      >
        {icon}
        <Sigil className="absolute -right-3 -top-3 h-8 w-8" glow={false} />
      </motion.div>
      <h1 className="display-sm">{title}</h1>
      {children}
    </div>
  );
}

/** Shown in place of a stage once the hour has run out. */
export function TimeExpiredScreen() {
  const { team } = useSession();
  const solved = team ? [1, 3, 4, 5].filter((s) => team.solved[String(s) as '1' | '3' | '4' | '5']).length : 0;
  return (
    <Shell icon={<Hourglass size={26} className="text-refuse" />} title="TIME EXPIRED">
      <p className="mt-4 max-w-lg text-[1.02rem] leading-relaxed text-paper/85">
        Your hour is over. Everything you recovered has been saved, with the exact moment you recovered it, and the
        organisers can still see the whole attempt.
      </p>
      <dl className="panel-flush mt-8 grid w-full grid-cols-2 gap-px overflow-hidden bg-line-soft text-left sm:grid-cols-3">
        {[
          ['Status', 'Time expired'],
          ['Keys recovered', `${solved} of 4`],
          ['Hints used', `${team?.hints?.used ?? 0} of ${team?.hints?.allowance ?? 3}`],
        ].map(([k, v]) => (
          <div key={k} className="bg-void/70 px-4 py-3">
            <dt className="eyebrow text-[0.58rem]">{k}</dt>
            <dd className="mt-1 font-mono text-sm text-paper">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-sm text-ash">
        If something went wrong that was not your doing, speak to an organiser. They can grant extra time, and every grant
        is written into the event log.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/hunt/leaderboard" className="btn btn-primary">See the standings <ArrowRight size={16} /></Link>
        <Link to="/hunt" className="btn btn-ghost">Back to the case file</Link>
      </div>
    </Shell>
  );
}

/** The result card, shown once stage five is accepted. */
export function ResultSummary() {
  const { team } = useSession();
  const finish = team?.finish;
  const competition = team?.competition;
  if (!finish || !competition) return null;
  const remaining = Math.max(0, Math.round((Date.parse(competition.baseDeadlineAt) - Date.parse(finish.at)) / 1000));

  return (
    <motion.section
      className="panel panel-gold relative overflow-hidden p-6 md:p-8"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Your result"
    >
      <div className="flex items-center gap-3 text-gold">
        <Trophy size={20} />
        <span className="font-semibold text-paper">{finish.withinLimit === false ? 'Completed after the limit' : 'Completed'}</span>
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line-soft bg-line-soft sm:grid-cols-3">
        {[
          ['Total time', humanDuration(finish.totalSeconds)],
          ['Time to spare', finish.withinLimit === false ? 'None' : humanDuration(remaining)],
          ['Rank', finish.rank ? ordinal(finish.rank) : 'Being calculated'],
          ['Hints used', `${finish.hintsUsed ?? 0} of ${team?.hints?.allowance ?? 3}`],
          ['Finished at', new Date(finish.at).toLocaleTimeString()],
          ['Inside the hour', finish.withinLimit === false ? 'No' : 'Yes'],
        ].map(([k, v]) => (
          <div key={k} className="bg-void/70 px-4 py-3">
            <dt className="eyebrow text-[0.58rem]">{k}</dt>
            <dd className="mt-1 font-mono text-sm text-paper">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-6">
        <Link to="/hunt/leaderboard" className="btn btn-primary">See the standings <ArrowRight size={16} /></Link>
      </div>
    </motion.section>
  );
}

/**
 * The gate in front of the competition: sign in, claim a name, press Begin.
 * Pressing Begin is the only thing that starts the hour, and it only ever
 * happens once — the server refuses to open a second attempt.
 */
export function StartGate({ children }: { children: ReactNode }) {
  const { live, ready, authed, needsRegistration, needsStart, team } = useSession();
  if (!live) return <>{children}</>;
  if (!ready) return <div className="flex min-h-[60vh] items-center justify-center"><Spinner label="Opening your file" /></div>;
  if (!authed || needsRegistration || needsStart || !team) return <JoinPrompt />;
  return <>{children}</>;
}

function JoinPrompt() {
  const { authed, needsRegistration } = useSession();
  return (
    <Shell icon={<Wordmark className="text-[0.95rem]" />} title={authed ? (needsRegistration ? 'TELL US YOUR NAME' : 'READY WHEN YOU ARE') : 'SIGN IN TO COMPETE'}>
      <p className="mt-4 max-w-lg text-[1.02rem] leading-relaxed text-paper/85">
        {authed
          ? 'One more step and the hour begins.'
          : 'The competition keeps your progress on our servers, so you can change device mid-hunt and pick the trail up exactly where you left it.'}
      </p>
      <Link to="/join" className="btn btn-primary mt-8">
        {authed ? 'Continue' : 'Sign in or register'} <ArrowRight size={16} />
      </Link>
    </Shell>
  );
}

/** Stands in for an answer form once the hour is up, and says why. */
export function SubmissionsClosed() {
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="rounded-xl border border-refuse/40 bg-refuse/[0.06] p-5"
        role="status"
      >
        <div className="flex items-center gap-2.5 text-refuse">
          <Hourglass size={16} />
          <span className="font-semibold text-paper">Submissions are closed</span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-paper/80">
          Your hour has run out, so this answer cannot be accepted. Your progress up to this point is saved and the
          organisers can see all of it.
        </p>
      </motion.div>
    </AnimatePresence>
  );
}
