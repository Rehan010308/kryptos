import type {
  AdminHint, AdminOverview, AdminTeam, ApiResult, AuditRow, CuratorCard, EventSettings, HintQueueItem, HintsResult,
  HuntMode, HuntStatus, LeaderboardResult, LiveOverview, LoginResult, LogRow, MeResult, OrganiserIdentity,
  ParticipantDetail, ParticipantRow, ResetCounts, StageContent, StageResult, SubmitResult, TestOptions, TestStateResult,
} from './types';
import { accessToken, anonPublicKey, functionsBase } from './supabase';

/**
 * This website speaks to one of three backends, chosen at build time:
 *
 *   LIVE    VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY are set. The real
 *           competition: Supabase Auth, Postgres, RLS and two Edge Functions.
 *           The one-hour clock, the three-hint ceiling and every answer are
 *           settled on the server.
 *
 *   SCRIPT  VITE_API_URL is set. The original Apps Script backend, kept so an
 *           existing deployment is not broken by this build.
 *
 *   TESTING Neither is set. Everything runs in this browser against
 *           src/demo/mockApi.ts, with no account and no server, which is what
 *           makes the public GitHub Pages build playable by anyone.
 *
 * Vite replaces these environment variables with literals, so a production
 * build drops the backends it is not using from the bundle entirely.
 */
const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) || '').trim();
// Read straight from import.meta.env rather than through ./supabase: Vite
// replaces these with literals, so the three flags below fold to constants at
// build time and the backends this build is not using are dropped from the
// bundle rather than merely never called.
const SUPABASE_URL_ENV = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) || '').trim();
const SUPABASE_KEY_ENV = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '').trim();

/** True when this build talks to a real Supabase project. */
export const LIVE = !!(SUPABASE_URL_ENV && SUPABASE_KEY_ENV);
/** True when there is no server at all: the in-browser testing build. */
export const DEMO = !LIVE && !API_URL;
/** Readable alias used around the interface. */
export const TESTING = DEMO;

const TIMEOUT_MS = 20000;

type Req = { action: string } & Record<string, unknown>;
type Handler = (req: Req) => Promise<unknown>;
let demoHandler: Handler | null = null;

function newRequestId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}

/** POSTs to an Edge Function with the participant's own access token. */
async function postFunction(name: string, req: Req): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const token = await accessToken();
    const res = await fetch(`${functionsBase()}/${name}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: anonPublicKey,
        authorization: `Bearer ${token ?? anonPublicKey}`,
      },
      body: JSON.stringify(req),
      signal: ctrl.signal,
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { ok: false, error: 'BAD_RESPONSE', message: 'The server answered with something unreadable. Tell the organisers.' };
    }
  } finally {
    clearTimeout(timer);
  }
}

async function postScript(req: Req): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // text/plain keeps this a "simple" request, so Apps Script needs no CORS preflight.
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(req),
      redirect: 'follow',
      signal: ctrl.signal,
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { ok: false, error: 'BAD_RESPONSE', message: 'The server answered with something unreadable. Check the Apps Script deployment.' };
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls the backend. Network failures are retried with the same requestId, so a
 * retried submission is never counted twice.
 */
export async function call<T>(req: Req, opts: { retries?: number; fn?: 'game' | 'organiser' } = {}): Promise<ApiResult<T>> {
  if (DEMO) {
    if (!demoHandler) demoHandler = (await import('../demo/mockApi')).handle;
    return (await demoHandler(req)) as ApiResult<T>;
  }
  const retries = opts.retries ?? 2;
  let lastError = '';
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const body = LIVE ? await postFunction(opts.fn ?? 'game', req) : await postScript(req);
      return body as ApiResult<T>;
    } catch (e) {
      lastError = e instanceof Error && e.name === 'AbortError' ? 'timeout' : 'network';
      if (attempt < retries) await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  return {
    ok: false,
    error: 'NETWORK',
    message: lastError === 'timeout'
      ? 'The connection timed out. Your answer may not have arrived. Check your signal and send it again.'
      : 'No connection to the Curator. Check your signal and try again.',
  };
}

const org = <T,>(req: Req, retries = 1) => call<T>(req, { fn: 'organiser', retries });

export const api = {
  status: () => call<HuntStatus>({ action: 'status' }),
  leaderboard: () => call<LeaderboardResult>({ action: 'leaderboard' }, { retries: 0 }),
  /** No-credential session used by the local testing build. */
  guest: (name?: string) => call<LoginResult>({ action: 'guest', name }),
  me: (token: string) => call<MeResult>({ action: 'me', token }),
  stage: <S extends keyof StageContent>(token: string, stage: S) => call<StageResult<S>>({ action: 'stage', token, stage }),
  hints: (token: string, stage: number) => call<HintsResult>({ action: 'hints', token, stage }, { retries: 0 }),
  submit: (token: string, stage: number, answer: string, time?: string) =>
    call<SubmitResult>({ action: 'submit', token, stage, answer, time, requestId: newRequestId() }),
  revealCurator: (token: string, path: string[]) => call<{ card: CuratorCard }>({ action: 'revealCurator', token, path }),

  /* ------------------------------------------------- the competition (LIVE) */
  /** Claims a team name for the signed-in account. */
  register: (displayName: string) => call<MeResult>({ action: 'register', displayName }),
  /**
   * Starts the hour. Idempotent on the server: an attempt that already exists
   * is returned untouched, so a refresh or a second tab cannot reset the clock.
   */
  start: () => call<MeResult & { alreadyStarted?: boolean }>({ action: 'start' }, { retries: 1 }),
  /** Asks the organisers for a hint. Nothing is revealed until one replies. */
  requestHint: (stage: number) => call<{ requestId: string; state: MeResult['state'] }>({ action: 'requestHint', stage }, { retries: 0 }),

  /* --------------------------------------------- organiser control room */
  organiserWhoami: () => org<{ organiser: OrganiserIdentity; settings: EventSettings }>({ action: 'whoami' }),
  organiserOverview: () => org<LiveOverview>({ action: 'overview' }, 0),
  organiserParticipants: () => org<{ participants: ParticipantRow[] }>({ action: 'participants' }, 0),
  organiserParticipant: (sessionId: string) => org<ParticipantDetail>({ action: 'participant', sessionId }),
  organiserHintRequests: (filter: 'all' | 'pending' | 'sent' | 'rejected' = 'all') =>
    org<{ allowance: number; requests: HintQueueItem[] }>({ action: 'hintRequests', filter }, 0),
  organiserSendHint: (requestId: string, hint: string) => org<{ sent: true; hintsUsed: number }>({ action: 'sendHint', requestId, hint }, 0),
  organiserRejectHint: (requestId: string, reason: string) => org<{ rejected: true }>({ action: 'rejectHint', requestId, reason }, 0),
  organiserLeaderboard: () => org<{ rows: Record<string, unknown>[]; updatedAt: string }>({ action: 'leaderboard' }, 0),
  organiserSetMode: (mode: HuntMode) => org<{ settings: EventSettings }>({ action: 'setEventMode', mode }, 0),
  organiserGrantTime: (sessionId: string, minutes: number, reason: string) =>
    org<{ session: unknown }>({ action: 'grantTime', sessionId, minutes, reason }, 0),
  organiserSetDuration: (seconds: number) => org<{ settings: EventSettings }>({ action: 'setDuration', seconds }, 0),
  /**
   * Takes one attempt off the board for good. `deletePlayer` also removes the
   * registration, which frees the team name; without it the player keeps their
   * name and may start a fresh attempt.
   */
  organiserRemoveParticipant: (sessionId: string, opts: { deletePlayer?: boolean; reason?: string } = {}) =>
    org<{ removed: true; name: string | null; playerDeleted: boolean }>(
      { action: 'removeParticipant', sessionId, deletePlayer: !!opts.deletePlayer, reason: opts.reason ?? '' },
      0,
    ),
  /** Empties the leaderboard. `confirm` must be the event code, typed by hand. */
  organiserResetEvent: (confirm: string, deletePlayers: boolean) =>
    org<{ cleared: ResetCounts }>({ action: 'resetEvent', confirm, deletePlayers }, 0),
  organiserAuditLogs: (limit = 150) => org<{ rows: AuditRow[] }>({ action: 'auditLogs', limit }, 0),

  /* ------------------------------------------- local testing controls */
  /** `reveal` asks for the puzzle solutions too. The panel only sets it behind an explicit spoiler control. */
  testState: (reveal = false) => call<TestStateResult>({ action: 'testState', reveal }, { retries: 0 }),
  testReset: () => call<TestStateResult>({ action: 'testReset' }),
  testUnlock: (stage: number) => call<TestStateResult>({ action: 'testUnlock', stage }),
  testSetOptions: (options: Partial<TestOptions>) => call<TestStateResult>({ action: 'testSetOptions', options }),
  testSetMode: (mode: HuntMode) => call<TestStateResult>({ action: 'testSetMode', mode }),

  /* --------------------------------- the original Apps Script dashboard */
  adminLogin: (password: string) => call<{ token: string }>({ action: 'adminLogin', password }),
  adminOverview: (token: string) => call<AdminOverview>({ action: 'adminOverview', token }, { retries: 0 }),
  adminTeams: (token: string) => call<{ teams: AdminTeam[] }>({ action: 'adminTeams', token }),
  adminLogs: (token: string, query: string, offset = 0, limit = 100) =>
    call<{ total: number; rows: LogRow[] }>({ action: 'adminLogs', token, query, offset, limit }),
  adminSetStatus: (token: string, mode: HuntMode, launchAt?: string) =>
    call<{ status: HuntStatus }>({ action: 'adminSetStatus', token, mode, launchAt }),
  adminSetHint: (token: string, id: string, mode: AdminHint['mode'], text?: string) =>
    call<{ hints: AdminHint[] }>({ action: 'adminSetHint', token, id, mode, text }),
};

/** sha256 hex of a string, for matching the speaker click path against the server's hash. */
export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}
