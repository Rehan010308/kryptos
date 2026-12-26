import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from 'framer-motion';
import { Check, KeyRound, Lightbulb, Lock, LockOpen, X as XIcon } from 'lucide-react';
import { STAGE_ROUTES, STAGE_TITLES } from '../config';
import { api } from '../lib/api';
import { currentStage, stageDone, useSession } from '../lib/session';
import { sound } from '../lib/sound';
import type { PuzzleBlock, SubmitResult, TeamState } from '../lib/types';
import { cx, timecode } from '../lib/util';
import { Sigil, Spinner } from './Brand';
import { logValidation, TESTING } from '../lib/testing';
import { SubmissionsClosed, TimeExpiredScreen } from './Competition';

/* ------------------------------------------------------------ countdown */
export function Countdown({ target, onDone, compact = false }: { target: string; onDone?: () => void; compact?: boolean }) {
  const { serverNow } = useSession();
  const [left, setLeft] = useState(() => Date.parse(target) - serverNow());
  const fired = useRef(false);
  useEffect(() => {
    fired.current = false;
    const tick = () => {
      const l = Date.parse(target) - serverNow();
      setLeft(l);
      if (l <= 0 && !fired.current) {
        fired.current = true;
        onDone?.();
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [target, serverNow, onDone]);
  const s = Math.max(0, Math.floor(left / 1000));
  const parts = [
    { v: Math.floor(s / 86400), l: 'days' },
    { v: Math.floor((s % 86400) / 3600), l: 'hours' },
    { v: Math.floor((s % 3600) / 60), l: 'min' },
    { v: s % 60, l: 'sec' },
  ];
  return (
    <div className={cx('flex items-end', compact ? 'gap-3' : 'gap-4 md:gap-7')} role="timer" aria-label={`${parts[0].v} days, ${parts[1].v} hours, ${parts[2].v} minutes until launch`}>
      {parts.map((p, i) => (
        <div key={p.l} className="flex items-end gap-4 md:gap-7">
          <div className="text-center">
            <div className={cx('font-mono font-medium tabular-nums leading-none', compact ? 'text-2xl' : 'text-4xl md:text-6xl')}>{String(p.v).padStart(2, '0')}</div>
            <div className="mt-2 text-[0.7rem] text-ash">{p.l}</div>
          </div>
          {i < 3 && <span className={cx('pb-6 font-mono text-signal', compact ? 'hidden' : 'text-2xl md:text-4xl')}>:</span>}
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------- stage tracker */
const TRACK = [1, 2, 3, 4, 5];
export function StageTracker({ team, active }: { team: TeamState | null; active?: number }) {
  const cur = currentStage(team);
  return (
    <ol className="flex items-center gap-1.5" aria-label="Progress through the five stages">
      {TRACK.map((s) => {
        const done = stageDone(team, s);
        const open = !!team?.unlocked.includes(s);
        const here = active === s || (active == null && (s === cur || (s === 2 && cur === 3)));
        return (
          <li key={s} className="flex items-center gap-1.5">
            <span
              className={cx(
                'flex h-7 min-w-7 items-center justify-center rounded-full border px-2 font-mono text-[0.7rem] tabular-nums transition-colors',
                done ? 'border-gold bg-gold text-void shadow-[0_0_20px_-6px_var(--color-gold-glow)]' : here ? 'border-signal text-signal-soft' : open ? 'border-ash/60 text-ash' : 'border-line text-ash-dim',
              )}
              aria-label={`Stage ${s}: ${STAGE_TITLES[s]}, ${done ? 'solved' : open ? 'open' : 'locked'}`}
              title={STAGE_TITLES[s]}
            >
              {done ? <Check size={13} strokeWidth={3} /> : String(s).padStart(2, '0')}
            </span>
            {s < 5 && <span className={cx('h-px w-4 md:w-8', done ? 'bg-gold/70' : 'bg-line')} />}
          </li>
        );
      })}
    </ol>
  );
}

/* -------------------------------------------------------- curator reply */
export function CuratorReply({ lines, tone, id, instant = false }: { lines: string[]; tone: 'neutral' | 'wrong' | 'right'; id?: string; instant?: boolean }) {
  const reduce = useReducedMotion();
  const full = lines.join('\n');
  const skip = reduce || instant;
  const [shown, setShown] = useState(skip ? full.length : 0);
  useEffect(() => {
    if (skip) { setShown(full.length); return; }
    setShown(0);
    let i = 0;
    const id = setInterval(() => {
      i += Math.max(1, Math.round(full.length / 110));
      setShown(i);
      if (i >= full.length) clearInterval(id);
    }, 16);
    return () => clearInterval(id);
  }, [full, skip]);
  const text = full.slice(0, shown);
  return (
    <div
      id={id}
      role={tone === 'wrong' ? 'alert' : 'status'}
      aria-live="polite"
      className={cx(
        'prose-curator relative overflow-hidden rounded-xl border px-4 py-3.5 pl-11',
        tone === 'wrong' ? 'border-refuse/40 bg-refuse/[0.06]' : tone === 'right' ? 'border-signal/25 bg-paper/[0.035]' : 'border-line bg-coal/70',
      )}
    >
      <Sigil className={cx("absolute left-3.5 top-4 h-4 w-4", tone === "wrong" && "text-refuse")} glow={false} />
      <span className="sr-only">{full}</span>
      <div aria-hidden className="whitespace-pre-wrap">
        {text}
        {shown < full.length && <span className={cx('ml-0.5 inline-block h-4 w-2 translate-y-0.5', tone === 'wrong' ? 'bg-refuse' : 'bg-signal')} />}
      </div>
      <div aria-hidden className="mt-2.5 eyebrow text-[0.64rem] text-ash">— The Curator</div>
    </div>
  );
}

/* ---------------------------------------------------------- answer form */
interface FieldDef { name: string; label: string; placeholder?: string; inputMode?: 'text' | 'numeric'; autoComplete?: string; hint?: string }

export function AnswerForm({
  stage, fields = [{ name: 'answer', label: 'Your answer', placeholder: 'Type your answer' }], submitLabel = 'Submit answer',
  onCorrect, disabled, footer, large = false,
}: {
  stage: number;
  fields?: FieldDef[];
  submitLabel?: string;
  onCorrect: (r: SubmitResult) => void;
  disabled?: boolean;
  footer?: ReactNode;
  large?: boolean;
}) {
  const { token, setTeam, expire, status, timeExpired, team } = useSession();
  const expired = timeExpired && team?.competition?.status !== 'completed';
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<{ lines: string[]; tone: 'wrong' | 'right' | 'neutral' } | null>(null);
  const controls = useAnimationControls();
  const shake = () => { void controls.start({ x: [0, -9, 8, -6, 3, 0], transition: { duration: 0.42 } }); };
  const uid = useId();
  const replyId = `${uid}-reply`;
  const live = status?.state === 'live';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || busy) return;
    const answer = values[fields[0].name] ?? '';
    const time = fields[1] ? values[fields[1].name] : undefined;
    if (!answer.trim()) {
      setReply({ lines: ['Say something. I am listening.'], tone: 'wrong' });
      logValidation({ stage, answer, time, verdict: 'rejected', message: 'Empty answer, not sent.' });
      return;
    }
    setBusy(true);
    const r = await api.submit(token, stage, answer, time);
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'AUTH') expire();
      if (r.state) setTeam(r.state);
      setReply({ lines: [r.message], tone: 'wrong' });
      shake();
      sound.play('wrong');
      logValidation({ stage, answer, time, verdict: 'rejected', message: `${r.error}: ${r.message}` });
      return;
    }
    if (r.state) setTeam(r.state);
    logValidation({ stage, answer, time, verdict: r.correct ? 'correct' : 'wrong', message: r.message.join(' ') });
    if (r.correct) {
      sound.play('unlock');
      setReply(null);
      onCorrect(r);
    } else {
      setReply({ lines: r.message, tone: 'wrong' });
      shake();
      sound.play('wrong');
    }
  };

  const blocked = disabled || !live || expired;
  if (expired) return <SubmissionsClosed />;
  return (
    <motion.form onSubmit={submit} className="space-y-4" animate={controls} noValidate>
      <div className={cx('grid gap-4', fields.length > 1 && 'sm:grid-cols-2')}>
        {fields.map((f) => (
          <label key={f.name} className="block">
            <span className="mb-2 block eyebrow text-[0.64rem]">{f.label}</span>
            <input
              className={cx('field', large && 'field-lg')}
              name={f.name}
              value={values[f.name] ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
              placeholder={f.placeholder}
              inputMode={f.inputMode}
              autoComplete={f.autoComplete ?? 'off'}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={200}
              disabled={blocked || busy}
              aria-describedby={reply ? replyId : undefined}
            />
            {f.hint && <span className="mt-1.5 block text-xs text-ash">{f.hint}</span>}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="btn btn-primary" disabled={blocked || busy}>
          {busy ? <Spinner label="Checking" /> : <><KeyRound size={17} /> {submitLabel}</>}
        </button>
        {!live && status && <span className="text-sm text-ash">{status.state === 'scheduled' ? 'Submissions open at launch.' : status.state === 'paused' ? 'Paused by the organisers.' : 'The hunt has ended.'}</span>}
        {footer}
      </div>
      <AnimatePresence mode="wait">
        {reply && (
          <motion.div key={reply.lines.join()} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <CuratorReply id={replyId} lines={reply.lines} tone={reply.tone} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.form>
  );
}

/* --------------------------------------------------------- success panel */
export function SuccessPanel({ lines, action, title = 'Door unlocked' }: { lines: string[]; action?: ReactNode; title?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      className="panel panel-live relative overflow-hidden p-6 md:p-8"
    >
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full border border-signal/40"
        initial={{ scale: 0.4, opacity: 1 }}
        animate={{ scale: 1.6, opacity: 0 }}
        transition={{ duration: 1.6, ease: 'easeOut' }}
      />
      <div className="flex items-center gap-3 text-signal">
        <LockOpen size={20} />
        <span className="font-semibold text-paper">{title}</span>
      </div>
      <div className="mt-4">
        <CuratorReply lines={lines} tone="right" />
      </div>
      {action && <div className="mt-6">{action}</div>}
    </motion.div>
  );
}

/* ------------------------------------------------------------ hint panel */
export function HintPanel({ stage, className }: { stage: number; className?: string }) {
  const { token, serverNow, team } = useSession();
  const [hints, setHints] = useState<{ level: number; text: string }[]>([]);
  const [nextAt, setNextAt] = useState<string | null>(null);
  const [, force] = useState(0);
  // `team` is in the dependencies so a session refresh (a solve, or an organiser
  // flipping the hint shortcut) re-reads the hints instead of waiting a minute.
  const load = useCallback(async () => {
    if (!token) return;
    const r = await api.hints(token, stage);
    if (r.ok) {
      setHints(r.hints);
      setNextAt(r.nextAt);
    }
  }, [token, stage, team]);
  useEffect(() => {
    void load();
    const id = setInterval(() => document.visibilityState === 'visible' && void load(), 60000);
    return () => clearInterval(id);
  }, [load]);
  useEffect(() => {
    if (!nextAt) return;
    const id = setInterval(() => {
      force((n) => n + 1);
      if (Date.parse(nextAt) <= serverNow()) void load();
    }, 1000);
    return () => clearInterval(id);
  }, [nextAt, serverNow, load]);
  const wait = nextAt ? Math.max(0, (Date.parse(nextAt) - serverNow()) / 1000) : null;

  return (
    <section className={cx('panel-flush p-5', className)} aria-label="Hints">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Lightbulb size={16} className="text-signal" /> Hints
      </div>
      {hints.length === 0 && <p className="mt-2 text-sm text-ash">No hints released for this stage yet. Hints reach every player at the same moment, and you never need one to solve a stage.</p>}
      <ol className="mt-3 space-y-3">
        {hints.map((h) => (
          <motion.li key={h.level} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
            <span className="mt-0.5 font-mono text-xs text-signal">H{h.level}</span>
            <span className="prose-curator text-[0.9rem]">{h.text}</span>
          </motion.li>
        ))}
      </ol>
      {wait != null && wait > 0 && (
        <p className="mt-4 font-mono text-xs text-ash">Next hint in <span className="tabular-nums text-paper">{wait >= 3600 ? Math.round(wait / 3600) + 'h' : timecode(wait)}</span></p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------ stage gate */
/**
 * The door in front of every stage page. In order: is the file open, is the
 * participant in the competition at all, has their hour run out, and have they
 * earned this particular stage.
 */
export function StageGate({ stage, children }: { stage: number; children: ReactNode }) {
  const { team, ready, token, live, authed, needsStart, needsRegistration, timeExpired } = useSession();
  if (!ready || (TESTING && (!token || !team))) {
    return <div className="flex min-h-[60vh] items-center justify-center"><Spinner label="Opening the file" /></div>;
  }
  if (live && (!authed || needsRegistration || needsStart || !team)) {
    return (
      <LockedScreen
        title={authed ? 'Your competition has not started' : 'Sign in to compete'}
        body={authed
          ? 'The hour begins when you press Begin, and not before. Open the entry page to start it.'
          : 'This stage belongs to a competition attempt. Sign in, name your team, and the clock starts when you say so.'}
        action={<Link to="/join" className="btn btn-primary">Go to the entry page</Link>}
      />
    );
  }
  // A participant whose hour is over keeps everything they found, but the
  // stage pages close behind them.
  if (live && timeExpired && team?.competition?.status !== 'completed') {
    return <TimeExpiredScreen />;
  }
  if (!token || !team) {
    return (
      <LockedScreen title="Session not open" body="Your session could not be opened on this device. Go back to the hunt and start again." action={<Link to="/hunt" className="btn btn-primary">Back to the hunt</Link>} />
    );
  }
  if (!team.unlocked.includes(stage)) {
    const cur = currentStage(team);
    return (
      <LockedScreen
        title="This door is still locked"
        body="Every stage opens only after the one before it. The Curator does not take things out of order."
        action={<Link to={STAGE_ROUTES[Math.min(cur, 5)]} className="btn btn-primary">Back to stage {String(Math.min(cur, 5)).padStart(2, '0')}</Link>}
      />
    );
  }
  return <>{children}</>;
}

export function LockedScreen({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[72vh] max-w-xl flex-col items-center justify-center px-6 pt-24 text-center">
      <div className="relative mb-8 flex h-20 w-20 items-center justify-center rounded-full border border-line">
        <Lock size={26} className="text-ash" />
        <Sigil className="absolute -right-3 -top-3 h-8 w-8" glow={false} />
      </div>
      <h1 className="display-sm">{title}</h1>
      <p className="mt-3 text-ash">{body}</p>
      {action && <div className="mt-8">{action}</div>}
    </div>
  );
}

/* ---------------------------------------------------------- puzzle text */
export function PuzzleBlocks({ blocks }: { blocks: PuzzleBlock[] }) {
  const rules = blocks.filter((b) => b.t === 'rule');
  const speeds = blocks.filter((b) => b.t === 'speed') as Extract<PuzzleBlock, { t: 'speed' }>[];
  let rulesDone = false;
  let speedsDone = false;
  return (
    <div className="prose-curator space-y-5 text-[0.98rem] md:text-[1.02rem]">
      {blocks.map((b, i) => {
        if (b.t === 'p') return <p key={i}>{b.text}</p>;
        if (b.t === 'rule') {
          if (rulesDone) return null;
          rulesDone = true;
          return (
            <ul key={i} className="space-y-2 border-l border-line pl-5">
              {rules.map((r, j) => <li key={j} className="relative before:absolute before:-left-[1.36rem] before:top-[0.7em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-signal">{r.text}</li>)}
            </ul>
          );
        }
        if (b.t === 'speed') {
          if (speedsDone) return null;
          speedsDone = true;
          return (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {speeds.map((s) => (
                <div key={s.name} className="panel-flush px-3 py-3">
                  <div className="font-sans text-[1.05rem] font-semibold">{s.name}</div>
                  <div className="text-ash">{s.text.match(/^\d+$/) ? `${s.text} min` : s.text}</div>
                </div>
              ))}
            </div>
          );
        }
        if (b.t === 'key') return <p key={i} className="border-l-2 border-signal pl-4 italic text-paper">{b.text}</p>;
        if (b.t === 'sig') return <p key={i} className="text-right text-ash">{b.text}</p>;
        return null;
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- modal */
export function Modal({ open, onClose, label, children, wide }: { open: boolean; onClose: () => void; label: string; children: ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  /**
   * `onClose` is passed as an inline arrow function by every caller, so its
   * identity changes on every render of the page holding the modal. Keeping it
   * in a ref means the Escape handler always calls the current one WITHOUT the
   * effect below listing it as a dependency.
   *
   * That distinction is the whole bug this once caused: with `onClose` in the
   * dependencies, anything that re-rendered the page re-ran the effect, and the
   * effect moves focus — its cleanup returns focus to whatever opened the modal
   * and its body then focuses the first control inside it. The competition
   * clock re-renders the tree once a second, so Stage 4's answer field, the one
   * form in the game that lives inside a modal, had focus pulled off it once a
   * second and could not be typed into at all.
   */
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab' && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    /*
     * Move focus into the dialog once it is up — but only if the person has not
     * already put it somewhere themselves. This fires on a timer, so without
     * the containment check it races a fast click into a field and steals the
     * first keystroke, which is how a nine-letter answer could arrive as one.
     *
     * A form inside a dialog wants its field focused, not the close button, so
     * an enabled input wins when there is one.
     */
    const focusFirst = setTimeout(() => {
      const p = panel.current;
      if (!p || p.contains(document.activeElement)) return;
      const target = p.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled])')
        ?? p.querySelector<HTMLElement>('button:not([disabled]), a[href]');
      target?.focus();
    }, 50);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      clearTimeout(focusFirst);
      // Only hand focus back if it is still inside the modal. If the person has
      // since clicked something else, moving it is the rude thing to do.
      if (panel.current?.contains(document.activeElement)) {
        (opener.current as HTMLElement | null)?.focus?.();
      }
    };
    // Deliberately only `open`: see the note on closeRef above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[55] flex items-end justify-center p-0 sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/85 backdrop-blur-sm" onClick={onClose} aria-hidden />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className={cx('panel relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl p-6 sm:rounded-3xl md:p-8', wide ? 'sm:max-w-2xl' : 'sm:max-w-lg')}
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 30, opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          >
            <button type="button" onClick={onClose} className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-line text-ash transition-colors hover:border-paper hover:text-paper" aria-label="Close">
              <XIcon size={17} />
            </button>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
