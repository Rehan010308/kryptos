import type {
  AdminHint, AdminOverview, AdminTeam, ApiResult, HintsResult, HuntMode, HuntStatus, LeaderboardResult,
  LoginResult, LogRow, MeResult, StageContent, StageResult, SubmitResult, CuratorCard, TestOptions, TestStateResult,
} from './types';

/**
 * True when no Apps Script URL was configured at build time: the site then runs
 * entirely in the browser against src/demo/mockApi.ts, with no Google account,
 * no registration form, no Team ID and no PIN. Vite replaces the env variable
 * with a literal, so a build that *does* point at Apps Script drops the local
 * backend (and the testing panel) from the bundle completely.
 */
export const DEMO = !import.meta.env.VITE_API_URL;
/** Readable alias: this build is the no-sign-in local testing build. */
export const TESTING = DEMO;

const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) || '').trim();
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

async function postOnce(req: Req): Promise<unknown> {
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

/** Calls the backend. Network failures are retried with the same requestId, so a retried submission is never counted twice. */
export async function call<T>(req: Req, opts: { retries?: number } = {}): Promise<ApiResult<T>> {
  if (DEMO) {
    if (!demoHandler) demoHandler = (await import('../demo/mockApi')).handle;
    return (await demoHandler(req)) as ApiResult<T>;
  }
  const retries = opts.retries ?? 2;
  let lastError = '';
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return (await postOnce(req)) as ApiResult<T>;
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

  /* Local testing controls. These actions only exist in src/demo/mockApi.ts. */
  /** `reveal` asks for the puzzle solutions too. The panel only sets it behind an explicit spoiler control. */
  testState: (reveal = false) => call<TestStateResult>({ action: 'testState', reveal }, { retries: 0 }),
  testReset: () => call<TestStateResult>({ action: 'testReset' }),
  testUnlock: (stage: number) => call<TestStateResult>({ action: 'testUnlock', stage }),
  testSetOptions: (options: Partial<TestOptions>) => call<TestStateResult>({ action: 'testSetOptions', options }),
  testSetMode: (mode: HuntMode) => call<TestStateResult>({ action: 'testSetMode', mode }),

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
