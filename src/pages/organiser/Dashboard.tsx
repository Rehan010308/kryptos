/**
 * THE CONTROL ROOM.
 *
 * Everything on this screen is read through the `organiser` Edge Function,
 * which resolves the caller's JWT and then checks organizer_roles with the
 * service role before it answers anything at all. A participant's token reaches
 * that function and is refused; the dashboard being at a particular URL is not
 * what protects it.
 *
 * Built to be operated during a live event by somebody who is also doing three
 * other things: the pending-hint count is the loudest object on the page, every
 * destructive control asks once, and the figures refresh themselves.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle, ArrowUpDown, BellRing, CheckCircle2, ChevronRight, Clock, Download, Eraser, Hourglass,
  LogOut, Pause, Play, RefreshCw, Search, Send, ShieldAlert, Square, Timer, Trash2, Trophy, X, XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { signOut } from '../../lib/auth';
import { LIVE as HAS_SUPABASE, sb } from '../../lib/supabase';
import type {
  AuditRow, EventSettings, HintQueueItem, HuntMode, LiveOverview, OrganiserIdentity, ParticipantDetail, ParticipantRow,
  ResetCounts,
} from '../../lib/types';
import { clockTime, csv, cx, dateTime, download } from '../../lib/util';
import { Sigil, Spinner, Wordmark } from '../../components/Brand';
import { Modal } from '../../components/HuntUI';
import { hms, humanDuration } from '../../components/Competition';

const REFRESH_MS = 12000;

type Tab = 'overview' | 'participants' | 'hints' | 'leaderboard' | 'controls';

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Live overview' },
  { id: 'participants', label: 'Participants' },
  { id: 'hints', label: 'Hints' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'controls', label: 'Event controls' },
];

export default function Dashboard({ who, settings, onSignedOut }: {
  who: OrganiserIdentity;
  settings: EventSettings;
  onSignedOut: () => void;
}) {
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<LiveOverview | null>(null);
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);
  const [queue, setQueue] = useState<HintQueueItem[]>([]);
  const [eventSettings, setEventSettings] = useState<EventSettings>(settings);
  const [openSession, setOpenSession] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<number>(0);

  const load = useCallback(async () => {
    const [o, p, h] = await Promise.all([
      api.organiserOverview(),
      api.organiserParticipants(),
      api.organiserHintRequests('all'),
    ]);
    if (o.ok) { setOverview(o); setEventSettings(o.settings); setError(null); } else setError(o.message);
    if (p.ok) setParticipants(p.participants);
    if (h.ok) setQueue(h.requests);
    setLoadedAt(Date.now());
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  // A new request should not wait up to twelve seconds to appear: realtime
  // wakes the queue the moment a row lands.
  useEffect(() => {
    if (!HAS_SUPABASE) return;
    const channel = sb()
      .channel('organiser-hints')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hint_requests' }, () => { void load(); })
      .subscribe();
    return () => { void sb().removeChannel(channel); };
  }, [load]);

  const pending = queue.filter((q) => q.status === 'pending');

  // The pending count rides in the tab title, so an organiser working in
  // another tab still sees it.
  useEffect(() => {
    const base = 'Control room · KRYPTOS';
    document.title = pending.length ? `(${pending.length}) ${base}` : base;
    return () => { document.title = base; };
  }, [pending.length]);

  const doSignOut = async () => { await signOut(); onSignedOut(); };

  return (
    <div className="mx-auto max-w-[94rem]">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="flex items-center gap-3">
            <Sigil className="h-5 w-5" strokeWidth={5} />
            <Wordmark className="text-[1.1rem]" />
            <span className="eyebrow text-[0.58rem]">Control room</span>
          </div>
          <h1 className="display-sm mt-4">{eventSettings.event_code}</h1>
          <p className="mt-2 text-sm text-ash">
            Signed in as {who.email ?? who.id} · {who.role}
            {loadedAt > 0 && <span className="text-ash-dim"> · refreshed {clockTime(new Date(loadedAt).toISOString(), false)}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <ModeBadge mode={eventSettings.mode} />
          <button type="button" onClick={() => void load()} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line text-ash hover:text-paper" aria-label="Refresh now">
            <RefreshCw size={15} />
          </button>
          <button type="button" onClick={doSignOut} className="btn btn-ghost min-h-10 px-4 py-2 text-sm">
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </header>

      {error && (
        <p className="mt-6 rounded-xl border border-refuse/40 bg-refuse/[0.07] p-4 text-sm" role="alert">{error}</p>
      )}

      <nav className="mt-8 flex flex-wrap gap-1.5 border-b border-line-soft pb-px" aria-label="Dashboard sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id}
            className={cx(
              'relative rounded-t-xl px-4 py-2.5 text-[0.88rem] transition-colors',
              tab === t.id ? 'bg-coal/70 text-paper' : 'text-ash hover:text-paper',
            )}
          >
            {t.label}
            {t.id === 'hints' && pending.length > 0 && (
              <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-signal px-1.5 py-px font-mono text-[0.62rem] text-paper">
                {pending.length}
              </span>
            )}
            {tab === t.id && <motion.span layoutId="org-tab" className="absolute inset-x-2 -bottom-px h-px bg-signal" />}
          </button>
        ))}
      </nav>

      {pending.length > 0 && tab !== 'hints' && (
        <motion.button
          type="button"
          onClick={() => setTab('hints')}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6 flex w-full items-center gap-3 rounded-2xl border border-signal/50 bg-signal/[0.07] px-5 py-3.5 text-left transition-colors hover:bg-signal/[0.11]"
        >
          <motion.span animate={{ opacity: [1, 0.4, 1] }} transition={{ duration: 1.6, repeat: Infinity }} className="text-signal-soft">
            <BellRing size={17} />
          </motion.span>
          <span className="text-[0.95rem] font-semibold">
            {pending.length} hint {pending.length === 1 ? 'request is' : 'requests are'} waiting for a reply
          </span>
          <ChevronRight size={16} className="ml-auto text-ash" />
        </motion.button>
      )}

      <div className="mt-8">
        {!overview ? (
          <div className="flex min-h-[40vh] items-center justify-center"><Spinner label="Reading the event" /></div>
        ) : tab === 'overview' ? (
          <Overview overview={overview} participants={participants} onOpen={setOpenSession} />
        ) : tab === 'participants' ? (
          <Participants rows={participants} onOpen={setOpenSession} allowance={eventSettings.hint_allowance} onChanged={load} />
        ) : tab === 'hints' ? (
          <HintCentre queue={queue} allowance={eventSettings.hint_allowance} onChanged={load} onOpen={setOpenSession} />
        ) : tab === 'leaderboard' ? (
          <LeaderboardPanel rows={participants} settings={eventSettings} registered={overview.totals.registered} onChanged={load} />
        ) : (
          <Controls settings={eventSettings} participants={participants} registered={overview.totals.registered} onChanged={load} />
        )}
      </div>

      <ParticipantDrawer sessionId={openSession} onClose={() => setOpenSession(null)} onChanged={load} />
    </div>
  );
}

/* ---------------------------------------------------------------- pieces */

function ModeBadge({ mode }: { mode: HuntMode }) {
  const tone = mode === 'LIVE' ? 'border-signal/60 text-signal-soft' : mode === 'PAUSED' ? 'border-gold/60 text-amber' : 'border-line text-ash';
  return (
    <span className={cx('inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono text-[0.7rem] tracking-[0.14em]', tone)}>
      {mode === 'LIVE' ? <span className="rec-dot" /> : mode === 'PAUSED' ? <Pause size={11} /> : <Square size={11} />}
      {mode}
    </span>
  );
}

function Card({ title, children, actions, className }: { title: string; children: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-coal/60 p-5 md:p-6', className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[1.05rem] font-semibold tracking-tight">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, tone, hint }: { label: string; value: React.ReactNode; tone?: 'signal' | 'gold' | 'refuse'; hint?: string }) {
  return (
    <div className="bg-void/80 p-4 md:p-5">
      <div className="eyebrow text-[0.56rem]">{label}</div>
      <div className={cx(
        'mt-1.5 font-mono text-[1.9rem] leading-none tabular-nums md:text-[2.3rem]',
        tone === 'signal' ? 'text-signal-soft' : tone === 'gold' ? 'text-amber' : tone === 'refuse' ? 'text-refuse' : 'text-paper',
      )}>
        {value}
      </div>
      {hint && <div className="mt-1.5 text-[0.7rem] leading-snug text-ash-dim">{hint}</div>}
    </div>
  );
}

/* -------------------------------------------------------------- overview */

function Overview({ overview, participants, onOpen }: { overview: LiveOverview; participants: ParticipantRow[]; onOpen: (id: string) => void }) {
  const t = overview.totals;
  const stageNames = ['At the bridge', 'The recording', 'The message', 'The archive', 'The confession'];
  const soonest = participants
    .filter((p) => p.status === 'active')
    .sort((a, b) => a.remainingSeconds - b.remainingSeconds)
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-4">
        <Stat label="Registered" value={t.registered} hint="Accounts with a team name" />
        <Stat label="Started" value={t.started} hint="Attempts opened" />
        <Stat label="Playing now" value={t.active} tone="signal" hint={`${t.recentlyActive} active in the last 10 minutes`} />
        <Stat label="Finished" value={t.completed} tone="gold" hint="Solved all five stages" />
        <Stat label="Time expired" value={t.expired} tone={t.expired ? 'refuse' : undefined} hint="Hour ran out" />
        <Stat label="Hints requested" value={t.hintRequests} hint="All time" />
        <Stat label="Pending hints" value={t.hintsPending} tone={t.hintsPending ? 'signal' : undefined} hint="Waiting for a reply" />
        <Stat label="Mode" value={<span className="text-[1.2rem]">{overview.status.mode}</span>} hint="Event status" />
      </dl>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Where everybody is">
          <ul className="space-y-2.5">
            {[1, 2, 3, 4, 5].map((s) => {
              const n = overview.byStage[String(s)] ?? 0;
              const max = Math.max(1, ...Object.values(overview.byStage));
              return (
                <li key={s} className="grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-3">
                  <span className="font-mono text-xs text-ash">{String(s).padStart(2, '0')}</span>
                  <div>
                    <div className="text-[0.84rem]">{stageNames[s - 1]}</div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-signal transition-[width] duration-500" style={{ width: `${(n / max) * 100}%` }} />
                    </div>
                  </div>
                  <span className="text-right font-mono text-sm tabular-nums">{n}</span>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card title="Running out of time first">
          {soonest.length === 0 ? (
            <p className="text-sm text-ash">Nobody has a clock running.</p>
          ) : (
            <ul className="space-y-1.5">
              {soonest.map((p) => (
                <li key={p.sessionId}>
                  <button
                    type="button"
                    onClick={() => onOpen(p.sessionId)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-line-soft px-3.5 py-2.5 text-left transition-colors hover:border-paper/30"
                  >
                    <span className="min-w-0 truncate text-[0.9rem]">{p.name}</span>
                    <span className={cx('shrink-0 font-mono text-sm tabular-nums', p.remainingSeconds < 300 ? 'text-signal-soft' : p.remainingSeconds < 900 ? 'text-amber' : 'text-ash')}>
                      {hms(p.remainingSeconds * 1000)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Latest answers">
        {overview.recent.length === 0 ? (
          <p className="text-sm text-ash">Nothing submitted yet.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto md:-mx-6">
            <table className="w-full min-w-[42rem] text-left text-sm">
              <thead className="text-ash">
                <tr className="border-b border-line-soft">
                  <th className="px-5 py-2 font-normal md:px-6">Time</th>
                  <th className="px-3 py-2 font-normal">Participant</th>
                  <th className="px-3 py-2 font-normal">Stage</th>
                  <th className="px-3 py-2 font-normal">Answer</th>
                  <th className="px-3 py-2 font-normal">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {overview.recent.map((r) => (
                  <tr key={r.id} className="border-b border-line-soft/60">
                    <td className="whitespace-nowrap px-5 py-2 font-mono text-xs text-ash md:px-6">{clockTime(r.submitted_at, false)}</td>
                    <td className="max-w-[12rem] truncate px-3 py-2">{r.name}</td>
                    <td className="px-3 py-2 font-mono text-xs">{String(r.stage_number).padStart(2, '0')}</td>
                    <td className="max-w-[16rem] truncate px-3 py-2 font-mono text-xs text-ash">{r.answer_text ?? '—'}</td>
                    <td className="px-3 py-2">
                      <span className={cx('font-mono text-[0.7rem] uppercase tracking-[0.12em]', r.is_correct ? 'text-gold' : r.outcome === 'checked' ? 'text-refuse' : 'text-ash')}>
                        {r.is_correct ? 'correct' : r.outcome === 'checked' ? 'wrong' : r.outcome}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------- participants */

type SortKey = 'rank' | 'name' | 'stage' | 'remaining' | 'hints' | 'activity';

function Participants({ rows, onOpen, allowance, onChanged }: {
  rows: ParticipantRow[];
  onOpen: (id: string) => void;
  allowance: number;
  onChanged: () => Promise<void>;
}) {
  const [q, setQ] = useState('');
  const [stage, setStage] = useState<'all' | number>('all');
  const [status, setStatus] = useState<'all' | 'active' | 'completed' | 'expired'>('all');
  const [sort, setSort] = useState<SortKey>('rank');
  const [desc, setDesc] = useState(false);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows.filter((r) => {
      if (needle && !r.name.toLowerCase().includes(needle)) return false;
      if (stage !== 'all' && Math.min(5, r.currentStage) !== stage) return false;
      if (status !== 'all' && r.status !== status) return false;
      return true;
    });
    const dir = desc ? -1 : 1;
    out = [...out].sort((a, b) => {
      switch (sort) {
        case 'name': return dir * a.name.localeCompare(b.name);
        case 'stage': return dir * (a.currentStage - b.currentStage);
        case 'remaining': return dir * (a.remainingSeconds - b.remainingSeconds);
        case 'hints': return dir * (a.hintsUsed - b.hintsUsed);
        case 'activity': return dir * (Date.parse(a.lastActivityAt) - Date.parse(b.lastActivityAt));
        default: {
          // Rank order is the server's order, so unranked rows stay below.
          const ar = a.rank ?? Number.MAX_SAFE_INTEGER;
          const br = b.rank ?? Number.MAX_SAFE_INTEGER;
          if (ar !== br) return dir * (ar - br);
          return dir * (b.currentStage - a.currentStage);
        }
      }
    });
    return out;
  }, [rows, q, stage, status, sort, desc]);

  const header = (key: SortKey, label: string, className?: string) => (
    <th className={cx('px-3 py-2 font-normal', className)}>
      <button
        type="button"
        onClick={() => { if (sort === key) setDesc((d) => !d); else { setSort(key); setDesc(false); } }}
        className={cx('inline-flex items-center gap-1.5 transition-colors hover:text-paper', sort === key && 'text-paper')}
      >
        {label}
        <ArrowUpDown size={11} className={cx(sort === key ? 'opacity-100' : 'opacity-30')} />
      </button>
    </th>
  );

  return (
    <Card
      title={`Participants (${filtered.length}${filtered.length !== rows.length ? ` of ${rows.length}` : ''})`}
      actions={
        <button
          type="button"
          className="btn btn-ghost min-h-9 px-3.5 py-1.5 text-xs"
          onClick={() => download(`kryptos-participants-${new Date().toISOString().slice(0, 10)}.csv`, csv(filtered.map((r) => ({
            rank: r.rank ?? '',
            participant: r.name,
            status: r.status,
            stage: r.currentStage,
            started_at: r.startedAt,
            completed_at: r.completedAt ?? '',
            total_seconds: r.totalSeconds ?? '',
            within_limit: r.completedAt ? r.withinLimit : '',
            hints_used: r.hintsUsed,
            extra_seconds: r.extraSeconds,
            last_activity: r.lastActivityAt,
          }))))}
        >
          <Download size={13} /> CSV
        </button>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <label className="relative flex min-w-[12rem] flex-1 items-center">
          <Search size={14} className="pointer-events-none absolute left-3.5 text-ash" />
          <span className="sr-only">Search participants</span>
          <input className="field pl-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" />
        </label>
        <Select label="Stage" value={String(stage)} onChange={(v) => setStage(v === 'all' ? 'all' : Number(v))}
          options={[['all', 'Every stage'], ['1', 'Stage 01'], ['2', 'Stage 02'], ['3', 'Stage 03'], ['4', 'Stage 04'], ['5', 'Stage 05']]} />
        <Select label="Status" value={status} onChange={(v) => setStatus(v as typeof status)}
          options={[['all', 'Every status'], ['active', 'Active'], ['completed', 'Completed'], ['expired', 'Time expired']]} />
      </div>

      {filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-ash">Nobody matches that.</p>
      ) : (
        <div className="-mx-5 overflow-x-auto md:-mx-6">
          <table className="w-full min-w-[58rem] text-left text-sm">
            <thead className="text-ash">
              <tr className="border-b border-line-soft">
                {header('rank', 'Rank', 'px-5 md:px-6')}
                {header('name', 'Participant')}
                <th className="px-3 py-2 font-normal">Status</th>
                {header('stage', 'Stage')}
                <th className="px-3 py-2 font-normal">Elapsed</th>
                {header('remaining', 'Remaining')}
                {header('hints', 'Hints')}
                {header('activity', 'Last activity')}
                <th className="px-3 py-2 font-normal"><span className="sr-only">Open</span></th>
                <th className="px-3 py-2 font-normal"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.sessionId} className="border-b border-line-soft/60 transition-colors hover:bg-paper/[0.02]">
                  <td className="px-5 py-2.5 font-mono text-sm tabular-nums md:px-6">
                    {r.rank ? <span className={cx(r.rank <= 3 && 'text-gold')}>{r.rank}</span> : <span className="text-ash-dim">—</span>}
                  </td>
                  <td className="max-w-[14rem] truncate px-3 py-2.5 font-medium">{r.name}</td>
                  <td className="px-3 py-2.5"><StatusChip status={r.status} withinLimit={r.withinLimit} /></td>
                  <td className="px-3 py-2.5 font-mono text-xs">{r.status === 'completed' ? 'Done' : String(Math.min(5, r.currentStage)).padStart(2, '0')}</td>
                  <td className="px-3 py-2.5 font-mono text-xs tabular-nums text-ash">{humanDuration(r.status === 'completed' ? r.totalSeconds : r.elapsedSeconds)}</td>
                  <td className={cx('px-3 py-2.5 font-mono text-xs tabular-nums', r.status !== 'active' ? 'text-ash-dim' : r.remainingSeconds < 300 ? 'text-signal-soft' : r.remainingSeconds < 900 ? 'text-amber' : 'text-ash')}>
                    {r.status === 'active' ? hms(r.remainingSeconds * 1000) : '—'}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs tabular-nums">
                    {r.hintsUsed}/{allowance}
                    {r.hintsPending > 0 && <span className="ml-1.5 text-signal-soft" title="Request pending">●</span>}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs text-ash">{clockTime(r.lastActivityAt, false)}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button type="button" onClick={() => onOpen(r.sessionId)} className="inline-flex items-center gap-1 text-xs text-ash underline decoration-signal underline-offset-4 hover:text-paper">
                      Open <ChevronRight size={12} />
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <RemoveParticipant row={r} onChanged={onChanged} compact />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function StatusChip({ status, withinLimit }: { status: string; withinLimit?: boolean }) {
  const map: Record<string, { c: string; t: string; i: React.ReactNode }> = {
    active: { c: 'border-signal/50 text-signal-soft', t: 'Active', i: <Clock size={10} /> },
    completed: { c: 'border-gold/50 text-amber', t: withinLimit === false ? 'Late finish' : 'Completed', i: <CheckCircle2 size={10} /> },
    expired: { c: 'border-refuse/45 text-refuse', t: 'Time expired', i: <Hourglass size={10} /> },
    abandoned: { c: 'border-line text-ash', t: 'Abandoned', i: <XCircle size={10} /> },
  };
  const m = map[status] ?? { c: 'border-line text-ash', t: status, i: null };
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.68rem]', m.c)}>
      {m.i}{m.t}
    </span>
  );
}

/* ------------------------------------------------------ removing people */

/**
 * Takes one entry off the leaderboard. The attempt and everything under it —
 * stage progress, answers, hint requests — is deleted on the server; there is
 * no "hidden but still there" state, because a board that quietly keeps rows
 * is a board nobody can trust.
 *
 * Two outcomes, and the difference matters during an event:
 *   · keep the name — the attempt goes, the registration stays, and they can
 *     start a fresh hour. This is what you want for a false start.
 *   · delete the name too — the registration goes as well, freeing the team
 *     name. This is what you want for a test run or a duplicate.
 */
function RemoveParticipant({ row, onChanged, compact }: {
  row: ParticipantRow;
  onChanged: () => Promise<void>;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [deletePlayer, setDeletePlayer] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const close = () => { if (!busy) { setOpen(false); setNote(null); } };

  const remove = async () => {
    setBusy(true);
    const r = await api.organiserRemoveParticipant(row.sessionId, { deletePlayer, reason });
    setBusy(false);
    if (!r.ok) { setNote(r.message); return; }
    setOpen(false);
    setNote(null);
    setReason('');
    await onChanged();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Remove ${row.name} from the leaderboard`}
        title={`Remove ${row.name}`}
        className={cx(
          'inline-flex items-center gap-1.5 rounded-lg text-ash transition-colors hover:text-refuse',
          compact ? 'h-7 w-7 justify-center' : 'px-2 py-1 text-xs',
        )}
      >
        <Trash2 size={13} />
        {!compact && <span>Remove</span>}
      </button>

      <Modal open={open} onClose={close} label="Remove participant">
        <div className="pr-10">
          <h2 className="font-display text-[1.6rem] leading-tight">Remove {row.name}?</h2>
          <p className="mt-3 text-[0.9rem] leading-snug text-paper/80">
            Their attempt is deleted along with every stage they solved, every answer they sent and every hint they were
            given. The leaderboard re-ranks itself without them. This cannot be undone — only the audit log will remember
            it happened.
          </p>

          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line-soft bg-line-soft">
            {([
              ['Status', row.status === 'completed' ? (row.withinLimit ? 'Completed' : 'Late finish') : row.status === 'expired' ? 'Time expired' : 'Active'],
              ['Rank', row.rank ? `#${row.rank}` : '—'],
              ['Stage', row.status === 'completed' ? 'Finished' : String(Math.min(5, row.currentStage)).padStart(2, '0')],
              ['Hints used', String(row.hintsUsed)],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className="bg-void/70 px-3.5 py-2.5">
                <dt className="eyebrow text-[0.54rem]">{k}</dt>
                <dd className="mt-1 font-mono text-[0.8rem] text-paper">{v}</dd>
              </div>
            ))}
          </dl>

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-line-soft px-3.5 py-3">
            <input
              type="checkbox"
              checked={deletePlayer}
              onChange={(e) => setDeletePlayer(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-signal"
              disabled={busy}
            />
            <span className="text-[0.86rem] leading-snug">
              <span className="font-semibold">Delete the registered name too</span>
              <span className="mt-0.5 block text-ash">
                {deletePlayer
                  ? `“${row.name}” is freed for somebody else to claim. Their account stays, and signing in asks them to register again.`
                  : `“${row.name}” stays registered and can start a fresh attempt. Leave this off for a false start; turn it on for a test run.`}
              </span>
            </span>
          </label>

          <label className="mt-3 block">
            <span className="mb-2 block eyebrow text-[0.6rem]">Reason (optional, goes in the log)</span>
            <input
              className="field"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              placeholder="Test run before the event"
              disabled={busy}
            />
          </label>

          {note && <p className="mt-4 rounded-xl border border-refuse/40 bg-refuse/[0.07] p-3 text-sm" role="alert">{note}</p>}

          <div className="mt-6 flex flex-wrap gap-2.5">
            <button type="button" className="btn btn-primary min-h-10 px-4 py-2 text-sm" onClick={() => void remove()} disabled={busy}>
              {busy ? <Spinner label="Removing" /> : <><Trash2 size={14} /> Yes, remove {row.name}</>}
            </button>
            <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={close} disabled={busy}>Cancel</button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/**
 * The pre-event wipe. Everything the leaderboard is built from goes; the event
 * settings, the organiser accounts and the audit log stay, so the competition
 * is ready to run rather than half-configured.
 *
 * Guarded by typing the event code — not as a password (the caller is already a
 * confirmed organiser) but so this cannot happen by a mis-click while people
 * are playing. The server checks the same thing again.
 */
function ClearBoard({ settings, rows, registered, onChanged }: {
  settings: EventSettings;
  rows: ParticipantRow[];
  registered: number;
  onChanged: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [deletePlayers, setDeletePlayers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState<ResetCounts | null>(null);

  const active = rows.filter((r) => r.status === 'active').length;
  const nothingToDo = rows.length === 0 && registered === 0;
  const matched = confirm.trim().toUpperCase() === settings.event_code.toUpperCase();

  const reset = async () => {
    setBusy(true);
    const r = await api.organiserResetEvent(confirm.trim(), deletePlayers);
    setBusy(false);
    if (!r.ok) { setNote(r.message); return; }
    setNote(null);
    setConfirm('');
    setDone(r.cleared);
    setOpen(false);
    await onChanged();
  };

  return (
    <Card
      title="Clear the leaderboard"
      className="border-refuse/30"
      actions={
        <span className="inline-flex items-center gap-1.5 font-mono text-[0.62rem] uppercase tracking-[0.14em] text-refuse">
          <AlertTriangle size={12} /> Destructive
        </span>
      }
    >
      <p className="mb-4 flex items-start gap-2 text-[0.84rem] leading-snug text-ash">
        <ShieldAlert size={15} className="mt-0.5 shrink-0 text-refuse" />
        Deletes every attempt in the competition, so the board starts the event empty. Stage progress, answers and hint
        requests go with them. The event mode, the competition length, the organiser accounts and the audit log are kept.
        Export the results first if this is the end of an event rather than the start of one.
      </p>

      <dl className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line-soft bg-line-soft sm:grid-cols-4">
        {([
          ['Attempts', String(rows.length)],
          ['Finishers', String(rows.filter((r) => r.status === 'completed').length)],
          ['Still playing', String(active)],
          ['Registered names', String(registered)],
        ] as [string, string][]).map(([k, v]) => (
          <div key={k} className="bg-void/70 px-3.5 py-2.5">
            <dt className="eyebrow text-[0.54rem]">{k}</dt>
            <dd className="mt-1 font-mono text-[0.95rem] text-paper tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      {done && (
        <p className="mb-4 rounded-xl border border-line bg-void/60 p-3 text-sm">
          Board cleared: {done.sessions} attempt{done.sessions === 1 ? '' : 's'}, {done.answers} answer
          {done.answers === 1 ? '' : 's'} and {done.hints} hint request{done.hints === 1 ? '' : 's'} deleted
          {done.playersDeleted ? `, along with ${done.players} registered name${done.players === 1 ? '' : 's'}` : ', registrations kept'}.
        </p>
      )}

      <button
        type="button"
        className="btn btn-ghost min-h-10 px-4 py-2 text-sm"
        onClick={() => { setOpen(true); setDone(null); }}
        disabled={nothingToDo}
      >
        <Eraser size={14} /> {nothingToDo ? 'The board is already empty' : 'Clear the board'}
      </button>

      <Modal open={open} onClose={() => { if (!busy) { setOpen(false); setNote(null); } }} label="Clear the leaderboard">
        <div className="pr-10">
          <h2 className="font-display text-[1.6rem] leading-tight">Empty the whole board?</h2>
          <p className="mt-3 text-[0.9rem] leading-snug text-paper/80">
            {rows.length} attempt{rows.length === 1 ? '' : 's'} will be deleted, and everything recorded under them.
            There is no undo.
          </p>

          {active > 0 && (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-refuse/45 bg-refuse/[0.07] p-3.5 text-[0.86rem] leading-snug" role="alert">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-refuse" />
              <span>
                <span className="font-semibold">{active} {active === 1 ? 'person is' : 'people are'} playing right now.</span>{' '}
                Clearing the board ends their attempt and takes their progress with it. If the event has started, this is
                almost certainly not what you want.
              </span>
            </p>
          )}

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-line-soft px-3.5 py-3">
            <input
              type="checkbox"
              checked={deletePlayers}
              onChange={(e) => setDeletePlayers(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-signal"
              disabled={busy}
            />
            <span className="text-[0.86rem] leading-snug">
              <span className="font-semibold">Delete the {registered} registered name{registered === 1 ? '' : 's'} too</span>
              <span className="mt-0.5 block text-ash">
                {deletePlayers
                  ? 'A completely clean slate: every team name is freed, and everybody registers again when they arrive. This is the usual choice before an event.'
                  : 'Names stay claimed and everybody keeps their team; only the attempts are deleted, so they can all start a fresh hour.'}
              </span>
            </span>
          </label>

          <label className="mt-4 block">
            <span className="mb-2 block eyebrow text-[0.6rem]">Type {settings.event_code} to confirm</span>
            <input
              className="field font-mono tracking-[0.1em]"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder={settings.event_code}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
            />
          </label>

          {note && <p className="mt-4 rounded-xl border border-refuse/40 bg-refuse/[0.07] p-3 text-sm" role="alert">{note}</p>}

          <div className="mt-6 flex flex-wrap gap-2.5">
            <button type="button" className="btn btn-primary min-h-10 px-4 py-2 text-sm" onClick={() => void reset()} disabled={busy || !matched}>
              {busy ? <Spinner label="Clearing" /> : <><Eraser size={14} /> Yes, clear the board</>}
            </button>
            <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={() => { setOpen(false); setNote(null); }} disabled={busy}>Cancel</button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="inline-flex items-center gap-2">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-xl border border-line bg-void px-3 py-2.5 text-sm text-paper outline-none transition-colors focus:border-signal/60"
      >
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

/* ------------------------------------------------------------ hint centre */

function HintCentre({ queue, allowance, onChanged, onOpen }: {
  queue: HintQueueItem[];
  allowance: number;
  onChanged: () => Promise<void>;
  onOpen: (id: string) => void;
}) {
  const [filter, setFilter] = useState<'pending' | 'sent' | 'rejected' | 'all'>('pending');
  const shown = queue.filter((q) => (filter === 'all' ? true : q.status === filter));
  const counts = {
    pending: queue.filter((q) => q.status === 'pending').length,
    sent: queue.filter((q) => q.status === 'sent').length,
    rejected: queue.filter((q) => q.status === 'rejected').length,
    all: queue.length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-1.5">
        {(['pending', 'sent', 'rejected', 'all'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cx(
              'rounded-full border px-4 py-1.5 text-[0.82rem] capitalize transition-colors',
              filter === f ? 'border-paper bg-paper text-void' : 'border-line text-ash hover:text-paper',
            )}
          >
            {f} <span className="font-mono text-[0.7rem]">{counts[f]}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Card title={filter === 'pending' ? 'Nothing waiting' : 'Nothing here'}>
          <p className="text-sm text-ash">
            {filter === 'pending'
              ? 'No participant is waiting on a hint. New requests appear here the moment they are sent.'
              : 'No requests with that status yet.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {shown.map((item) => (
            <HintRequestCard key={item.id} item={item} allowance={allowance} onChanged={onChanged} onOpen={onOpen} />
          ))}
        </div>
      )}
    </div>
  );
}

function HintRequestCard({ item, allowance, onChanged, onOpen }: {
  item: HintQueueItem;
  allowance: number;
  onChanged: () => Promise<void>;
  onOpen: (id: string) => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'send' | 'reject' | null>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const pending = item.status === 'pending';

  const send = async () => {
    setBusy('send');
    const r = await api.organiserSendHint(item.id, text);
    setBusy(null);
    setConfirmSend(false);
    if (!r.ok) { setNote(r.message); return; }
    setNote(null);
    setText('');
    await onChanged();
  };

  const reject = async () => {
    setBusy('reject');
    const r = await api.organiserRejectHint(item.id, reason);
    setBusy(null);
    setConfirmReject(false);
    if (!r.ok) { setNote(r.message); return; }
    setNote(null);
    await onChanged();
  };

  return (
    <section
      className={cx(
        'rounded-2xl border p-5 md:p-6',
        pending ? 'border-signal/45 bg-signal/[0.05]' : 'border-line bg-coal/50',
      )}
      aria-label={`Hint request from ${item.name}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="truncate text-[1.1rem] font-semibold">{item.name}</h3>
            <span className={cx(
              'rounded-full border px-2.5 py-0.5 font-mono text-[0.64rem] uppercase tracking-[0.1em]',
              pending ? 'border-signal/60 text-signal-soft' : item.status === 'sent' ? 'border-gold/50 text-amber' : 'border-line text-ash',
            )}>
              {item.status}
            </span>
          </div>
          {/* Everything an organiser needs to be sure they are answering the
              right person, before they type a word. */}
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[0.8rem] text-ash">
            <div><dt className="inline text-ash-dim">Asked about </dt><dd className="inline text-paper">stage {String(item.stage).padStart(2, '0')}</dd></div>
            <div><dt className="inline text-ash-dim">Now on </dt><dd className="inline text-paper">stage {item.currentStage != null ? String(Math.min(5, item.currentStage)).padStart(2, '0') : '—'}</dd></div>
            <div><dt className="inline text-ash-dim">Requested </dt><dd className="inline text-paper">{dateTime(item.requestedAt)}</dd></div>
            <div><dt className="inline text-ash-dim">Hints used </dt><dd className="inline text-paper">{item.hintsUsed} of {allowance}</dd></div>
            <div><dt className="inline text-ash-dim">Remaining </dt><dd className={cx('inline', item.hintsRemaining === 0 ? 'text-refuse' : 'text-paper')}>{item.hintsRemaining}</dd></div>
            {item.sessionStatus && item.sessionStatus !== 'active' && (
              <div><dt className="inline text-ash-dim">Attempt </dt><dd className="inline text-refuse">{item.sessionStatus}</dd></div>
            )}
          </dl>
          <button type="button" onClick={() => onOpen(item.sessionId)} className="mt-3 inline-flex items-center gap-1 text-xs text-ash underline decoration-signal underline-offset-4 hover:text-paper">
            Open their full profile <ChevronRight size={12} />
          </button>
        </div>
        <span className="font-mono text-[0.7rem] text-ash-dim">#{item.sessionId.slice(0, 8)}</span>
      </div>

      {item.status === 'sent' && (
        <div className="mt-5 rounded-xl border border-line-soft bg-void/50 p-4">
          <div className="eyebrow text-[0.56rem]">Hint sent {dateTime(item.respondedAt)}</div>
          <p className="prose-curator mt-2 text-[0.9rem] leading-relaxed text-paper/90">{item.content}</p>
        </div>
      )}

      {pending && (
        <div className="mt-5">
          <label className="block">
            <span className="mb-2 block eyebrow text-[0.6rem]">Write the hint for {item.name}</span>
            <textarea
              value={text}
              onChange={(e) => { setText(e.target.value); setConfirmSend(false); }}
              rows={3}
              maxLength={1000}
              placeholder={`Something that moves them forward on stage ${String(item.stage).padStart(2, '0')} without handing them the answer.`}
              className="field min-h-[5.5rem] resize-y leading-relaxed"
            />
          </label>
          <div className="mt-1.5 flex justify-between text-[0.7rem] text-ash-dim">
            <span>Only {item.name} will see this.</span>
            <span className="font-mono tabular-nums">{text.length}/1000</span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {confirmSend ? (
              <>
                <span className="text-[0.84rem] font-semibold text-paper">Send to {item.name}?</span>
                <button type="button" className="btn btn-primary min-h-9 px-3.5 py-1.5 text-xs" onClick={send} disabled={busy !== null}>
                  {busy === 'send' ? <Spinner label="Sending" /> : <><Send size={13} /> Yes, send it</>}
                </button>
                <button type="button" className="btn btn-ghost min-h-9 px-3.5 py-1.5 text-xs" onClick={() => setConfirmSend(false)} disabled={busy !== null}>Cancel</button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary min-h-9 px-4 py-1.5 text-xs"
                onClick={() => setConfirmSend(true)}
                disabled={!text.trim() || busy !== null}
              >
                <Send size={13} /> Send hint
              </button>
            )}

            {confirmReject ? (
              <>
                <input
                  className="field min-w-[12rem] flex-1 py-1.5 text-xs"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason (for the log)"
                  maxLength={200}
                />
                <button type="button" className="btn btn-ghost min-h-9 px-3.5 py-1.5 text-xs" onClick={reject} disabled={busy !== null}>
                  {busy === 'reject' ? <Spinner label="Rejecting" /> : 'Confirm reject'}
                </button>
                <button type="button" className="btn btn-quiet px-2 text-xs" onClick={() => setConfirmReject(false)} disabled={busy !== null}>Cancel</button>
              </>
            ) : (
              <button type="button" className="btn btn-quiet px-2 text-xs" onClick={() => setConfirmReject(true)} disabled={busy !== null}>
                <XCircle size={13} /> Reject
              </button>
            )}
          </div>
          <p className="mt-3 text-[0.72rem] leading-snug text-ash-dim">
            A rejected request costs the participant nothing — their allowance is only spent when a hint is actually sent.
          </p>
        </div>
      )}

      {note && <p className="mt-4 rounded-xl border border-refuse/40 bg-refuse/[0.07] p-3 text-sm" role="alert">{note}</p>}
    </section>
  );
}

/* ------------------------------------------------------------ leaderboard */

function LeaderboardPanel({ rows, settings, registered, onChanged }: {
  rows: ParticipantRow[];
  settings: EventSettings;
  registered: number;
  onChanged: () => Promise<void>;
}) {
  const finishers = rows.filter((r) => r.status === 'completed');
  const others = rows.filter((r) => r.status !== 'completed');

  const exportCsv = () => {
    download(
      `kryptos-results-${new Date().toISOString().slice(0, 10)}.csv`,
      csv([
        ...finishers.map((r) => ({
          rank: r.rank ?? '',
          participant: r.name,
          status: 'completed',
          within_time_limit: r.withinLimit ? 'yes' : 'no',
          total_time: humanDuration(r.totalSeconds),
          total_seconds: r.totalSeconds ?? '',
          hints_used: r.hintsUsed,
          completed_at: r.completedAt ?? '',
          started_at: r.startedAt,
          extra_seconds_granted: r.extraSeconds,
        })),
        ...others.map((r) => ({
          rank: '',
          participant: r.name,
          status: r.status,
          within_time_limit: '',
          total_time: '',
          total_seconds: '',
          hints_used: r.hintsUsed,
          completed_at: '',
          started_at: r.startedAt,
          extra_seconds_granted: r.extraSeconds,
        })),
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <Card
        title={`Finishers (${finishers.length})`}
        actions={<button type="button" className="btn btn-ghost min-h-9 px-3.5 py-1.5 text-xs" onClick={exportCsv}><Download size={13} /> Export results</button>}
      >
        <p className="mb-4 text-[0.82rem] leading-snug text-ash">
          Ranked by the server: a finish inside the time limit first, then the lowest total time, then the fewest hints,
          then the earliest recorded finishing stamp. Nobody who ran out of time can appear above somebody who did not.
        </p>
        {finishers.length === 0 ? (
          <p className="py-6 text-center text-sm text-ash">Nobody has finished yet.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto md:-mx-6">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <thead className="text-ash">
                <tr className="border-b border-line-soft">
                  <th className="px-5 py-2 font-normal md:px-6">Rank</th>
                  <th className="px-3 py-2 font-normal">Participant</th>
                  <th className="px-3 py-2 font-normal">Total time</th>
                  <th className="px-3 py-2 font-normal">Hints</th>
                  <th className="px-3 py-2 font-normal">Finished at</th>
                  <th className="px-3 py-2 font-normal">Status</th>
                  <th className="px-3 py-2 font-normal"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody>
                {finishers.map((r) => (
                  <tr key={r.sessionId} className="border-b border-line-soft/60">
                    <td className="px-5 py-2.5 md:px-6">
                      <span className={cx('inline-flex h-8 w-8 items-center justify-center rounded-full font-mono text-xs tabular-nums', (r.rank ?? 99) === 1 ? 'bg-gold text-void' : (r.rank ?? 99) <= 3 ? 'border border-signal/60 text-signal-soft' : 'text-ash')}>
                        {r.rank ?? '—'}
                      </span>
                    </td>
                    <td className="max-w-[14rem] truncate px-3 py-2.5 font-medium">
                      {(r.rank ?? 99) === 1 && <Trophy size={13} className="mr-1.5 inline text-gold" />}
                      {r.name}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-sm tabular-nums">{humanDuration(r.totalSeconds)}</td>
                    <td className="px-3 py-2.5 font-mono text-xs tabular-nums">{r.hintsUsed}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-ash">{dateTime(r.completedAt)}</td>
                    <td className="px-3 py-2.5"><StatusChip status="completed" withinLimit={r.withinLimit} /></td>
                    <td className="px-3 py-2.5 text-right"><RemoveParticipant row={r} onChanged={onChanged} compact /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`Did not finish (${others.length})`}>
        {others.length === 0 ? (
          <p className="text-sm text-ash">Everybody who started has finished.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {others.map((r) => (
              <li key={r.sessionId} className="flex items-center justify-between gap-3 rounded-xl border border-line-soft px-3.5 py-2.5 text-[0.88rem]">
                <span className="min-w-0 truncate">{r.name}</span>
                <span className="flex shrink-0 items-center gap-2.5">
                  <span className="font-mono text-xs text-ash">St {String(Math.min(5, r.currentStage)).padStart(2, '0')}</span>
                  <StatusChip status={r.status} />
                  <RemoveParticipant row={r} onChanged={onChanged} compact />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ClearBoard settings={settings} rows={rows} registered={registered} onChanged={onChanged} />
    </div>
  );
}

/* --------------------------------------------------------- event controls */

function Controls({ settings, participants, registered, onChanged }: {
  settings: EventSettings;
  participants: ParticipantRow[];
  registered: number;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<HuntMode | null>(null);
  const [audit, setAudit] = useState<AuditRow[] | null>(null);
  const [duration, setDuration] = useState(String(Math.round(settings.duration_seconds / 60)));

  const loadAudit = useCallback(async () => {
    const r = await api.organiserAuditLogs(150);
    if (r.ok) setAudit(r.rows);
  }, []);
  useEffect(() => { void loadAudit(); }, [loadAudit]);

  const setMode = async (mode: HuntMode) => {
    setBusy(true);
    const r = await api.organiserSetMode(mode);
    setBusy(false);
    setConfirmMode(null);
    setNote(r.ok ? null : r.message);
    await onChanged();
    await loadAudit();
  };

  const applyDuration = async () => {
    const mins = Number(duration);
    if (!Number.isFinite(mins) || mins < 1) { setNote('Give the competition length in whole minutes.'); return; }
    setBusy(true);
    const r = await api.organiserSetDuration(Math.round(mins * 60));
    setBusy(false);
    setNote(r.ok ? null : r.message);
    await onChanged();
    await loadAudit();
  };

  return (
    <div className="space-y-6">
      <Card title="Event status">
        <p className="mb-4 text-[0.84rem] leading-snug text-ash">
          Pausing refuses every new answer and stops anybody starting, but it does not stop the clocks of attempts that
          are already running. Ending closes the competition and makes the leaderboard final.
        </p>
        <div className="flex flex-wrap gap-2.5">
          {(['LIVE', 'PAUSED', 'ENDED'] as HuntMode[]).map((m) => (
            <button
              key={m}
              type="button"
              disabled={busy || settings.mode === m}
              onClick={() => (m === 'LIVE' ? void setMode(m) : setConfirmMode(m))}
              className={cx('btn min-h-10 px-4 py-2 text-sm', settings.mode === m ? 'btn-light' : 'btn-ghost')}
            >
              {m === 'LIVE' ? <Play size={14} /> : m === 'PAUSED' ? <Pause size={14} /> : <Square size={14} />}
              {settings.mode === m ? `${m} (current)` : m}
            </button>
          ))}
        </div>
        {confirmMode && (
          <div className="mt-4 rounded-xl border border-gold/45 bg-gold/[0.05] p-4">
            <p className="text-[0.9rem] font-semibold">
              {confirmMode === 'PAUSED' ? 'Pause the competition for everybody?' : 'End the competition for everybody?'}
            </p>
            <p className="mt-1.5 text-[0.84rem] leading-snug text-paper/75">
              {confirmMode === 'PAUSED'
                ? 'Submissions will be refused until you set it back to LIVE. Running clocks keep running.'
                : 'No further answers will be accepted from anybody, and the leaderboard becomes final. This is recorded in the audit log.'}
            </p>
            <div className="mt-3.5 flex gap-2.5">
              <button type="button" className="btn btn-primary min-h-9 px-3.5 py-1.5 text-xs" onClick={() => void setMode(confirmMode)} disabled={busy}>
                Yes, {confirmMode === 'PAUSED' ? 'pause it' : 'end it'}
              </button>
              <button type="button" className="btn btn-ghost min-h-9 px-3.5 py-1.5 text-xs" onClick={() => setConfirmMode(null)} disabled={busy}>Cancel</button>
            </div>
          </div>
        )}
      </Card>

      <Card title="Competition length">
        <p className="mb-4 text-[0.84rem] leading-snug text-ash">
          Sixty minutes is the event setting. Changing it only affects attempts started <em>after</em> the change — anybody
          already playing keeps the deadline they were given. Shorten it on a staging project to test the expiry path;
          never on the production one during an event.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-2 block eyebrow text-[0.6rem]">Minutes</span>
            <input className="field w-32" value={duration} onChange={(e) => setDuration(e.target.value)} inputMode="numeric" />
          </label>
          <button type="button" className="btn btn-ghost min-h-11 px-4 py-2 text-sm" onClick={applyDuration} disabled={busy || Number(duration) === Math.round(settings.duration_seconds / 60)}>
            <Timer size={14} /> Apply
          </button>
          {Math.round(settings.duration_seconds / 60) !== 60 && (
            <span className="inline-flex items-center gap-1.5 text-[0.78rem] text-amber">
              <AlertTriangle size={13} /> Not the production hour
            </span>
          )}
        </div>
      </Card>

      <TimeOverride participants={participants} onChanged={async () => { await onChanged(); await loadAudit(); }} />

      <ClearBoard
        settings={settings}
        rows={participants}
        registered={registered}
        onChanged={async () => { await onChanged(); await loadAudit(); }}
      />

      <Card title="Audit log" actions={<button type="button" className="btn btn-quiet px-2 text-xs" onClick={() => void loadAudit()}><RefreshCw size={12} /> Reload</button>}>
        <p className="mb-4 text-[0.84rem] text-ash">Every organiser action that changes participant data, and every stage solved.</p>
        {!audit ? <Spinner label="Reading the log" /> : audit.length === 0 ? (
          <p className="text-sm text-ash">Nothing logged yet.</p>
        ) : (
          <div className="-mx-5 max-h-[28rem] overflow-auto md:-mx-6">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="sticky top-0 bg-coal/95 text-ash backdrop-blur">
                <tr className="border-b border-line-soft">
                  <th className="px-5 py-2 font-normal md:px-6">When</th>
                  <th className="px-3 py-2 font-normal">Action</th>
                  <th className="px-3 py-2 font-normal">Details</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id} className="border-b border-line-soft/60">
                    <td className="whitespace-nowrap px-5 py-2 font-mono text-xs text-ash md:px-6">{dateTime(a.created_at)}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-paper">{a.action}</td>
                    <td className="px-3 py-2 font-mono text-[0.7rem] leading-snug text-ash">{JSON.stringify(a.details)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {note && <p className="rounded-xl border border-refuse/40 bg-refuse/[0.07] p-4 text-sm" role="alert">{note}</p>}
    </div>
  );
}

function TimeOverride({ participants, onChanged }: { participants: ParticipantRow[]; onChanged: () => Promise<void> }) {
  const [sessionId, setSessionId] = useState('');
  const [minutes, setMinutes] = useState('10');
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const target = participants.find((p) => p.sessionId === sessionId);
  const eligible = participants.filter((p) => p.status !== 'completed');

  const grant = async () => {
    setBusy(true);
    const r = await api.organiserGrantTime(sessionId, Number(minutes), reason);
    setBusy(false);
    setConfirming(false);
    if (!r.ok) { setNote(r.message); return; }
    setNote(`Granted ${minutes} minutes to ${target?.name ?? 'that participant'}.`);
    setReason('');
    await onChanged();
  };

  return (
    <Card title="Authorised time override">
      <p className="mb-4 flex items-start gap-2 text-[0.84rem] leading-snug text-ash">
        <ShieldAlert size={15} className="mt-0.5 shrink-0 text-gold" />
        For exceptional circumstances only — a venue problem, a network failure, something that was not the participant's
        doing. Every grant is written to the audit log with the reason you give, and the leaderboard still records whether
        they finished inside their original hour.
      </p>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_7rem]">
        <label className="block">
          <span className="mb-2 block eyebrow text-[0.6rem]">Participant</span>
          <select
            value={sessionId}
            onChange={(e) => { setSessionId(e.target.value); setConfirming(false); }}
            className="w-full rounded-xl border border-line bg-void px-3 py-2.5 text-sm text-paper outline-none focus:border-signal/60"
          >
            <option value="">Choose a participant</option>
            {eligible.map((p) => (
              <option key={p.sessionId} value={p.sessionId}>
                {p.name} — {p.status}{p.status === 'active' ? ` (${hms(p.remainingSeconds * 1000)} left)` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-2 block eyebrow text-[0.6rem]">Minutes</span>
          <input className="field" value={minutes} onChange={(e) => { setMinutes(e.target.value); setConfirming(false); }} inputMode="numeric" />
        </label>
      </div>
      <label className="mt-3 block">
        <span className="mb-2 block eyebrow text-[0.6rem]">Reason (required, goes in the log)</span>
        <input className="field" value={reason} onChange={(e) => { setReason(e.target.value); setConfirming(false); }} maxLength={300} placeholder="Venue wi-fi dropped for eight minutes" />
      </label>

      <div className="mt-4">
        {confirming ? (
          <div className="rounded-xl border border-gold/45 bg-gold/[0.05] p-4">
            <p className="text-[0.9rem] font-semibold">Give {target?.name} {minutes} more minutes?</p>
            <p className="mt-1.5 text-[0.84rem] leading-snug text-paper/75">
              {target?.status === 'expired'
                ? 'Their attempt has expired, so this reopens it and the new deadline runs from now.'
                : 'Their deadline moves back by that much.'} The leaderboard will still show that the finish came after
              their original hour.
            </p>
            <div className="mt-3.5 flex gap-2.5">
              <button type="button" className="btn btn-primary min-h-9 px-3.5 py-1.5 text-xs" onClick={grant} disabled={busy}>
                {busy ? <Spinner label="Granting" /> : 'Yes, grant the time'}
              </button>
              <button type="button" className="btn btn-ghost min-h-9 px-3.5 py-1.5 text-xs" onClick={() => setConfirming(false)} disabled={busy}>Cancel</button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-ghost min-h-10 px-4 py-2 text-sm"
            disabled={!sessionId || !reason.trim() || !(Number(minutes) > 0)}
            onClick={() => setConfirming(true)}
          >
            <Clock size={14} /> Grant extra time
          </button>
        )}
      </div>
      {note && <p className="mt-4 rounded-xl border border-line bg-void/60 p-3 text-sm">{note}</p>}
    </Card>
  );
}

/* ------------------------------------------------------ participant drawer */

function ParticipantDrawer({ sessionId, onClose, onChanged }: {
  sessionId: string | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [detail, setDetail] = useState<ParticipantDetail | null>(null);
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!sessionId) { setDetail(null); loadedFor.current = null; return; }
    if (loadedFor.current === sessionId) return;
    loadedFor.current = sessionId;
    setDetail(null);
    let alive = true;
    void api.organiserParticipant(sessionId).then((r) => { if (alive && r.ok) setDetail(r); });
    return () => { alive = false; };
  }, [sessionId]);

  const timeline = useMemo(() => {
    if (!detail) return [];
    type Entry = { at: string; kind: string; text: string; tone?: 'good' | 'bad' | 'warn' };
    const out: Entry[] = [];
    out.push({ at: detail.participant.started_at, kind: 'Started', text: `Competition opened. Deadline ${dateTime(detail.participant.base_deadline_at)}.` });
    for (const s of detail.stages) {
      out.push({ at: s.unlocked_at, kind: `Stage ${String(s.stage_number).padStart(2, '0')}`, text: 'Unlocked.' });
      if (s.completed_at) {
        out.push({
          at: s.completed_at,
          kind: `Stage ${String(s.stage_number).padStart(2, '0')}`,
          text: `Solved in ${humanDuration(s.completion_duration)} after ${s.attempts_count} attempt${s.attempts_count === 1 ? '' : 's'}.`,
          tone: 'good',
        });
      }
    }
    for (const sub of detail.submissions) {
      if (sub.is_correct) continue;
      out.push({
        at: sub.submitted_at,
        kind: `Stage ${String(sub.stage_number).padStart(2, '0')}`,
        text: `Wrong answer: “${sub.answer_text ?? ''}”${sub.answer_time != null ? ` at ${sub.answer_time}s` : ''}${sub.outcome !== 'checked' ? ` (${sub.outcome})` : ''}`,
        tone: 'bad',
      });
    }
    for (const h of detail.hints) {
      out.push({ at: h.requested_at, kind: 'Hint', text: `Requested on stage ${String(h.stage_number).padStart(2, '0')}.`, tone: 'warn' });
      if (h.responded_at) {
        out.push({
          at: h.responded_at,
          kind: 'Hint',
          text: h.status === 'sent' ? `Sent: “${h.hint_content}”` : 'Request rejected.',
          tone: h.status === 'sent' ? 'warn' : undefined,
        });
      }
    }
    if (detail.participant.completed_at) {
      out.push({ at: detail.participant.completed_at, kind: 'Finished', text: `Completed in ${humanDuration(detail.participant.total_seconds)}.`, tone: 'good' });
    }
    return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }, [detail]);

  const p = detail?.participant;

  return (
    <Modal open={!!sessionId} onClose={onClose} label="Participant profile" wide>
      {!detail || !p ? (
        <div className="flex min-h-[20rem] items-center justify-center"><Spinner label="Opening the file" /></div>
      ) : (
        <div>
          <div className="flex flex-wrap items-start justify-between gap-4 pr-12">
            <div className="min-w-0">
              <h2 className="font-display text-[2rem] leading-tight">{p.display_name}</h2>
              <p className="mt-1.5 font-mono text-[0.7rem] text-ash-dim">#{p.session_id.slice(0, 8)}</p>
            </div>
            <StatusChip status={p.status} withinLimit={p.within_limit} />
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line-soft bg-line-soft sm:grid-cols-3">
            {([
              ['Started', dateTime(p.started_at)],
              ['Deadline', dateTime(p.deadline_at)],
              ['Current stage', p.status === 'completed' ? 'Finished' : String(Math.min(5, p.current_stage)).padStart(2, '0')],
              ['Total time', p.completed_at ? humanDuration(p.total_seconds) : '—'],
              ['Inside the hour', p.completed_at ? (p.within_limit ? 'Yes' : 'No') : '—'],
              ['Hints', `${detail.hintSummary.used} of ${detail.hintSummary.allowance}`],
              ['Pending hints', String(detail.hintSummary.pending)],
              ['Rejected requests', String(detail.hintSummary.rejected)],
              ['Extra time granted', p.extra_seconds ? `${Math.round(p.extra_seconds / 60)} min` : 'None'],
              ['Wrong answers', String(detail.submissions.filter((s) => !s.is_correct).length)],
              ['Total submissions', String(detail.submissions.length)],
              ['Last activity', dateTime(p.last_activity_at)],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className="bg-void/70 px-3.5 py-2.5">
                <dt className="eyebrow text-[0.54rem]">{k}</dt>
                <dd className="mt-1 font-mono text-[0.8rem] text-paper">{v}</dd>
              </div>
            ))}
          </dl>

          <h3 className="mt-8 eyebrow">Stage by stage</h3>
          <ul className="mt-3 space-y-1.5">
            {[1, 2, 3, 4, 5].map((n) => {
              const s = detail.stages.find((x) => x.stage_number === n);
              return (
                <li key={n} className="flex items-center justify-between gap-3 rounded-xl border border-line-soft px-3.5 py-2.5 text-[0.86rem]">
                  <span className="flex items-center gap-2.5">
                    <span className="font-mono text-xs text-ash">{String(n).padStart(2, '0')}</span>
                    <span>{!s ? 'Not reached' : s.status === 'completed' ? 'Solved' : 'Open'}</span>
                  </span>
                  <span className="font-mono text-xs text-ash">
                    {s?.status === 'completed' ? `${humanDuration(s.completion_duration)} · ${s.attempts_count} attempt${s.attempts_count === 1 ? '' : 's'}` : s ? `${s.attempts_count} attempt${s.attempts_count === 1 ? '' : 's'}` : '—'}
                  </span>
                </li>
              );
            })}
          </ul>

          <h3 className="mt-8 eyebrow">Timeline</h3>
          <ol className="mt-3 space-y-0 border-l border-line pl-5">
            {timeline.map((e, i) => (
              <li key={i} className="relative py-2.5">
                <span className={cx(
                  'absolute -left-[1.42rem] top-[1.05rem] h-1.5 w-1.5 rounded-full',
                  e.tone === 'good' ? 'bg-gold' : e.tone === 'bad' ? 'bg-refuse' : e.tone === 'warn' ? 'bg-signal' : 'bg-ash',
                )} />
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="font-mono text-[0.7rem] text-ash-dim">{clockTime(e.at, false)}</span>
                  <span className="font-mono text-[0.7rem] uppercase tracking-[0.1em] text-ash">{e.kind}</span>
                </div>
                <p className="mt-0.5 text-[0.86rem] leading-snug text-paper/85">{e.text}</p>
              </li>
            ))}
          </ol>

          <div className="mt-8 flex justify-end">
            <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={async () => { await onChanged(); onClose(); }}>
              <X size={14} /> Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
