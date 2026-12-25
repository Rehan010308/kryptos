/**
 * THE HINT CHANNEL.
 *
 * Three hints for the whole competition, not three per stage, and not one of
 * them is automatic: a request goes to the organisers' control room and waits
 * there until a person writes an answer to it. Nothing is revealed by asking.
 *
 * The ceiling is enforced in SQL, in a single statement, so two tabs asking at
 * once cannot between them obtain a fourth. What this component does is make
 * the cost obvious before the participant spends one.
 */
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Clock3, Lightbulb, Send, X } from 'lucide-react';
import { useSession } from '../lib/session';
import { cx, dateTime } from '../lib/util';
import { HintPanel } from './HuntUI';
import { Spinner } from './Brand';

/** Picks the right hint interface for the backend this build is talking to. */
export function HintBox({ stage, className }: { stage: number; className?: string }) {
  const { live } = useSession();
  return live ? <HintRequestPanel stage={stage} className={className} /> : <HintPanel stage={stage} className={className} />;
}

export function HintRequestPanel({ stage, className }: { stage: number; className?: string }) {
  const { team, requestHint, timeExpired } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allowance = team?.hints ?? { allowance: 3, used: 0, pending: 0, remaining: 3, history: [] };
  const history = allowance.history ?? [];
  const pending = history.find((h) => h.status === 'pending') ?? null;
  const delivered = history.filter((h) => h.status === 'sent');
  const rejected = history.filter((h) => h.status === 'rejected');
  const forThisStage = delivered.filter((h) => h.stage === stage);
  const exhausted = allowance.remaining <= 0 && !pending;
  const finished = team?.competition?.status === 'completed';

  const ask = async () => {
    setBusy(true);
    setError(null);
    const r = await requestHint(stage);
    setBusy(false);
    setConfirming(false);
    if (!r.ok) setError(r.message ?? 'That request could not be sent. Try again.');
  };

  return (
    <section className={cx('panel-flush p-5', className)} aria-label="Hints">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Lightbulb size={16} className="text-signal" /> Hints
        </div>
        <HintPips used={allowance.used} pending={allowance.pending} allowance={allowance.allowance} />
      </div>

      {/* Every hint already delivered, newest last, so the participant can
          re-read what they paid for. Only their own: a hint is written to one
          request, and RLS means no other participant's row is readable. */}
      {delivered.length > 0 && (
        <ol className="mt-4 space-y-3">
          {delivered.map((h) => (
            <motion.li
              key={h.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className={cx('rounded-xl border p-3.5', h.stage === stage ? 'border-signal/30 bg-signal/[0.04]' : 'border-line-soft bg-void/40')}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="eyebrow text-[0.56rem]">Stage {String(h.stage).padStart(2, '0')}</span>
                <span className="font-mono text-[0.6rem] text-ash-dim">{dateTime(h.respondedAt)}</span>
              </div>
              <p className="prose-curator mt-2 text-[0.9rem] leading-relaxed text-paper/90">{h.content}</p>
            </motion.li>
          ))}
        </ol>
      )}

      {/* Waiting on a person. */}
      <AnimatePresence mode="wait">
        {pending && (
          <motion.div
            key="pending"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-4 rounded-xl border border-gold/35 bg-gold/[0.05] p-3.5"
            role="status"
          >
            <div className="flex items-center gap-2 text-[0.82rem] font-semibold text-amber">
              <motion.span animate={{ opacity: [1, 0.4, 1] }} transition={{ duration: 1.8, repeat: Infinity }} className="flex">
                <Clock3 size={14} />
              </motion.span>
              Pending with the organisers
            </div>
            <p className="mt-1.5 text-[0.82rem] leading-snug text-paper/75">
              Asked at {dateTime(pending.requestedAt)} about stage {String(pending.stage).padStart(2, '0')}. It will appear
              here the moment an organiser answers — keep working in the meantime, the clock is still running.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {rejected.length > 0 && !pending && (
        <p className="mt-4 text-[0.8rem] leading-snug text-ash">
          {rejected.length === 1 ? 'One request was declined' : `${rejected.length} requests were declined`} and cost you nothing.
          Declined requests do not count against your {allowance.allowance}.
        </p>
      )}

      {/* The ask. */}
      {!finished && (
        <div className="mt-4">
          {exhausted ? (
            <p className="rounded-xl border border-line-soft bg-void/40 p-3.5 text-[0.82rem] leading-snug text-ash">
              You have used all {allowance.allowance} hints for this competition. There are no more — not for this stage,
              and not for the ones after it.
            </p>
          ) : pending ? null : timeExpired ? (
            <p className="text-[0.82rem] text-ash">Your hour is over, so there is nothing left to hint at.</p>
          ) : confirming ? (
            <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-signal/35 bg-signal/[0.05] p-4">
              <p className="text-[0.88rem] font-semibold">Spend one of your {allowance.allowance} hints?</p>
              <p className="mt-1.5 text-[0.82rem] leading-snug text-paper/75">
                You have {allowance.remaining} left for the whole competition — all five stages, not three per stage. An
                organiser will read your request and write a hint for stage {String(stage).padStart(2, '0')}. The clock
                keeps running while you wait.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <button type="button" className="btn btn-primary min-h-10 px-4 py-2 text-sm" onClick={ask} disabled={busy}>
                  {busy ? <Spinner label="Sending" /> : <><Send size={14} /> Yes, request a hint</>}
                </button>
                <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={() => setConfirming(false)} disabled={busy}>
                  <X size={14} /> Keep it
                </button>
              </div>
            </motion.div>
          ) : (
            <button
              type="button"
              onClick={() => { setConfirming(true); setError(null); }}
              className="inline-flex items-center gap-2 text-[0.84rem] text-ash underline decoration-signal decoration-dotted underline-offset-4 transition-colors hover:text-paper"
            >
              <Lightbulb size={14} /> Request a hint
              <span className="font-mono text-[0.72rem] text-ash-dim">({allowance.remaining} left)</span>
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="mt-3 rounded-xl border border-refuse/40 bg-refuse/[0.06] p-3 text-[0.82rem] text-paper/85" role="alert">{error}</p>
      )}

      {delivered.length === 0 && !pending && !exhausted && (
        <p className="mt-3 text-[0.78rem] leading-snug text-ash-dim">
          {forThisStage.length === 0 && 'Hints are written by a person, not released on a timer. You never need one to solve a stage.'}
        </p>
      )}
    </section>
  );
}

/** Three marks: spent, waiting, or still in hand. */
function HintPips({ used, pending, allowance }: { used: number; pending: number; allowance: number }) {
  return (
    <span className="flex items-center gap-1.5" title={`${used} used, ${pending} pending, ${Math.max(0, allowance - used - pending)} remaining`}>
      {Array.from({ length: allowance }, (_, i) => {
        const spent = i < used;
        const waiting = !spent && i < used + pending;
        return (
          <span
            key={i}
            aria-hidden
            className={cx(
              'flex h-4 w-4 items-center justify-center rounded-full border transition-colors',
              spent ? 'border-signal bg-signal/80 text-void' : waiting ? 'border-gold text-gold' : 'border-line text-transparent',
            )}
          >
            {spent ? <Check size={9} strokeWidth={4} /> : waiting ? <Clock3 size={9} /> : null}
          </span>
        );
      })}
      <span className="sr-only">{used} of {allowance} hints used{pending ? `, ${pending} pending` : ''}</span>
    </span>
  );
}
