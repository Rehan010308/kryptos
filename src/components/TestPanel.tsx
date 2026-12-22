/**
 * ORGANISER TESTING PANEL.
 *
 * Only rendered when the site was built without an Apps Script URL (TESTING).
 * It is deliberately out of the participant's way: a small mark in the corner,
 * Ctrl+Shift+T, or ?test=1. Nothing in here changes how an answer is validated,
 * it only moves the player between stages and shows what the validator said.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronRight, FlaskConical, RotateCcw, X } from 'lucide-react';
import { STAGE_ROUTES, STAGE_TITLES } from '../config';
import { api } from '../lib/api';
import { currentStage, useSession } from '../lib/session';
import type { HuntMode, TestOptions } from '../lib/types';
import { clockTime, cx } from '../lib/util';
import { clearValidations, panelOpen, subscribeValidations, TESTING, type ValidationEntry } from '../lib/testing';

const MODES: HuntMode[] = ['LIVE', 'AUTO', 'PAUSED', 'ENDED'];

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-line py-2 text-sm first:border-t-0">
      <span className="text-ash">{label}</span>
      <span className="text-right font-mono text-[0.78rem] text-paper">{children}</span>
    </div>
  );
}

export function TestControls({ onNavigate }: { onNavigate?: () => void }) {
  const { team, status, refresh, restart } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [options, setOptions] = useState<TestOptions | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [path, setPath] = useState<string[]>([]);
  const [entries, setEntries] = useState<ValidationEntry[]>([]);
  const [showKey, setShowKey] = useState(false);
  const [armKey, setArmKey] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const loadState = useCallback(async () => {
    const r = await api.testState();
    if (r.ok) {
      setOptions(r.options);
      setAttempts(r.attempts ?? 0);
    }
  }, []);

  /** Only called from the spoiler control, so the path never rides along with normal polling. */
  const loadKey = useCallback(async () => {
    const r = await api.testState(true);
    if (r.ok) setPath(r.speakerPath ?? []);
  }, []);

  useEffect(() => { void loadState(); }, [loadState, team]);
  useEffect(() => subscribeValidations(setEntries), []);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    await fn();
    await refresh();
    await loadState();
    setBusy(null);
  };

  const jump = (stage: number) =>
    run('stage' + stage, async () => {
      await api.testUnlock(stage);
      try { sessionStorage.removeItem('mi-curator-path'); } catch { /* ignore */ }
      navigate(STAGE_ROUTES[Math.min(stage, 5)], stage === 1 ? { state: { scrollTo: 'bridge' } } : undefined);
      onNavigate?.();
    });

  const cur = currentStage(team);
  const solvedAt = (s: '1' | '3' | '4' | '5') => team?.solved[s];

  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-ash">Progress</h3>
        <div className="mt-3">
          <Row label="Playing as">{team?.teamName ?? '—'}</Row>
          <Row label="Current stage">{cur > 5 ? 'Finished' : `${String(cur).padStart(2, '0')} · ${STAGE_TITLES[cur]}`}</Row>
          <Row label="Unlocked">{team?.unlocked.join(', ') || '—'}</Row>
          <Row label="Stage 1 solved">{solvedAt('1') ? clockTime(solvedAt('1'), false) : 'no'}</Row>
          <Row label="Stage 3 solved">{solvedAt('3') ? clockTime(solvedAt('3'), false) : 'no'}</Row>
          <Row label="Stage 4 solved">{solvedAt('4') ? clockTime(solvedAt('4'), false) : 'no'}</Row>
          <Row label="Stage 5 solved">{solvedAt('5') ? clockTime(solvedAt('5'), false) : 'no'}</Row>
          <Row label="Final attempts used">{attempts}{options?.unlimitedTries ? ' (not limited)' : ' of 5'}</Row>
          <Row label="Hunt state">{status?.state ?? '—'}</Row>
        </div>
      </section>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-ash">Unlock a stage</h3>
        <p className="mt-2 text-xs text-ash">Marks every earlier door as solved and takes you there. Use it to test one stage on its own.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {[1, 2, 3, 4, 5].map((s) => (
            <button
              key={s}
              type="button"
              disabled={!!busy}
              onClick={() => jump(s)}
              className={cx(
                'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors disabled:opacity-50',
                s === cur ? 'border-signal/60 bg-signal/10 text-paper' : 'border-line text-ash hover:border-ash/60 hover:text-paper',
              )}
            >
              <span className="font-mono">{String(s).padStart(2, '0')}</span>
              <ChevronRight size={13} />
            </button>
          ))}
          <button
            type="button"
            disabled={!!busy}
            onClick={() => jump(6)}
            className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-left text-xs text-ash transition-colors hover:border-ash/60 hover:text-paper disabled:opacity-50"
          >
            <span className="font-mono">END</span>
            <ChevronRight size={13} />
          </button>
        </div>
      </section>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-ash">Testing shortcuts</h3>
        <div className="mt-3 space-y-2">
          {([
            ['unlimitedTries', 'Unlimited final attempts', 'Stop the five-attempt limit from locking stage 5 while you test its replies.'],
            ['allHints', 'Release every hint now', 'Shows all three hints per stage instead of waiting for the timed release.'],
          ] as [keyof TestOptions, string, string][]).map(([k, label, help]) => (
            <label key={k} className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 text-xs">
              <input
                type="checkbox"
                className="mt-0.5 accent-[#e01f3d]"
                checked={!!options?.[k]}
                disabled={!options || !!busy}
                onChange={(e) => run('opt' + k, () => api.testSetOptions({ [k]: e.target.checked } as Partial<TestOptions>))}
              />
              <span>
                <span className="block font-semibold text-paper">{label}</span>
                <span className="mt-0.5 block text-ash">{help}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      {/*
        Spoilers live behind their own heading and their own two-step control,
        and the click path is not even fetched until the second step. Nothing
        in here is reachable from the participant interface, and nothing in
        here appears until an organiser deliberately asks for it twice.
      */}
      <section className="rounded-xl border border-dashed border-refuse/35 p-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-refuse">Spoilers</h3>
        <p className="mt-2 text-xs text-ash">
          Puzzle solutions. Do not open this on a screen a participant can see. Answers themselves are never listed — run
          them through the form so you are testing the real validator.
        </p>
        {!armKey ? (
          <button
            type="button"
            className="mt-3 w-full rounded-lg border border-line px-3 py-2 text-xs text-ash transition-colors hover:border-refuse/60 hover:text-paper"
            onClick={() => setArmKey(true)}
          >
            Reveal organiser reference
          </button>
        ) : !showKey ? (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="flex-1 rounded-lg border border-refuse/50 bg-refuse/[0.07] px-3 py-2 text-xs text-paper"
              onClick={() => { setShowKey(true); void loadKey(); }}
            >
              Yes, show the click path
            </button>
            <button type="button" className="rounded-lg border border-line px-3 py-2 text-xs text-ash" onClick={() => setArmKey(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="mt-3 rounded-lg border border-refuse/40 bg-refuse/[0.06] p-3">
                <Row label="Stage 4 click path">{path.length ? path.map((p) => p.replace('speaker-', '')).join(' → ') : '…'}</Row>
                <Row label="Final tolerance">±1 second</Row>
                <button type="button" className="mt-2 w-full rounded-lg border border-line px-3 py-1.5 text-[0.7rem] text-ash" onClick={() => { setShowKey(false); setArmKey(false); setPath([]); }}>
                  Hide again
                </button>
              </div>
            </motion.div>
          </AnimatePresence>
        )}
      </section>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-ash">Hunt state</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              disabled={!!busy}
              onClick={() => run('mode' + m, () => api.testSetMode(m))}
              className={cx(
                'rounded-full border px-3 py-1.5 font-mono text-[0.7rem] transition-colors disabled:opacity-50',
                status?.mode === m ? 'border-signal bg-signal/15 text-paper' : 'border-line text-ash hover:border-ash/60 hover:text-paper',
              )}
            >
              {m}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-ash">PAUSED and ENDED make the Curator refuse submissions, which is worth testing once.</p>
      </section>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-ash">Validation results</h3>
        <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
          {entries.length === 0 && <p className="text-xs text-ash">Nothing submitted yet in this tab. Every answer you send appears here with the verdict the validator returned.</p>}
          {entries.map((e) => (
            <div key={e.id} className="rounded-lg border border-line bg-void/60 p-2.5">
              <div className="flex items-center justify-between gap-2 font-mono text-[0.68rem]">
                <span className="text-ash">
                  {typeof e.stage === 'number' ? `stage ${e.stage}` : 'card sequence'} · {clockTime(e.at, false)}
                </span>
                <span className={cx(e.verdict === 'correct' ? 'text-emerald-400' : e.verdict === 'wrong' ? 'text-signal' : 'text-amber-300')}>
                  {e.verdict.toUpperCase()}
                </span>
              </div>
              <div className="mt-1 break-words font-mono text-[0.78rem] text-paper">
                {e.answer}{e.time ? ` @ ${e.time}` : ''}
              </div>
              <div className="mt-1 break-words text-[0.72rem] leading-snug text-ash">{e.message}</div>
            </div>
          ))}
        </div>
        {entries.length > 0 && (
          <button type="button" className="mt-2 text-xs text-ash underline underline-offset-4 hover:text-paper" onClick={clearValidations}>Clear this list</button>
        )}
      </section>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-ash">Reset</h3>
        {confirmReset ? (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-ash">This wipes all five stages, the hidden card and the final attempts.</p>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-primary min-h-10 px-4 py-2 text-sm"
                disabled={!!busy}
                onClick={() =>
                  run('reset', async () => {
                    await restart();
                    clearValidations();
                    setConfirmReset(false);
                    navigate('/hunt');
                    onNavigate?.();
                  })
                }
              >
                {busy === 'reset' ? 'Resetting…' : 'Wipe progress'}
              </button>
              <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={() => setConfirmReset(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost mt-3 min-h-10 px-4 py-2 text-sm" onClick={() => setConfirmReset(true)}>
            <RotateCcw size={15} /> Reset the hunt
          </button>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------- launcher */
export function TestPanel() {
  const [open, setOpen] = useState(() => panelOpen.get() || new URLSearchParams(window.location.search).has('test'));

  useEffect(() => { panelOpen.set(open); }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'T' || e.key === 't')) {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!TESTING) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="fixed bottom-4 right-4 z-[45] inline-flex h-10 items-center gap-2 rounded-full border border-line bg-void/85 px-3.5 font-mono text-[0.68rem] text-ash opacity-55 backdrop-blur transition-all hover:border-signal/60 hover:text-paper hover:opacity-100"
        aria-expanded={open}
        aria-label="Organiser testing panel. Ctrl plus Shift plus T."
        title="Organiser testing panel (Ctrl+Shift+T)"
      >
        {open ? <X size={14} /> : <FlaskConical size={14} />}
        TEST
      </button>

      <AnimatePresence>
        {open && (
          <motion.aside
            key="test-panel"
            className="fixed inset-y-0 right-0 z-[76] flex w-full max-w-sm flex-col border-l border-line bg-coal/98 backdrop-blur"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            aria-label="Organiser testing panel"
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold">
                  <FlaskConical size={15} className="text-signal" /> Organiser testing
                </div>
                <p className="mt-0.5 font-mono text-[0.66rem] text-ash">Not part of the participant flow</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line text-ash hover:text-paper" aria-label="Close the testing panel">
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-5">
              <TestControls onNavigate={() => undefined} />
            </div>
            <div className="border-t border-line px-5 py-3 font-mono text-[0.66rem] text-ash">
              <Check size={12} className="mr-1 inline text-signal" /> Ctrl+Shift+T toggles this panel
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
