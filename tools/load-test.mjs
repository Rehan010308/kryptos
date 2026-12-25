#!/usr/bin/env node
/**
 * THE 60-PARTICIPANT REHEARSAL.
 *
 * Creates N accounts against a real Supabase project, starts N competitions,
 * and drives them through the whole five-stage traffic pattern at once:
 * registration, session creation, stage reads, right and wrong answers, hint
 * requests, leaderboard refreshes. It reports latency percentiles per action and
 * every error, so a bottleneck shows up before sixty real people find it.
 *
 * Run it against a STAGING project, never the one the event will use: it leaves
 * sixty accounts and sixty completed attempts behind, and it will appear on the
 * real leaderboard if you point it at production.
 *
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *   SUPABASE_ANON_KEY=sb_publishable_... \
 *   node tools/load-test.mjs --users 60
 *
 * Options:
 *   --users N      how many simultaneous participants (default 60)
 *   --ramp MS      stagger between starts, in ms (default 150)
 *   --prefix TEXT  team-name prefix, so the rows are identifiable (default load)
 *
 * It runs in two phases. Accounts are created first, slowly, because Supabase
 * limits signups to 30 per five minutes per IP; they are cached to
 * .loadtest-accounts.json so a second run skips straight to the gameplay. The
 * gameplay phase is the one that is actually concurrent, and the one the
 * numbers describe.
 */

import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const USERS = Number(opt('users', 60));
const RAMP_MS = Number(opt('ramp', 150));
const PREFIX = opt('prefix', 'load');

const URL = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/$/, '');
const ANON = (process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

if (!URL || !ANON) {
  console.error(`
  This tool needs a Supabase project to talk to.

    SUPABASE_URL=https://<ref>.supabase.co
    SUPABASE_ANON_KEY=<your anon / publishable key>

  Point it at a STAGING project. It creates ${USERS} accounts and ${USERS}
  finished attempts, and those would otherwise land on your real leaderboard.
`);
  process.exit(2);
}

/* The answers. These tools play the game, so they have to know them.
   If you have moved the answers into Edge Function secrets (SETUP.md step 14),
   give them here the same way and nothing in this file needs editing:
     KRYPTOS_ANSWERS='{"1":["IDEA18"],...}'  KRYPTOS_SPEAKER_PATH='a,b,c,d'
     KRYPTOS_FINAL_SECONDS=87 */
const envAnswers = (() => {
  const raw = process.env.KRYPTOS_ANSWERS;
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    return { 1: p['1'][0], 3: p['3'][0], 4: p['4'][0], 5: p['5'][0] };
  } catch { return null; }
})();
const ANSWERS = envAnswers ?? { 1: 'IDEA18', 3: 'FINDTHESPEAKERWHONEVERSPOKE', 4: 'REDCIRCLE', 5: 'ECHO' };
const finalSeconds = Number(process.env.KRYPTOS_FINAL_SECONDS) || 87;
const FINAL_TIME = `${Math.floor(finalSeconds / 60)}:${String(finalSeconds % 60).padStart(2, '0')}`;
const PATH = (process.env.KRYPTOS_SPEAKER_PATH ?? '').split(',').map((s) => s.trim()).filter(Boolean).length === 4
  ? process.env.KRYPTOS_SPEAKER_PATH.split(',').map((s) => s.trim())
  : ['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2'];

/* ----------------------------------------------------------- measurement */

const samples = new Map();
const errors = [];

function record(action, ms, okFlag, detail) {
  let s = samples.get(action);
  if (!s) { s = { ms: [], ok: 0, fail: 0 }; samples.set(action, s); }
  s.ms.push(ms);
  if (okFlag) s.ok++;
  else { s.fail++; if (errors.length < 60) errors.push(`${action}: ${detail}`); }
}

const pct = (arr, p) => {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
};

/* --------------------------------------------------------------- client */

async function authRequest(path, body) {
  const at = Date.now();
  const res = await fetch(`${URL}/auth/v1${path}`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { ms: Date.now() - at, status: res.status, json };
}

async function fn(name, token, body) {
  const at = Date.now();
  try {
    const res = await fetch(`${URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: {
        apikey: ANON,
        authorization: `Bearer ${token ?? ANON}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { ok: false, error: 'BAD_JSON', message: text.slice(0, 200) }; }
    return { ms: Date.now() - at, json };
  } catch (e) {
    return { ms: Date.now() - at, json: { ok: false, error: 'NETWORK', message: e.message } };
  }
}

/**
 * PHASE ONE: accounts.
 *
 * Supabase limits /auth/v1/signup to 30 requests per five minutes PER IP, so
 * sixty accounts cannot be created at once however much we would like them to
 * be. They are created at a rate that respects that, cached to disk, and reused
 * on later runs — which means phase two can be genuinely concurrent instead of
 * measuring Supabase's rate limiter.
 *
 * This is a constraint on the TEST, not on the event: the limit is per IP, and
 * real participants registering from their own homes each have their own. It
 * only bites here because sixty signups come from one machine.
 */
const SIGNUP_PER_5_MIN = 30;
const CACHE = `${process.cwd()}/.loadtest-accounts.json`;

async function provision(count) {
  let cached = [];
  try {
    cached = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
    // Confirm the cache belongs to this project before trusting it.
    if (cached.project !== URL) cached = [];
    else cached = cached.accounts ?? [];
  } catch { cached = []; }

  const usable = cached.slice(0, count);
  if (usable.length >= count) {
    console.log(`  reusing ${count} cached accounts from .loadtest-accounts.json\n`);
    return usable;
  }

  const toMake = count - usable.length;
  // One signup every 10.5 s keeps us inside 30 per 5 minutes with a margin.
  const gap = Math.ceil((5 * 60 * 1000) / SIGNUP_PER_5_MIN) + 500;
  const minutes = ((toMake * gap) / 60000).toFixed(1);
  console.log(`  creating ${toMake} accounts at one per ${(gap / 1000).toFixed(1)}s (~${minutes} min,`);
  console.log(`  to stay inside Supabase's ${SIGNUP_PER_5_MIN} signups per 5 minutes per IP)\n`);

  const made = [...usable];
  for (let i = usable.length; i < count; i++) {
    const email = `${PREFIX}-${Date.now().toString(36)}-${i}@kryptos.test`;
    const password = `Load!${Math.random().toString(36).slice(2, 10)}`;
    const up = await authRequest('/signup', { email, password });
    const token = up.json?.access_token;
    record('auth.signup', up.ms, !!token, `status ${up.status} ${JSON.stringify(up.json).slice(0, 160)}`);
    if (token) made.push({ email, password, token });
    else console.log(`    signup ${i} refused: ${up.json?.error_code ?? up.status}`);
    process.stdout.write(`\r  accounts ready: ${made.length}/${count}   `);
    if (i < count - 1) await new Promise((r) => setTimeout(r, gap));
  }
  console.log('\n');

  try {
    fs.writeFileSync(CACHE, JSON.stringify({ project: URL, accounts: made }, null, 2));
    console.log('  cached to .loadtest-accounts.json (gitignored) so the next run skips this\n');
  } catch { /* not worth failing the run over */ }

  return made;
}

/** PHASE TWO: one simulated participant playing, from an account that exists. */
async function participant(n, account) {
  const token = account.token;
  const team = `${PREFIX} ${String(n).padStart(3, '0')} ${Math.random().toString(36).slice(2, 6)}`;

  const step = async (action, name, body, accept = (j) => j.ok) => {
    const r = await fn(name, token, body);
    const good = accept(r.json);
    record(action, r.ms, good, `${r.json.error ?? '?'} ${String(r.json.message ?? '').slice(0, 140)}`);
    return r.json;
  };

  /* --- register and begin --- */
  if (!(await step('register', 'game', { action: 'register', displayName: team })).ok) return { finished: false, reason: 'register' };
  if (!(await step('start', 'game', { action: 'start' })).ok) return { finished: false, reason: 'start' };

  /* --- stage one: read it, get it wrong once, then get it right --- */
  await step('stage.read.1', 'game', { action: 'stage', stage: 1 });
  await step('submit.wrong', 'game', { action: 'submit', stage: 1, answer: 'LANTERN18', requestId: crypto.randomUUID() },
    (j) => j.ok && j.correct === false);
  if (!(await step('submit.1', 'game', { action: 'submit', stage: 1, answer: ANSWERS[1], requestId: crypto.randomUUID() },
    (j) => j.ok && j.correct === true)).ok) return { finished: false, reason: 'stage1' };

  /* --- the recording, and a hint request from a third of the field --- */
  await step('stage.read.2', 'game', { action: 'stage', stage: 2 });
  if (n % 3 === 0) await step('hint.request', 'game', { action: 'requestHint', stage: 3 });

  /* --- stage three --- */
  if (!(await step('submit.3', 'game', { action: 'submit', stage: 3, answer: ANSWERS[3], requestId: crypto.randomUUID() },
    (j) => j.ok && j.correct === true)).ok) return { finished: false, reason: 'stage3' };

  /* --- stage four: the wrong order, then the right one --- */
  await step('stage.read.4', 'game', { action: 'stage', stage: 4 });
  await step('path.wrong', 'game', { action: 'revealCurator', path: ['speaker-1', 'speaker-2', 'speaker-3', 'speaker-4'] },
    (j) => j.ok === false && j.error === 'WRONG_PATH');
  await step('path.right', 'game', { action: 'revealCurator', path: PATH });
  if (!(await step('submit.4', 'game', { action: 'submit', stage: 4, answer: ANSWERS[4], requestId: crypto.randomUUID() },
    (j) => j.ok && j.correct === true)).ok) return { finished: false, reason: 'stage4' };

  /* --- the finale --- */
  await step('stage.read.5', 'game', { action: 'stage', stage: 5 });
  const final = await step('submit.5', 'game',
    { action: 'submit', stage: 5, answer: ANSWERS[5], time: FINAL_TIME, requestId: crypto.randomUUID() },
    (j) => j.ok && j.correct === true);

  /* --- what a participant does afterwards --- */
  await step('me', 'game', { action: 'me' });
  await step('leaderboard', 'game', { action: 'leaderboard' });

  return { finished: !!final.ok && final.correct === true, rank: final.finish?.rank ?? null };
}

/* ------------------------------------------------------------------ run */

console.log(`
  KRYPTOS load rehearsal
  ----------------------
  project   ${URL}
  users     ${USERS}
  ramp      ${RAMP_MS} ms between gameplay starts
  prefix    ${PREFIX}
`);

const probe = await fn('game', null, { action: 'status' });
if (!probe.json.ok) {
  console.error(`  The game function did not answer: ${JSON.stringify(probe.json)}\n`);
  process.exit(1);
}
console.log(`  status check ok in ${probe.ms} ms — mode ${probe.json.mode}, ${probe.json.durationSeconds}s competitions\n`);
if (probe.json.durationSeconds === 3600) {
  console.log('  NOTE: this project is set to the production hour. If it is the real');
  console.log('        event project, stop now.\n');
}

/* Phase one: accounts, at a rate the signup limiter accepts. Cached, so a
   second run goes straight to the part that is actually being measured. */
const accounts = await provision(USERS);
if (accounts.length < USERS) {
  console.error(`  Only ${accounts.length} of ${USERS} accounts are available. Stopping.\n`);
  process.exit(1);
}

/* Phase two: everybody plays. THIS is the measurement. */
console.log(`  ${USERS} accounts ready. Starting the gameplay run.\n`);
const started = Date.now();
const runs = [];
for (let i = 0; i < USERS; i++) {
  runs.push(participant(i, accounts[i]).catch((e) => ({ finished: false, reason: e.message })));
  if (RAMP_MS) await new Promise((r) => setTimeout(r, RAMP_MS));
}
const results = await Promise.all(runs);
const wall = (Date.now() - started) / 1000;

/* --------------------------------------------------------------- report */

console.log(`\n  Finished in ${wall.toFixed(1)}s of wall time\n`);
console.log('  action            calls   ok  fail      p50      p95      max');
console.log('  ' + '-'.repeat(64));
const order = [...samples.keys()].sort();
let totalCalls = 0;
for (const action of order) {
  const s = samples.get(action);
  totalCalls += s.ms.length;
  console.log(
    '  ' + action.padEnd(18)
    + String(s.ms.length).padStart(5)
    + String(s.ok).padStart(5)
    + String(s.fail).padStart(6)
    + `${pct(s.ms, 50)}ms`.padStart(9)
    + `${pct(s.ms, 95)}ms`.padStart(9)
    + `${Math.max(...s.ms)}ms`.padStart(9),
  );
}

const finished = results.filter((r) => r.finished).length;
const failedAt = results.filter((r) => !r.finished).reduce((acc, r) => {
  acc[r.reason ?? 'unknown'] = (acc[r.reason ?? 'unknown'] ?? 0) + 1;
  return acc;
}, {});

console.log(`
  ${finished}/${USERS} participants completed all five stages
  ${totalCalls} backend calls in ${wall.toFixed(1)}s (${(totalCalls / wall).toFixed(1)}/s)`);
if (Object.keys(failedAt).length) console.log(`  stopped at: ${JSON.stringify(failedAt)}`);

if (errors.length) {
  console.log(`\n  First ${errors.length} errors:`);
  for (const e of errors) console.log(`    ${e}`);
}

const anyFail = [...samples.values()].some((s) => s.fail > 0);
console.log('');
process.exit(anyFail || finished < USERS ? 1 : 0);
