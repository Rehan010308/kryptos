#!/usr/bin/env node
/**
 * BACKEND CONFORMANCE.
 *
 * Checks every rule the competition depends on against a real Supabase project,
 * over HTTP, exactly as a browser would — including the ones that only a
 * malicious browser would try. If this passes, the deadline, the hint ceiling,
 * the stage order and the organiser boundary are all genuinely enforced on the
 * server rather than merely in the interface.
 *
 * Run it against a STAGING project: it creates accounts, finishes attempts and
 * (with --expiry) shortens the competition length.
 *
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *   SUPABASE_ANON_KEY=sb_publishable_... \
 *   ORGANISER_EMAIL=you@example.com \
 *   ORGANISER_PASSWORD=... \
 *   node tools/verify-backend.mjs
 *
 * Options:
 *   --expiry   also test the deadline by setting the competition to 60 seconds
 *              and waiting it out. Adds about 70 seconds. Resets it afterwards.
 */
import crypto from 'node:crypto';

const args = process.argv.slice(2);
const TEST_EXPIRY = args.includes('--expiry');

const URL = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/$/, '');
const ANON = (process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
const ORG_EMAIL = (process.env.ORGANISER_EMAIL ?? '').trim();
const ORG_PASSWORD = (process.env.ORGANISER_PASSWORD ?? '').trim();

if (!URL || !ANON) {
  console.error('\n  Set SUPABASE_URL and SUPABASE_ANON_KEY. See SETUP.md step 8.\n');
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

/* ------------------------------------------------------------- plumbing */

const call = async (name, token, body) => {
  const res = await fetch(`${URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: ANON, authorization: `Bearer ${token ?? ANON}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; }
  catch { return { status: res.status, body: { ok: false, error: 'BAD_JSON', message: text.slice(0, 300) } }; }
};

const game = (token, body) => call('game', token, body);
const organiser = (token, body) => call('organiser', token, body);

const rest = async (token, path) => {
  const res = await fetch(`${URL}/rest/v1/${path}`, {
    headers: { apikey: ANON, authorization: `Bearer ${token ?? ANON}` },
  });
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; }
  catch { return { status: res.status, body: text }; }
};

const restWrite = async (token, path, method, payload) => {
  const res = await fetch(`${URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: ANON,
      authorization: `Bearer ${token ?? ANON}`,
      'content-type': 'application/json',
      prefer: 'return=representation',
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; }
  catch { return { status: res.status, body: text }; }
};

async function signUp() {
  const email = `verify-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}@kryptos.test`;
  const password = `Verify!${crypto.randomBytes(5).toString('hex')}`;
  const res = await fetch(`${URL}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = await res.json().catch(() => ({}));
  return { email, password, token: json.access_token ?? null, raw: json };
}

async function signIn(email, password) {
  const res = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = await res.json().catch(() => ({}));
  return json.access_token ?? null;
}

/** A registered participant with an open attempt. */
async function newPlayer(label) {
  const account = await signUp();
  if (!account.token) throw new Error(`signup failed: ${JSON.stringify(account.raw).slice(0, 200)}`);
  const name = `${label} ${crypto.randomBytes(3).toString('hex')}`;
  const reg = await game(account.token, { action: 'register', displayName: name });
  if (!reg.body.ok) throw new Error(`register failed: ${reg.body.message}`);
  return { ...account, name };
}

async function started(label) {
  const p = await newPlayer(label);
  const s = await game(p.token, { action: 'start' });
  if (!s.body.ok) throw new Error(`start failed: ${s.body.message}`);
  return { ...p, state: s.body.state };
}

const solve = (token, stage, extra = {}) =>
  game(token, { action: 'submit', stage, answer: ANSWERS[stage], requestId: crypto.randomUUID(), ...extra });

/* -------------------------------------------------------------- runner */

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const eq = (a, b, msg) => { if (a !== b) throw new Error(`${msg}\n      expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };

/* ===================================================== accounts and start */

test('a new account can register a team and start exactly one attempt', async () => {
  const p = await started('conformance');
  const first = await game(p.token, { action: 'me' });
  assert(first.body.ok, 'me works after starting');
  const c = first.body.state.competition;
  assert(c, 'an attempt exists');
  const length = Date.parse(c.deadlineAt) - Date.parse(c.startedAt);
  assert(length > 0, 'the deadline is after the start');
  eq(Math.round(length / 1000), first.body.state.competition.durationSeconds, 'the deadline is exactly the event length away');

  // Starting again must return the same attempt, not open a new hour.
  const again = await game(p.token, { action: 'start' });
  assert(again.body.ok, 'a second start is accepted');
  eq(again.body.state.competition.sessionId, c.sessionId, 'it is the same attempt');
  eq(again.body.state.competition.startedAt, c.startedAt, 'the clock was not restarted');
  eq(again.body.alreadyStarted, true, 'and the server says so');
});

test('a team name cannot be taken twice', async () => {
  const a = await newPlayer('duplicate');
  const b = await signUp();
  const r = await game(b.token, { action: 'register', displayName: a.name });
  eq(r.body.ok, false, 'the second registration is refused');
  eq(r.body.error, 'NAME_TAKEN', 'and says why');
});

test('a participant cannot act before registering a team', async () => {
  const account = await signUp();
  const r = await game(account.token, { action: 'start' });
  eq(r.body.ok, false, 'start is refused');
  eq(r.body.error, 'NO_PLAYER', 'with the right reason');
});

test('an unauthenticated caller gets nothing but the public status', async () => {
  const status = await game(null, { action: 'status' });
  assert(status.body.ok, 'status is public');
  for (const action of ['me', 'start', 'submit', 'requestHint', 'stage']) {
    const r = await game(null, { action, stage: 1, answer: 'IDEA18' });
    eq(r.body.ok, false, `${action} is refused without a token`);
    eq(r.body.error, 'AUTH', `${action} says the session is not valid`);
  }
});

/* ============================================================ stage order */

test('stages cannot be skipped or read out of order', async () => {
  const p = await started('order');
  for (const stage of [3, 4, 5]) {
    const r = await game(p.token, { action: 'stage', stage });
    eq(r.body.ok, false, `stage ${stage} content is refused`);
    eq(r.body.error, 'LOCKED', `stage ${stage} says it is locked`);
  }
  const skip = await solve(p.token, 4);
  eq(skip.body.ok, false, 'answering stage four first is refused');
  eq(skip.body.error, 'LOCKED', 'and says the door is locked');
});

test('the right answers open the five stages in order', async () => {
  const p = await started('walkthrough');
  const s1 = await solve(p.token, 1);
  assert(s1.body.ok && s1.body.correct, 'stage one accepts IDEA18');
  const s3 = await solve(p.token, 3);
  assert(s3.body.ok && s3.body.correct, 'stage three accepts the sentence');
  const reveal = await game(p.token, { action: 'revealCurator', path: PATH });
  assert(reveal.body.ok && reveal.body.card, 'the right click order reveals the hidden card');
  const s4 = await solve(p.token, 4);
  assert(s4.body.ok && s4.body.correct, 'stage four accepts REDCIRCLE');
  const s5 = await solve(p.token, 5, { time: FINAL_TIME });
  assert(s5.body.ok && s5.body.correct, 'stage five accepts ECHO at 1:27');
  assert(s5.body.finish, 'a finish record is returned');
  assert(typeof s5.body.finish.totalSeconds === 'number', 'with a total time');
  eq(s5.body.finish.withinLimit, true, 'and it is inside the limit');
  eq(s5.body.state.competition.status, 'completed', 'the attempt is marked completed');
});

test('the wrong click order reveals nothing', async () => {
  const p = await started('wrongpath');
  await solve(p.token, 1);
  await solve(p.token, 3);
  const r = await game(p.token, { action: 'revealCurator', path: ['speaker-1', 'speaker-2', 'speaker-3', 'speaker-4'] });
  eq(r.body.ok, false, 'refused');
  eq(r.body.error, 'WRONG_PATH', 'and nothing about which card was wrong');
  assert(!('card' in r.body), 'no card in the response');
});

test('a stage cannot be completed twice', async () => {
  const p = await started('twice');
  const first = await solve(p.token, 1);
  const firstAt = first.body.solvedAt;
  const second = await solve(p.token, 1);
  assert(second.body.ok && second.body.correct, 'the second correct answer is accepted politely');
  eq(second.body.repeat, true, 'and marked as a repeat');
  const me = await game(p.token, { action: 'me' });
  eq(me.body.state.solved['1'], firstAt, 'the original solve time is unchanged');
});

test('a retried submission is counted once', async () => {
  const p = await started('retry');
  const requestId = crypto.randomUUID();
  const a = await game(p.token, { action: 'submit', stage: 1, answer: 'LANTERN18', requestId });
  const b = await game(p.token, { action: 'submit', stage: 1, answer: 'LANTERN18', requestId });
  assert(a.body.ok && a.body.correct === false, 'the first attempt is a miss');
  eq(b.body.repeat, true, 'the retry replays the original verdict');
});

test('two simultaneous correct answers produce one solve', async () => {
  const p = await started('race');
  const [a, b] = await Promise.all([solve(p.token, 1), solve(p.token, 1)]);
  const both = [a.body, b.body];
  assert(both.every((r) => r.ok && r.correct), 'both are accepted');
  eq(both.filter((r) => !r.repeat).length, 1, 'exactly one of them is the real solve');
});

test('wrong answers are refused and say something, without leaking the answer', async () => {
  const p = await started('wrong');
  const r = await solve(p.token, 1, { answer: 'LANTERN18' });
  const miss = await game(p.token, { action: 'submit', stage: 1, answer: 'LANTERN18', requestId: crypto.randomUUID() });
  eq(miss.body.correct, false, 'refused');
  assert(miss.body.message?.length, 'with a reply');
  const blob = JSON.stringify(miss.body);
  for (const secret of ['IDEA18', 'REDCIRCLE', 'FINDTHESPEAKER']) {
    assert(!blob.includes(secret), `the response does not contain ${secret}`);
  }
  void r;
});

test('an unreadable final timestamp does not cost an attempt', async () => {
  const p = await started('badtime');
  await solve(p.token, 1); await solve(p.token, 3); await solve(p.token, 4);
  const before = (await game(p.token, { action: 'me' })).body.state.finalTriesLeft;
  const bad = await solve(p.token, 5, { time: 'soon' });
  eq(bad.body.error, 'BAD_TIME', 'the timestamp is rejected as unreadable');
  const after = (await game(p.token, { action: 'me' })).body.state.finalTriesLeft;
  eq(after, before, 'and no attempt was spent');
});

test('the right word at the wrong moment is refused', async () => {
  const p = await started('wrongmoment');
  await solve(p.token, 1); await solve(p.token, 3); await solve(p.token, 4);
  const r = await solve(p.token, 5, { time: '0:42' });
  eq(r.body.correct, false, 'refused');
  const me = await game(p.token, { action: 'me' });
  eq(me.body.state.competition.status, 'active', 'the attempt is still running');
});

/* ================================================================= hints */

test('the three-hint ceiling holds, and a fourth is refused', async () => {
  const p = await started('hints');
  await solve(p.token, 1);

  const orgToken = await organiserToken();
  const allowance = (await game(p.token, { action: 'me' })).body.state.hints.allowance;

  for (let i = 0; i < allowance; i++) {
    const req = await game(p.token, { action: 'requestHint', stage: 3 });
    assert(req.body.ok, `request ${i + 1} is accepted: ${req.body.message ?? ''}`);

    // A second request while one is pending must be refused.
    const dup = await game(p.token, { action: 'requestHint', stage: 3 });
    eq(dup.body.ok, false, 'a second simultaneous request is refused');
    eq(dup.body.error, 'HINT_PENDING', 'because one is already pending');

    if (!orgToken) throw new Error('an organiser account is needed to send hints (set ORGANISER_EMAIL / ORGANISER_PASSWORD)');
    const sent = await organiser(orgToken, { action: 'sendHint', requestId: req.body.requestId, hint: `Hint number ${i + 1}.` });
    assert(sent.body.ok, `the organiser can send hint ${i + 1}`);
  }

  const me = await game(p.token, { action: 'me' });
  eq(me.body.state.hints.used, allowance, 'all of the allowance is spent');
  eq(me.body.state.hints.remaining, 0, 'nothing remains');
  eq(me.body.state.hints.history.filter((h) => h.status === 'sent').length, allowance, 'and the history records them');

  const extra = await game(p.token, { action: 'requestHint', stage: 3 });
  eq(extra.body.ok, false, 'a further request is refused');
  eq(extra.body.error, 'NO_HINTS', 'with the ceiling named');
});

test('two tabs cannot between them obtain a fourth hint', async () => {
  const p = await started('hintrace');
  await solve(p.token, 1);
  const [a, b, c, d] = await Promise.all([
    game(p.token, { action: 'requestHint', stage: 3 }),
    game(p.token, { action: 'requestHint', stage: 3 }),
    game(p.token, { action: 'requestHint', stage: 3 }),
    game(p.token, { action: 'requestHint', stage: 3 }),
  ]);
  const accepted = [a, b, c, d].filter((r) => r.body.ok).length;
  eq(accepted, 1, 'exactly one of four simultaneous requests opens');
});

test('a pending request reveals no hint, and a rejected one costs nothing', async () => {
  const orgToken = await organiserToken();
  if (!orgToken) throw new Error('an organiser account is needed for this test');
  const p = await started('rejected');
  await solve(p.token, 1);
  const req = await game(p.token, { action: 'requestHint', stage: 3 });
  assert(req.body.ok, 'the request opens');

  const pending = (await game(p.token, { action: 'me' })).body.state.hints;
  eq(pending.pending, 1, 'it shows as pending');
  eq(pending.history.find((h) => h.status === 'pending').content, null, 'and carries no text at all');

  const rej = await organiser(orgToken, { action: 'rejectHint', requestId: req.body.requestId, reason: 'conformance test' });
  assert(rej.body.ok, 'the organiser can reject it');

  const after = (await game(p.token, { action: 'me' })).body.state.hints;
  eq(after.used, 0, 'a rejected request spends nothing');
  eq(after.remaining, after.allowance, 'the whole allowance is intact');
  eq(after.history.find((h) => h.status === 'rejected').content, null, 'and still no text');
});

test('one participant cannot read another participant\'s hint', async () => {
  const orgToken = await organiserToken();
  if (!orgToken) throw new Error('an organiser account is needed for this test');
  const a = await started('private-a');
  const b = await started('private-b');
  await solve(a.token, 1);
  const req = await game(a.token, { action: 'requestHint', stage: 3 });
  await organiser(orgToken, { action: 'sendHint', requestId: req.body.requestId, hint: 'A secret only for A.' });

  const bSees = await game(b.token, { action: 'me' });
  const blob = JSON.stringify(bSees.body);
  assert(!blob.includes('A secret only for A'), 'B cannot see A\'s hint through the game function');

  // And not through PostgREST either: RLS is the thing actually stopping this.
  const direct = await rest(b.token, 'hint_requests?select=hint_content');
  const rows = Array.isArray(direct.body) ? direct.body : [];
  assert(!JSON.stringify(rows).includes('A secret only for A'), 'nor by querying the table directly');
});

/* ============================================================ the clock */

test('a participant cannot move their own deadline or progress', async () => {
  const p = await started('tamper');
  const me = await game(p.token, { action: 'me' });
  const sessionId = me.body.state.competition.sessionId;

  const moved = await restWrite(p.token, `game_sessions?id=eq.${sessionId}`, 'PATCH', {
    deadline_at: '2099-01-01T00:00:00Z',
  });
  assert(moved.status >= 400 || (Array.isArray(moved.body) && moved.body.length === 0),
    `moving the deadline must not succeed (status ${moved.status}, body ${JSON.stringify(moved.body).slice(0, 160)})`);

  const after = await game(p.token, { action: 'me' });
  eq(after.body.state.competition.deadlineAt, me.body.state.competition.deadlineAt, 'the deadline is unchanged');

  const faked = await restWrite(p.token, 'stage_progress', 'POST', {
    session_id: sessionId, stage_number: 5, status: 'completed', completed_at: new Date().toISOString(),
  });
  assert(faked.status >= 400 || (Array.isArray(faked.body) && faked.body.length === 0),
    'a participant cannot insert their own stage completion');

  const hints = await restWrite(p.token, `game_sessions?id=eq.${sessionId}`, 'PATCH', { total_hints_used: 0 });
  assert(hints.status >= 400 || (Array.isArray(hints.body) && hints.body.length === 0),
    'a participant cannot reset their own hint count');
});

test('a participant cannot read another participant\'s progress', async () => {
  const a = await started('peek-a');
  const b = await started('peek-b');
  await solve(a.token, 1);
  const rows = await rest(b.token, 'game_sessions?select=id,player_id,current_stage');
  const list = Array.isArray(rows.body) ? rows.body : [];
  eq(list.length <= 1, true, `B sees only their own session (saw ${list.length})`);
  const subs = await rest(b.token, 'answer_submissions?select=id');
  eq(Array.isArray(subs.body) ? subs.body.length : 0, 0, 'and none of A\'s submissions');
});

test('the public leaderboard exposes standings and nothing private', async () => {
  const r = await game(null, { action: 'leaderboard' });
  assert(r.body.ok, 'the leaderboard is public');
  const blob = JSON.stringify(r.body);
  for (const secret of ['hint_content', 'answer_text', 'auth_user_id', '@kryptos.test']) {
    assert(!blob.includes(secret), `the leaderboard does not leak ${secret}`);
  }
  for (const row of r.body.rows.filter((x) => x.finished)) {
    assert(typeof row.totalSeconds === 'number', 'a finisher carries a total time');
  }
  // Nobody who ran out of time may outrank somebody who did not.
  const ranked = r.body.rows.filter((x) => x.rank != null);
  for (let i = 1; i < ranked.length; i++) {
    assert(!(ranked[i - 1].withinLimit === false && ranked[i].withinLimit === true),
      'a late finish is never placed above an inside-the-hour one');
  }
});

/* ======================================================== the organiser */

let cachedOrganiser;
async function organiserToken() {
  if (cachedOrganiser !== undefined) return cachedOrganiser;
  cachedOrganiser = ORG_EMAIL && ORG_PASSWORD ? await signIn(ORG_EMAIL, ORG_PASSWORD) : null;
  return cachedOrganiser;
}

test('a participant account cannot open the control room', async () => {
  const p = await started('not-an-organiser');
  for (const action of ['whoami', 'overview', 'participants', 'hintRequests', 'leaderboard', 'auditLogs', 'setEventMode']) {
    const r = await organiser(p.token, { action, mode: 'ENDED' });
    eq(r.body.ok, false, `${action} is refused for a participant`);
    eq(r.body.error, 'FORBIDDEN', `${action} returns FORBIDDEN`);
  }
  const anon = await organiser(null, { action: 'overview' });
  eq(anon.body.error, 'FORBIDDEN', 'and an anonymous caller is refused the same way');
});

test('a participant cannot grant themselves organiser rights', async () => {
  const p = await started('self-promote');
  const r = await restWrite(p.token, 'organizer_roles', 'POST', { user_id: crypto.randomUUID(), role: 'admin' });
  assert(r.status >= 400 || (Array.isArray(r.body) && r.body.length === 0), 'inserting a role is refused');
  const read = await rest(p.token, 'organizer_roles?select=user_id');
  eq(Array.isArray(read.body) ? read.body.length : 0, 0, 'and the roster is not readable');
});

test('an organiser can see the event and answer a hint', async () => {
  const orgToken = await organiserToken();
  if (!orgToken) throw new Error('set ORGANISER_EMAIL and ORGANISER_PASSWORD to test the control room');
  const who = await organiser(orgToken, { action: 'whoami' });
  assert(who.body.ok, `whoami works: ${who.body.message ?? ''}`);
  assert(who.body.organiser.role, 'the role is reported');

  const overview = await organiser(orgToken, { action: 'overview' });
  assert(overview.body.ok, 'the overview loads');
  assert(typeof overview.body.totals.registered === 'number', 'with totals');

  const list = await organiser(orgToken, { action: 'participants' });
  assert(list.body.ok && Array.isArray(list.body.participants), 'the participant table loads');

  if (list.body.participants.length) {
    const detail = await organiser(orgToken, { action: 'participant', sessionId: list.body.participants[0].sessionId });
    assert(detail.body.ok, 'an individual profile loads');
    assert(Array.isArray(detail.body.stages), 'with its stage history');
    assert(Array.isArray(detail.body.submissions), 'and its submissions');
  }

  const audit = await organiser(orgToken, { action: 'auditLogs', limit: 20 });
  assert(audit.body.ok && Array.isArray(audit.body.rows), 'the audit log loads');
  assert(audit.body.rows.some((r) => r.action === 'hint.sent' || r.action === 'session.start'),
    'and it has recorded real actions');
});

test('a hint cannot be answered twice', async () => {
  const orgToken = await organiserToken();
  if (!orgToken) throw new Error('an organiser account is needed for this test');
  const p = await started('double-answer');
  await solve(p.token, 1);
  const req = await game(p.token, { action: 'requestHint', stage: 3 });
  const first = await organiser(orgToken, { action: 'sendHint', requestId: req.body.requestId, hint: 'The first answer.' });
  assert(first.body.ok, 'the first send works');
  const second = await organiser(orgToken, { action: 'sendHint', requestId: req.body.requestId, hint: 'A second answer.' });
  eq(second.body.ok, false, 'a second send is refused');
  eq(second.body.error, 'NOT_PENDING', 'because the request is no longer waiting');
  const me = await game(p.token, { action: 'me' });
  const sent = me.body.state.hints.history.filter((h) => h.status === 'sent');
  eq(sent.length, 1, 'the participant has exactly one hint');
  assert(sent[0].content.includes('The first answer'), 'and it is the first one');
});

test('an organiser time grant is recorded in the audit log', async () => {
  const orgToken = await organiserToken();
  if (!orgToken) throw new Error('an organiser account is needed for this test');
  const p = await started('granted');
  const before = (await game(p.token, { action: 'me' })).body.state.competition;

  const noReason = await organiser(orgToken, { action: 'grantTime', sessionId: before.sessionId, minutes: 5, reason: '' });
  eq(noReason.body.ok, false, 'a grant without a reason is refused');

  const grant = await organiser(orgToken, {
    action: 'grantTime', sessionId: before.sessionId, minutes: 5, reason: 'backend conformance test',
  });
  assert(grant.body.ok, `the grant succeeds: ${grant.body.message ?? ''}`);

  const after = (await game(p.token, { action: 'me' })).body.state.competition;
  eq(Date.parse(after.deadlineAt) - Date.parse(before.deadlineAt), 5 * 60 * 1000, 'the deadline moves by five minutes');
  eq(after.extraSeconds, 300, 'and the grant is recorded on the attempt');
  // Compared as instants, not strings: Postgres renders the offset as "+00:00"
  // and JavaScript's toISOString as "Z", and these two values come from each.
  eq(
    Date.parse(after.baseDeadlineAt),
    Date.parse(before.deadlineAt),
    'while the original hour is remembered',
  );

  const audit = await organiser(orgToken, { action: 'auditLogs', limit: 40 });
  const row = audit.body.rows.find((r) => r.action === 'session.time_granted' && r.target_id === before.sessionId);
  assert(row, 'the grant is in the audit log');
  eq(row.details.reason, 'backend conformance test', 'with the reason the organiser gave');
});

/* ============================================================== expiry */

if (TEST_EXPIRY) {
  test('when the hour runs out, submissions close and progress is kept', async () => {
    const orgToken = await organiserToken();
    if (!orgToken) throw new Error('an organiser account is needed to shorten the competition');
    const settings = (await organiser(orgToken, { action: 'whoami' })).body.settings;
    const original = settings.duration_seconds;

    try {
      const short = await organiser(orgToken, { action: 'setDuration', seconds: 60 });
      assert(short.body.ok, 'the competition can be shortened for the test');

      const p = await started('expiring');
      await solve(p.token, 1);
      const before = await game(p.token, { action: 'me' });
      eq(before.body.state.competition.durationSeconds, 60, 'this attempt is a one-minute competition');

      process.stdout.write('      waiting 65s for the deadline to pass... ');
      await new Promise((r) => setTimeout(r, 65000));
      process.stdout.write('done\n');

      const late = await solve(p.token, 3);
      eq(late.body.ok, false, 'a submission after the deadline is refused');
      eq(late.body.error, 'TIME_EXPIRED', 'and says the time expired');

      const me = await game(p.token, { action: 'me' });
      eq(me.body.state.competition.status, 'expired', 'the attempt is marked expired');
      assert(me.body.state.competition.expiredAt, 'with the moment it expired');
      assert(me.body.state.solved['1'], 'and the stage solved before the deadline is still solved');

      const hint = await game(p.token, { action: 'requestHint', stage: 3 });
      eq(hint.body.error, 'EXPIRED', 'a hint request after expiry is refused');

      // The organiser can still see the whole attempt.
      const detail = await organiser(orgToken, { action: 'participant', sessionId: me.body.state.competition.sessionId });
      assert(detail.body.ok, 'the organiser can still inspect it');
      eq(detail.body.participant.status, 'expired', 'and sees it as expired');

      // And can reopen it.
      const grant = await organiser(orgToken, {
        action: 'grantTime', sessionId: me.body.state.competition.sessionId, minutes: 10, reason: 'expiry test recovery',
      });
      assert(grant.body.ok, 'an expired attempt can be reopened by a grant');
      const reopened = await game(p.token, { action: 'me' });
      eq(reopened.body.state.competition.status, 'active', 'and it is active again');
      const resumed = await solve(p.token, 3);
      assert(resumed.body.ok && resumed.body.correct, 'the participant can carry on');
    } finally {
      await organiser(orgToken, { action: 'setDuration', seconds: original });
    }
  });
}

/* ================================================================== run */

console.log(`
  KRYPTOS backend conformance
  ---------------------------
  project     ${URL}
  organiser   ${ORG_EMAIL || '(not set — control-room tests will fail)'}
  expiry      ${TEST_EXPIRY ? 'included (adds ~70s)' : 'skipped (pass --expiry to include)'}
`);

const probe = await game(null, { action: 'status' });
if (!probe.body.ok) {
  console.error(`  The game function is not answering: ${JSON.stringify(probe.body)}\n`);
  process.exit(1);
}
console.log(`  mode ${probe.body.mode} · ${probe.body.durationSeconds}s competitions · ${probe.body.hintAllowance} hints\n`);

let passed = 0;
const failures = [];
for (const [name, fn] of tests) {
  const at = Date.now();
  try {
    await fn();
    passed++;
    console.log(`    ✓ ${name} [2m(${Date.now() - at}ms)[0m`);
  } catch (e) {
    failures.push(name);
    console.log(`    ✗ ${name}`);
    console.log(`        ${String(e.message).split('\n').join('\n        ')}`);
  }
}

console.log(`\n  ${failures.length ? '✗' : '✓'} ${passed}/${tests.length} passed\n`);
if (failures.length) {
  for (const f of failures) console.log(`    failed: ${f}`);
  console.log('');
}
process.exit(failures.length ? 1 : 0);
