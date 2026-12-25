import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, LIVE, TESTING } from './api';
import { config } from '../config';
import { LIVE as HAS_SUPABASE, sb } from './supabase';
import { currentSession, onAuthChange, signOut as authSignOut } from './auth';
import type { HuntStatus, TeamState } from './types';
import { load, store } from './util';

interface SessionValue {
  token: string | null;
  team: TeamState | null;
  status: HuntStatus | null;
  /** Milliseconds to add to Date.now() to get the server's clock. */
  serverOffset: number;
  ready: boolean;
  statusError: string | null;
  refresh: () => Promise<void>;
  setTeam: (t: TeamState) => void;
  /** Call when an API answer says the session is invalid. */
  expire: () => void;
  /** Wipes all local progress and opens a fresh session at stage one. */
  restart: () => Promise<void>;
  serverNow: () => number;

  /* ------------------------------------------------------- the competition */
  /** True when this build talks to a real backend with real accounts. */
  live: boolean;
  /** True when somebody is signed in. Always true in the testing build. */
  authed: boolean;
  /** Signed in, but no team name claimed yet. */
  needsRegistration: boolean;
  /** Registered, but the hour has not been started. */
  needsStart: boolean;
  /** Claims a team name. */
  register: (displayName: string) => Promise<{ ok: boolean; message?: string }>;
  /** Starts the one-hour competition. Safe to call twice. */
  startCompetition: () => Promise<{ ok: boolean; message?: string }>;
  /** Asks the organisers for a hint on a stage. */
  requestHint: (stage: number) => Promise<{ ok: boolean; message?: string }>;
  signOut: () => Promise<void>;
  /** Milliseconds left on the clock, or null when there is no clock running. */
  remainingMs: number | null;
  /** True once the deadline has passed and submissions are closed. */
  timeExpired: boolean;
}

const Ctx = createContext<SessionValue | null>(null);
const TOKEN_KEY = 'mi-session';

const fallbackStatus: HuntStatus = {
  ok: true,
  state: TESTING || Date.now() >= Date.parse(config.launchAt) ? 'live' : 'scheduled',
  mode: TESTING ? 'LIVE' : 'AUTO',
  launchAt: new Date(config.launchAt).toISOString(),
  openedAt: new Date(config.launchAt).toISOString(),
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => load(TOKEN_KEY));
  const [team, setTeam] = useState<TeamState | null>(null);
  const [status, setStatus] = useState<HuntStatus | null>(null);
  const [serverOffset, setServerOffset] = useState(0);
  const [ready, setReady] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [authed, setAuthed] = useState(!LIVE);
  const [needsRegistration, setNeedsRegistration] = useState(false);
  /** Re-renders the countdown once a second without touching the network. */
  const [, tickNow] = useState(0);
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const applyServerTime = (iso?: string) => {
    if (!iso) return;
    const t = Date.parse(iso);
    if (!isNaN(t)) setServerOffset(t - Date.now());
  };

  const expire = useCallback(() => {
    store(TOKEN_KEY, null);
    setToken(null);
    setTeam(null);
  }, []);

  /** Opens the credential-free local session. No Google, no Team ID, no PIN. */
  const openGuest = useCallback(async () => {
    const r = await api.guest();
    if (!r.ok) return false;
    store(TOKEN_KEY, r.token);
    tokenRef.current = r.token;
    setToken(r.token);
    setTeam(r.state);
    setStatus(r.status);
    applyServerTime(r.serverTime);
    setStatusError(null);
    return true;
  }, []);

  /* ------------------------------------------------------------- refresh */

  const refreshLive = useCallback(async () => {
    const authSession = await currentSession();
    setAuthed(!!authSession);
    if (!authSession) {
      setTeam(null);
      setToken(null);
      setNeedsRegistration(false);
      const s = await api.status();
      if (s.ok) {
        setStatus(s);
        applyServerTime(s.serverTime);
        setStatusError(null);
      } else {
        setStatusError(s.message);
        setStatus((prev) => prev ?? fallbackStatus);
      }
      return;
    }
    const r = await api.me(authSession.access_token);
    if (r.ok) {
      setTeam(r.state);
      setStatus(r.status);
      setToken(authSession.access_token);
      setNeedsRegistration(false);
      applyServerTime(r.serverTime);
      setStatusError(null);
      return;
    }
    if (r.error === 'NO_PLAYER') {
      setNeedsRegistration(true);
      setTeam(null);
      setToken(authSession.access_token);
      applyServerTime(r.serverTime);
      setStatusError(null);
      const s = await api.status();
      if (s.ok) setStatus(s);
      return;
    }
    if (r.error === 'AUTH') {
      await authSignOut();
      setAuthed(false);
      setTeam(null);
      setToken(null);
      return;
    }
    setStatusError(r.message);
    setStatus((prev) => prev ?? fallbackStatus);
  }, []);

  const refresh = useCallback(async () => {
    if (LIVE) return refreshLive();
    const t = tokenRef.current;
    if (t) {
      const r = await api.me(t);
      if (r.ok) {
        setTeam(r.state);
        setStatus(r.status);
        applyServerTime(r.serverTime);
        setStatusError(null);
        return;
      }
      if (r.error === 'AUTH') expire();
    }
    // Testing build: there is nothing to log in to, so just take a session.
    if (TESTING && (await openGuest())) return;
    const s = await api.status();
    if (s.ok) {
      setStatus(s);
      applyServerTime(s.serverTime);
      setStatusError(null);
    } else {
      setStatusError(s.message);
      setStatus((prev) => prev ?? fallbackStatus);
    }
  }, [expire, openGuest, refreshLive]);

  useEffect(() => {
    let alive = true;
    refresh().finally(() => alive && setReady(true));
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, config.statusRefreshSeconds * 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [refresh]);

  /** A sign-in or sign-out anywhere (including another tab) re-reads the state. */
  useEffect(() => {
    if (!LIVE) return;
    return onAuthChange(() => { void refresh(); });
  }, [refresh]);

  /* ----------------------------------------------------------- the clock */

  const competition = team?.competition ?? null;
  const deadlineAt = competition?.deadlineAt ?? null;
  const serverNow = useCallback(() => Date.now() + serverOffset, [serverOffset]);

  // One interval for the whole application. Components read remainingMs rather
  // than each running a timer of their own, and none of them is the authority:
  // the deadline that counts is the one the database wrote.
  useEffect(() => {
    if (!deadlineAt) return;
    const id = setInterval(() => tickNow((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [deadlineAt]);

  const remainingMs = deadlineAt ? Math.max(0, Date.parse(deadlineAt) - serverNow()) : null;
  const timeExpired = !!competition
    && competition.status !== 'completed'
    && (competition.status === 'expired' || (remainingMs !== null && remainingMs <= 0));

  // The instant the clock reaches zero, ask the server to settle the attempt,
  // so the expired screen is the server's verdict rather than the browser's.
  const settled = useRef(false);
  useEffect(() => {
    if (!competition || competition.status !== 'active') { settled.current = false; return; }
    if (remainingMs === null || remainingMs > 0 || settled.current) return;
    settled.current = true;
    void refresh();
  }, [competition, remainingMs, refresh]);

  /* --------------------------------------------------------- realtime */
  // A hint the organiser sends, and any change to the attempt itself, arrive
  // as a database change rather than by polling. Realtime applies RLS, so this
  // subscription can only ever deliver this participant's own rows.
  useEffect(() => {
    if (!HAS_SUPABASE || !competition?.sessionId) return;
    const channel = sb()
      .channel(`attempt-${competition.sessionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hint_requests', filter: `session_id=eq.${competition.sessionId}` }, () => { void refresh(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_sessions', filter: `id=eq.${competition.sessionId}` }, () => { void refresh(); })
      .subscribe();
    return () => { void sb().removeChannel(channel); };
  }, [competition?.sessionId, refresh]);

  /* ---------------------------------------------------------- commands */

  const register = useCallback(async (displayName: string) => {
    const r = await api.register(displayName.trim());
    if (!r.ok) return { ok: false, message: r.message };
    setTeam(r.state);
    setStatus(r.status);
    setNeedsRegistration(false);
    return { ok: true };
  }, []);

  const startCompetition = useCallback(async () => {
    const r = await api.start();
    if (!r.ok) return { ok: false, message: r.message };
    setTeam(r.state);
    setStatus(r.status);
    applyServerTime(r.serverTime);
    return { ok: true };
  }, []);

  const requestHint = useCallback(async (stage: number) => {
    const r = await api.requestHint(stage);
    if (!r.ok) {
      if (r.state) setTeam(r.state);
      return { ok: false, message: r.message };
    }
    setTeam(r.state);
    return { ok: true };
  }, []);

  const doSignOut = useCallback(async () => {
    await authSignOut();
    setAuthed(false);
    setTeam(null);
    setToken(null);
    setNeedsRegistration(false);
    await refresh();
  }, [refresh]);

  const restart = useCallback(async () => {
    // Only the no-backend testing build can wipe progress. A real competition
    // attempt is never resettable from the participant's side.
    if (!TESTING) return;
    const r = await api.testReset();
    if (r.ok) {
      setTeam(r.state);
      setStatus(r.status);
    }
    try {
      sessionStorage.removeItem('mi-curator-path');
      sessionStorage.removeItem('mi-recording-seen');
    } catch { /* ignore */ }
    await refresh();
  }, [refresh]);

  const value = useMemo<SessionValue>(() => ({
    token, team, status, serverOffset, ready, statusError, refresh, setTeam, expire, restart,
    serverNow,
    live: LIVE,
    authed,
    needsRegistration,
    needsStart: LIVE && !!team && !team.competition,
    register,
    startCompetition,
    requestHint,
    signOut: doSignOut,
    remainingMs,
    timeExpired,
  }), [
    token, team, status, serverOffset, ready, statusError, refresh, expire, restart, serverNow,
    authed, needsRegistration, register, startCompetition, requestHint, doSignOut, remainingMs, timeExpired,
  ]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/** Highest stage the team can work on now. */
export function currentStage(team: TeamState | null): number {
  if (!team) return 1;
  if (team.finish) return 6;
  if (team.solved['4']) return 5;
  if (team.solved['3']) return 4;
  if (team.solved['1']) return 3;
  return 1;
}

export function stageDone(team: TeamState | null, stage: number): boolean {
  if (!team) return false;
  if (stage === 2) return !!team.solved['3']; // the recording is "done" once its message is decoded
  return !!team.solved[String(stage) as '1' | '3' | '4' | '5'];
}
