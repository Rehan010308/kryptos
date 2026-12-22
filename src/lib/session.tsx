import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, TESTING } from './api';
import { config } from '../config';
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

  const refresh = useCallback(async () => {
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
  }, [expire, openGuest]);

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

  const restart = useCallback(async () => {
    const r = await api.testReset();
    if (r.ok) {
      setTeam(r.state);
      setStatus(r.status);
    }
    try {
      sessionStorage.removeItem('mi-curator-path');
      sessionStorage.removeItem('mi-recording-seen');
      // the player's own working on the reconstruction desk goes too, so a
      // restart really does start from an empty desk
      localStorage.removeItem('kryptos-slips');
    } catch { /* ignore */ }
    await refresh();
  }, [refresh]);

  const value = useMemo<SessionValue>(() => ({
    token, team, status, serverOffset, ready, statusError, refresh, setTeam, expire, restart,
    serverNow: () => Date.now() + serverOffset,
  }), [token, team, status, serverOffset, ready, statusError, refresh, expire, restart]);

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
