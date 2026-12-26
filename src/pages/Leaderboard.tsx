/**
 * THE LEADERBOARD.
 *
 * In the competition, the order comes from the database: finishers inside the
 * time limit first, then by total time, then by fewer hints, then by the
 * server's own stamp on the winning answer. Nothing here re-sorts anything —
 * the rank arrives already decided, so what one participant's browser believes
 * about the time has no bearing on where anybody is placed.
 *
 * Participants who have not finished are listed separately, below the ranked
 * ones, and can never appear above them.
 */
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RefreshCw } from 'lucide-react';
import { config, STAGE_TITLES } from '../config';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import type { LeaderboardResult, LeaderboardRow } from '../lib/types';
import { clockTime, cx, dateTime } from '../lib/util';
import { Spinner } from '../components/Brand';
import { Page } from '../components/Layout';
import { humanDuration } from '../components/Competition';

export default function Leaderboard() {
  const { team, live } = useSession();
  const [data, setData] = useState<LeaderboardResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [secondsAgo, setSecondsAgo] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await api.leaderboard();
    setLoading(false);
    if (r.ok) {
      setData(r);
      setError(null);
      setSecondsAgo(0);
    } else setError(r.message);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    void load();
    const id = setInterval(() => document.visibilityState === 'visible' && void load(), config.leaderboardRefreshSeconds * 1000);
    return () => clearInterval(id);
  }, [load]);
  useEffect(() => {
    const id = setInterval(() => setSecondsAgo((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const rows = data?.rows ?? [];
  const finishers = rows.filter((r) => r.finished);
  const running = rows.filter((r) => !r.finished && (live ? r.status !== 'expired' : (r.solved ?? 0) > 0));
  const expired = rows.filter((r) => !r.finished && r.status === 'expired');
  const notStarted = live ? 0 : rows.length - finishers.length - running.length;
  const visibleRunning = showAll ? running : running.slice(0, 60);
  const isLive = data?.status.state === 'live';

  return (
    <Page className="px-5 pb-24 pt-32 md:px-10 md:pt-36">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="display">Leaderboard</h1>
            <p className="mt-4 max-w-xl text-ash">
              {live
                ? 'Ranked by the fastest finish inside the hour, then by the fewest hints used, then by whose correct answer reached our servers first. Everyone still playing is listed below the finishers.'
                : "Ranked by stages solved, then by who got there first. Finishers are ordered by the server's timestamp on their correct final answer."}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2.5 rounded-full border border-line px-4 py-2" role="status">
              <span className={cx(isLive ? 'rec-dot' : 'h-2.5 w-2.5 rounded-full bg-ash')} />
              <span className="text-sm">{data ? (isLive ? 'Live' : data.status.state === 'ended' ? 'Final' : data.status.state === 'paused' ? 'Paused' : 'Not started') : 'Connecting'}</span>
              <span className="font-mono text-xs tabular-nums text-ash">{data ? `${secondsAgo}s ago` : ''}</span>
            </div>
            <button type="button" onClick={() => void load()} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line text-ash hover:text-paper" aria-label="Refresh now">
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {data && (
          <dl className="mt-10 grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-line bg-line">
            {([
              [live ? 'Players started' : 'Players in play', data.totalTeams],
              [live ? 'Still playing' : 'On the trail', running.length],
              ['Brought it home', data.finishedTeams],
            ] as [string, number][]).map(([k, v]) => (
              <div key={k} className="bg-void p-4 md:p-6">
                <dt className="text-xs text-ash md:text-sm">{k}</dt>
                <dd className="mt-1 font-mono text-2xl tabular-nums md:text-4xl">{v}</dd>
              </div>
            ))}
          </dl>
        )}

        {error && <p className="mt-8 rounded-xl border border-refuse/40 bg-refuse/[0.07] p-4 text-sm">{error} Retrying every {config.leaderboardRefreshSeconds} seconds.</p>}
        {!data && !error && <div className="mt-16"><Spinner label="Fetching the board" /></div>}

        {data && (
          <>
            {finishers.length === 0 && running.length === 0 ? (
              <div className="mt-12 rounded-2xl border border-dashed border-line p-10 text-center">
                <p className="text-lg font-semibold">Nobody has crossed the bridge yet.</p>
                <p className="mt-2 text-ash">The first solve will appear here within {config.leaderboardRefreshSeconds} seconds.</p>
              </div>
            ) : null}

            {finishers.length > 0 && (
              <>
                <h2 className="mt-12 eyebrow">Finished</h2>
                <ol className="mt-4 space-y-2" aria-label="Finishers, ranked">
                  <AnimatePresence initial={false}>
                    {finishers.map((r) => <Row key={`f-${r.team}`} row={r} mine={team?.teamName === r.team} live={live} />)}
                  </AnimatePresence>
                </ol>
              </>
            )}

            {running.length > 0 && (
              <>
                <h2 className="mt-12 eyebrow">{live ? 'Still playing' : 'On the trail'}</h2>
                <ol className="mt-4 space-y-2" aria-label="Participants still playing">
                  <AnimatePresence initial={false}>
                    {visibleRunning.map((r) => <Row key={`r-${r.team}`} row={r} mine={team?.teamName === r.team} live={live} />)}
                  </AnimatePresence>
                </ol>
                {!showAll && running.length > visibleRunning.length && (
                  <button type="button" className="mt-6 text-sm text-ash underline underline-offset-4 hover:text-paper" onClick={() => setShowAll(true)}>
                    Show all {running.length}.
                  </button>
                )}
              </>
            )}

            {expired.length > 0 && (
              <>
                <h2 className="mt-12 eyebrow">Time expired</h2>
                <ol className="mt-4 space-y-2" aria-label="Participants whose time ran out">
                  {expired.map((r) => <Row key={`e-${r.team}`} row={r} mine={team?.teamName === r.team} live={live} />)}
                </ol>
              </>
            )}

            {notStarted > 0 && !showAll && (
              <button type="button" className="mt-6 text-sm text-ash underline underline-offset-4 hover:text-paper" onClick={() => setShowAll(true)}>
                {notStarted} {notStarted === 1 ? 'player is' : 'players are'} still at the bridge. Show everyone.
              </button>
            )}
          </>
        )}
      </div>
    </Page>
  );
}

function Row({ row, mine, live }: { row: LeaderboardRow; mine: boolean; live: boolean }) {
  const rank = row.rank;
  const podium = row.finished && rank != null && rank <= 3;
  const lateFinish = row.finished && row.withinLimit === false;
  const solvedCount = row.solved ?? Math.max(0, Math.min(4, row.stage - 1));

  return (
    <motion.li
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={cx(
        'grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border px-4 py-4 md:grid-cols-[4rem_minmax(0,1fr)_14rem_9rem] md:px-6',
        podium ? 'border-gold/45 bg-gradient-to-r from-gold/[0.1] to-transparent'
          : row.status === 'expired' ? 'border-refuse/25 bg-coal/40'
            : 'border-line bg-coal/50',
        mine && 'ring-1 ring-paper/50',
      )}
    >
      <span
        className={cx(
          'flex h-10 w-10 items-center justify-center rounded-full font-mono text-sm tabular-nums md:h-11 md:w-11',
          podium ? (rank === 1 ? 'bg-gold text-void shadow-[0_0_24px_-4px_var(--color-gold-glow)]' : 'border border-signal/70 text-signal-soft') : 'text-ash',
        )}
        aria-label={rank != null ? `Rank ${rank}` : 'Unranked'}
      >
        {rank ?? '—'}
      </span>
      <div className="min-w-0">
        <div className="truncate font-semibold md:text-lg">
          {row.team}
          {mine && <span className="ml-2 font-mono text-xs text-ash">you</span>}
        </div>
        <div className="mt-0.5 text-xs text-ash md:hidden">
          {row.finished ? humanDuration(row.totalSeconds) : row.status === 'expired' ? 'Time expired' : `Stage ${String(row.stage).padStart(2, '0')}`}
        </div>
      </div>
      <div className="hidden md:block">
        {live ? (
          <>
            <div className="font-mono text-sm tabular-nums text-paper">
              {row.finished ? humanDuration(row.totalSeconds) : row.status === 'expired' ? 'Time expired' : `Stage ${String(Math.min(5, row.stage)).padStart(2, '0')}`}
            </div>
            <div className="mt-0.5 truncate text-xs text-ash">
              {row.hintsUsed != null && `${row.hintsUsed} hint${row.hintsUsed === 1 ? '' : 's'} used`}
              {lateFinish && ' · finished after the limit'}
            </div>
          </>
        ) : (
          <>
            <div className="flex gap-1" aria-label={`${solvedCount} of 4 checkpoints solved`}>
              {[0, 1, 2, 3].map((i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full', i < solvedCount ? 'bg-signal' : 'bg-line')} />)}
            </div>
            <div className="mt-1.5 truncate text-xs text-ash">{row.finished ? 'Brought the idea home' : STAGE_TITLES[row.stage]}</div>
          </>
        )}
      </div>
      <div className="text-right font-mono text-xs tabular-nums md:text-sm">
        {row.finished
          ? <span className="text-paper" title={dateTime(row.finishedAt)}>{clockTime(row.finishedAt, false)}</span>
          : <span className="text-ash">{row.lastSolveAt ? clockTime(row.lastSolveAt, false) : '–'}</span>}
      </div>
    </motion.li>
  );
}
