/**
 * THE PARTICIPANT BACKEND.
 *
 * Every rule the competition depends on is enforced in this file, with the
 * service role, against timestamps the database generated:
 *
 *   - the one-hour deadline  (deadline_at, written once at start)
 *   - the three-hint ceiling (counted in SQL, in one statement)
 *   - stage order            (a stage will not accept an answer until the one
 *                             it depends on has a completed row)
 *   - one completion per stage (a conditional UPDATE, so a double submission
 *                             is a no-op rather than a second solve)
 *   - answer correctness     (the answers exist only in _shared/content.ts)
 *
 * The browser is told what it has earned and nothing else.
 */
import {
  admin, audit, callerUser, corsHeaders, fail, nowIso, ok, readBody,
} from '../_shared/http.ts';
import {
  FINAL_SECONDS, FINAL_TOLERANCE_SECONDS, FRAGMENTS, PUZZLES, SPEAKER_PATH, STAGE_ANSWERS,
  STAGE_NEXT, STAGE_REQUIRES, SUCCESS, normalise, parseTimecode, wrongReply,
} from '../_shared/content.ts';
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';

/** Submissions allowed per session per ten seconds, across all stages. */
const SUBMIT_PER_10S = 6;
const ANSWER_STAGES = [1, 3, 4, 5];

/**
 * Where the recording lives when it is served from a private Storage bucket.
 * Set RECORDING_BUCKET and RECORDING_PATH on the function to deliver it as a
 * short-lived signed URL, which keeps the file off any guessable public path
 * and out of reach of anyone who has not reached Stage 2. Left unset, the
 * website falls back to the copy bundled with the build.
 */
const RECORDING_BUCKET = Deno.env.get('RECORDING_BUCKET') ?? '';
const RECORDING_PATH = Deno.env.get('RECORDING_PATH') ?? '';
const RECORDING_URL_TTL = 2 * 60 * 60;

/** A signed URL for the recording, or '' when it is not in Storage. */
async function recordingUrl(db: SupabaseClient): Promise<string> {
  if (!RECORDING_BUCKET || !RECORDING_PATH) return '';
  const { data, error } = await db.storage.from(RECORDING_BUCKET).createSignedUrl(RECORDING_PATH, RECORDING_URL_TTL);
  if (error || !data?.signedUrl) {
    console.error('signed recording URL failed', error);
    return '';
  }
  return data.signedUrl;
}

type Settings = {
  event_code: string;
  mode: string;
  duration_seconds: number;
  hint_allowance: number;
  final_max_tries: number;
  opened_at: string;
};

type Session = {
  id: string;
  player_id: string;
  started_at: string;
  deadline_at: string;
  completed_at: string | null;
  expired_at: string | null;
  current_stage: number;
  status: 'active' | 'completed' | 'expired' | 'abandoned';
  total_hints_used: number;
  final_tries: number;
  final_word: string | null;
  extra_seconds: number;
};

type Progress = { stage_number: number; unlocked_at: string; completed_at: string | null; completion_duration: number | null; attempts_count: number; status: string };

async function settings(db: SupabaseClient): Promise<Settings> {
  const { data } = await db.from('event_settings').select('*').eq('id', true).single();
  return data as Settings;
}

/** Which stages a participant may open, given what they have solved. */
function unlockedStages(solved: Record<string, string | null>): number[] {
  const u = [1];
  if (solved['1']) u.push(2, 3);
  if (solved['3']) u.push(4);
  if (solved['4']) u.push(5);
  return u;
}

function stageFromSolved(solved: Record<string, string | null>): number {
  if (solved['5']) return 6;
  if (solved['4']) return 5;
  if (solved['3']) return 4;
  if (solved['1']) return 3;
  return 1;
}

/**
 * Closes a session whose hour has run out. Returns the session as it now
 * stands, so every caller downstream sees the settled truth rather than the
 * row as it was read a moment ago.
 */
async function settle(db: SupabaseClient, session: Session): Promise<Session> {
  if (session.status !== 'active') return session;
  if (Date.parse(session.deadline_at) > Date.now()) return session;
  const { data } = await db
    .from('game_sessions')
    .update({ status: 'expired', expired_at: new Date().toISOString() })
    .eq('id', session.id)
    .eq('status', 'active')
    .select('*')
    .maybeSingle();
  await db.from('players').update({ participant_status: 'expired' }).eq('id', session.player_id).eq('participant_status', 'playing');
  return (data as Session | null) ?? { ...session, status: 'expired', expired_at: session.deadline_at };
}

/** The complete state the website is allowed to know about a participant. */
async function buildState(db: SupabaseClient, player: { id: string; display_name: string }, session: Session | null, set: Settings) {
  if (!session) {
    return {
      teamId: player.id,
      teamName: player.display_name,
      solved: { 1: null, 3: null, 4: null, 5: null } as Record<string, string | null>,
      unlocked: [] as number[],
      fragments: [] as unknown[],
      finalTriesLeft: set.final_max_tries,
      finish: null,
      competition: null,
      hints: { allowance: set.hint_allowance, used: 0, pending: 0, remaining: set.hint_allowance, history: [] as unknown[] },
    };
  }

  const [{ data: progressRows }, { data: hintRows }] = await Promise.all([
    db.from('stage_progress').select('stage_number, unlocked_at, completed_at, completion_duration, attempts_count, status').eq('session_id', session.id),
    db.from('hint_requests').select('id, stage_number, requested_at, status, hint_content, responded_at').eq('session_id', session.id).order('requested_at', { ascending: true }),
  ]);

  const progress = (progressRows ?? []) as Progress[];
  const solved: Record<string, string | null> = { 1: null, 3: null, 4: null, 5: null };
  for (const p of progress) {
    if (p.status === 'completed' && ANSWER_STAGES.includes(p.stage_number)) solved[String(p.stage_number)] = p.completed_at;
  }

  const fragments: { stage: number; label: string; value: string }[] = [];
  for (const s of ANSWER_STAGES) {
    if (solved[String(s)]) for (const f of FRAGMENTS[s]) fragments.push({ stage: s, ...f });
  }

  const hints = (hintRows ?? []) as { id: string; stage_number: number; requested_at: string; status: string; hint_content: string | null; responded_at: string | null }[];
  const used = hints.filter((h) => h.status === 'sent').length;
  const pending = hints.filter((h) => h.status === 'pending').length;

  // The participant's own rank, read from the trusted view.
  let rank: number | null = null;
  if (session.status === 'completed') {
    const { data: row } = await db.from('leaderboard').select('rank').eq('session_id', session.id).maybeSingle();
    rank = (row as { rank: number | null } | null)?.rank ?? null;
  }

  const baseDeadline = new Date(Date.parse(session.deadline_at) - session.extra_seconds * 1000).toISOString();

  return {
    teamId: player.id,
    teamName: player.display_name,
    solved,
    unlocked: unlockedStages(solved),
    fragments,
    finalTriesLeft: Math.max(0, set.final_max_tries - session.final_tries),
    finish: session.completed_at
      ? {
        at: session.completed_at,
        rank,
        teamName: player.display_name,
        word: session.final_word ?? '',
        lines: SUCCESS[5],
        totalSeconds: Math.round((Date.parse(session.completed_at) - Date.parse(session.started_at)) / 1000),
        withinLimit: Date.parse(session.completed_at) <= Date.parse(baseDeadline),
        hintsUsed: used,
      }
      : null,
    competition: {
      sessionId: session.id,
      startedAt: session.started_at,
      deadlineAt: session.deadline_at,
      baseDeadlineAt: baseDeadline,
      completedAt: session.completed_at,
      expiredAt: session.expired_at,
      status: session.status,
      currentStage: session.current_stage,
      durationSeconds: set.duration_seconds,
      extraSeconds: session.extra_seconds,
    },
    hints: {
      allowance: set.hint_allowance,
      used,
      pending,
      remaining: Math.max(0, set.hint_allowance - used - pending),
      history: hints.map((h) => ({
        id: h.id,
        stage: h.stage_number,
        requestedAt: h.requested_at,
        status: h.status,
        respondedAt: h.responded_at,
        // Only a SENT hint carries its text. A pending or rejected request
        // never returns content, because there is none to return.
        content: h.status === 'sent' ? h.hint_content : null,
      })),
    },
  };
}

function statusPayload(set: Settings) {
  return {
    state: set.mode === 'PAUSED' ? 'paused' : set.mode === 'ENDED' ? 'ended' : 'live',
    mode: set.mode,
    launchAt: set.opened_at,
    openedAt: set.opened_at,
    eventName: set.event_code,
    durationSeconds: set.duration_seconds,
    hintAllowance: set.hint_allowance,
  };
}

/** The player row for the caller, created on first contact if need be. */
async function resolvePlayer(db: SupabaseClient, userId: string, nameHint?: unknown) {
  const { data: existing } = await db.from('players').select('id, display_name, participant_status').eq('auth_user_id', userId).maybeSingle();
  if (existing) return { player: existing as { id: string; display_name: string; participant_status: string }, created: false };

  const raw = String(nameHint ?? '').trim().slice(0, 40);
  if (raw.length < 2) return { player: null, created: false };

  const { data, error } = await db
    .from('players')
    .insert({ auth_user_id: userId, display_name: raw })
    .select('id, display_name, participant_status')
    .single();
  if (error) return { player: null, created: false, error };
  return { player: data as { id: string; display_name: string; participant_status: string }, created: true };
}

async function activeSession(db: SupabaseClient, playerId: string): Promise<Session | null> {
  // The newest attempt, whatever its state: a finished or expired participant
  // must still be able to see their own result.
  const { data } = await db
    .from('game_sessions')
    .select('*')
    .eq('player_id', playerId)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as Session | null) ?? null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return fail(req, 'METHOD', 'Use POST.', {}, 405);

  const db = admin();
  const body = await readBody(req);
  const action = String(body.action ?? '');

  try {
    const set = await settings(db);

    /* ------------------------------------------------ open, unauthenticated */
    if (action === 'status') {
      return ok(req, statusPayload(set));
    }

    if (action === 'leaderboard') {
      await db.rpc('admin_expire_overdue_sessions');
      const { data } = await db
        .from('leaderboard')
        .select('rank, display_name, status, completed_at, total_seconds, total_hints_used, within_limit, current_stage, started_at')
        .order('rank', { ascending: true, nullsFirst: false })
        .order('current_stage', { ascending: false })
        .limit(300);
      const rows = (data ?? []) as Record<string, unknown>[];
      return ok(req, {
        updatedAt: nowIso(),
        totalTeams: rows.length,
        finishedTeams: rows.filter((r) => r.status === 'completed').length,
        rows: rows.map((r) => ({
          rank: r.rank as number | null,
          team: r.display_name as string,
          stage: r.current_stage as number,
          totalSeconds: r.total_seconds as number | null,
          hintsUsed: r.total_hints_used as number,
          finished: r.status === 'completed',
          withinLimit: r.within_limit as boolean,
          finishedAt: r.completed_at as string | null,
          status: r.status as string,
        })),
        status: statusPayload(set),
      });
    }

    /* --------------------------------------------------- everything else: JWT */
    const user = await callerUser(req);
    if (!user) return fail(req, 'AUTH', 'Your session has expired. Sign in again to carry on.');

    if (action === 'register') {
      const { player, error } = await resolvePlayer(db, user.id, body.displayName);
      if (!player) {
        const dup = String((error as { message?: string } | undefined)?.message ?? '').includes('players_display_name_key');
        return fail(
          req,
          dup ? 'NAME_TAKEN' : 'BAD_NAME',
          dup
            ? 'Another team has already taken that name. Pick a different one.'
            : 'Give your team a name of at least two characters.',
        );
      }
      return ok(req, { state: await buildState(db, player, await activeSession(db, player.id), set), status: statusPayload(set) });
    }

    const { player } = await resolvePlayer(db, user.id);
    if (!player) return fail(req, 'NO_PLAYER', 'You have not registered a team name yet.', { needsRegistration: true });

    let session = await activeSession(db, player.id);
    if (session) session = await settle(db, session);

    const state = () => buildState(db, player, session, set);

    /* ------------------------------------------------------------------- me */
    if (action === 'me') {
      return ok(req, { state: await state(), status: statusPayload(set) });
    }

    /* ---------------------------------------------------------------- start */
    if (action === 'start') {
      if (set.mode !== 'LIVE') {
        return fail(req, set.mode === 'PAUSED' ? 'PAUSED' : 'ENDED', set.mode === 'PAUSED'
          ? 'The competition is paused. It will reopen shortly.'
          : 'The competition has closed. The leaderboard is final.');
      }
      // Starting is idempotent: an existing attempt is returned untouched, so a
      // refresh, a second tab or a retried request cannot open a fresh hour.
      if (session) {
        return ok(req, { state: await state(), status: statusPayload(set), alreadyStarted: true });
      }
      const started = new Date();
      const deadline = new Date(started.getTime() + set.duration_seconds * 1000);
      const { data: created, error } = await db
        .from('game_sessions')
        .insert({
          player_id: player.id,
          started_at: started.toISOString(),
          deadline_at: deadline.toISOString(),
          current_stage: 1,
        })
        .select('*')
        .single();
      if (error || !created) {
        // Lost a race with another tab: whoever won, return their session.
        session = await activeSession(db, player.id);
        if (!session) return fail(req, 'START_FAILED', 'Your competition could not be opened. Try again in a moment.');
      } else {
        session = created as Session;
        await db.from('stage_progress').insert({ session_id: session.id, stage_number: 1 });
        await db.from('players').update({ participant_status: 'playing' }).eq('id', player.id);
        await audit(db, user.id, 'session.start', session.id, { player: player.display_name, deadlineAt: session.deadline_at });
      }
      return ok(req, { state: await state(), status: statusPayload(set) });
    }

    if (!session) return fail(req, 'NOT_STARTED', 'Your competition has not been started yet.', { needsStart: true, state: await state() });

    await db.from('game_sessions').update({ last_activity_at: new Date().toISOString() }).eq('id', session.id);

    /* ---------------------------------------------------------------- stage */
    if (action === 'stage') {
      const stage = Number(body.stage);
      const current = await state();
      if (!current.unlocked.includes(stage)) {
        return fail(req, 'LOCKED', 'This door is still locked. Finish what came before it.', { state: current });
      }
      let content: unknown;
      if (stage === 1) content = PUZZLES[1];
      // The recording only reaches a participant who has crossed the bridge,
      // and only as a URL that stops working in a couple of hours.
      else if (stage === 2 || stage === 3) content = { ...(PUZZLES[2] as object), videoUrl: await recordingUrl(db) };
      else if (stage === 4) {
        content = {
          pathLength: SPEAKER_PATH.length,
          // The click path is never sent. The website posts its four clicks and
          // is told yes or no, so there is nothing in the response to read off.
          card: current.solved['4'] ? PUZZLES[4] : null,
        };
      } else content = PUZZLES[5];
      return ok(req, { stage, content, state: current, status: statusPayload(set) });
    }

    /* -------------------------------------------------------- revealCurator */
    if (action === 'revealCurator') {
      const current = await state();
      if (!current.unlocked.includes(4)) return fail(req, 'LOCKED', 'This door is still locked.');
      if (session.status !== 'active' && !current.solved['4']) {
        return fail(req, 'EXPIRED', 'Your hour is over. The archive is closed to you now.', { state: current });
      }
      const path = Array.isArray(body.path) ? (body.path as unknown[]).map(String) : [];
      const matched = path.length === SPEAKER_PATH.length && path.every((p, i) => p === SPEAKER_PATH[i]);
      if (!matched) return fail(req, 'WRONG_PATH', 'Not the way I walked it.');
      return ok(req, { card: PUZZLES[4] });
    }

    /* ---------------------------------------------------------- requestHint */
    if (action === 'requestHint') {
      const current = await state();
      if (session.status !== 'active') {
        return fail(req, 'EXPIRED', 'Your hour is over, so there is nothing left to hint at.', { state: current });
      }
      const stage = Number(body.stage);
      if (!current.unlocked.includes(stage)) return fail(req, 'LOCKED', 'Ask about a stage you have reached.');
      if (current.hints.pending > 0) {
        return fail(req, 'HINT_PENDING', 'You already have a request with the organisers. Wait for their reply before asking again.', { state: current });
      }
      if (current.hints.remaining <= 0) {
        return fail(req, 'NO_HINTS', `You have used all ${set.hint_allowance} of your hints for this competition. There are no more.`, { state: current });
      }
      const { data } = await db.rpc('admin_open_hint_request', {
        p_session: session.id,
        p_player: player.id,
        p_stage: stage,
        p_allowance: set.hint_allowance,
      });
      const rows = (data ?? []) as { request_id: string }[];
      if (!rows.length) {
        // The atomic check refused it: either a request slipped in from another
        // tab, or the allowance ran out between the read above and this call.
        return fail(req, 'HINT_REFUSED', 'That request could not be opened. Check your remaining hints and try again.', { state: await state() });
      }
      await audit(db, user.id, 'hint.request', rows[0].request_id, { player: player.display_name, stage });
      return ok(req, { requestId: rows[0].request_id, state: await state() });
    }

    /* --------------------------------------------------------------- submit */
    if (action === 'submit') {
      const stage = Number(body.stage);
      if (!ANSWER_STAGES.includes(stage)) return fail(req, 'BAD_STAGE', 'There is no such door.');

      const answerRaw = String(body.answer ?? '').slice(0, 200);
      const n = normalise(answerRaw);
      const requestId = typeof body.requestId === 'string' && /^[0-9a-f-]{36}$/i.test(body.requestId) ? body.requestId : null;

      // A retried request carries the same requestId, so the original verdict
      // is replayed instead of a second attempt being counted.
      if (requestId) {
        const { data: prior } = await db
          .from('answer_submissions')
          .select('is_correct, stage_number')
          .eq('session_id', session.id)
          .eq('request_id', requestId)
          .maybeSingle();
        if (prior) {
          const p = prior as { is_correct: boolean; stage_number: number };
          const current = await state();
          return ok(req, {
            correct: p.is_correct,
            repeat: true,
            message: p.is_correct ? SUCCESS[p.stage_number] : ['I have that answer already.'],
            next: p.is_correct ? STAGE_NEXT[p.stage_number] : undefined,
            state: current,
            finish: current.finish,
          });
        }
      }

      const log = (isCorrect: boolean, outcome: string, time?: number) =>
        db.from('answer_submissions').insert({
          session_id: session!.id,
          stage_number: stage,
          is_correct: isCorrect,
          answer_text: answerRaw || null,
          answer_time: time != null && isFinite(time) ? time : null,
          outcome,
          request_id: requestId,
        });

      if (set.mode !== 'LIVE') {
        await log(false, 'paused');
        return fail(req, set.mode === 'PAUSED' ? 'PAUSED' : 'ENDED', set.mode === 'PAUSED'
          ? 'The competition is paused. Hold on to your answer.'
          : 'The competition has closed.', { state: await state() });
      }

      // THE DEADLINE. Checked against the database's own clock, on every single
      // submission, before anything is validated.
      if (session.status !== 'active') {
        await log(false, 'expired');
        return fail(req, 'TIME_EXPIRED', session.status === 'completed'
          ? 'You have already finished. There is nothing left to submit.'
          : 'Your hour is over. Your progress has been saved exactly as it stood.', { state: await state() });
      }

      const { data: allowed } = await db.rpc('admin_bump_throttle', { p_session: session.id, p_limit: SUBMIT_PER_10S });
      if (allowed === false) {
        await log(false, 'rate_limited');
        return fail(req, 'TOO_FAST', 'That is a lot of answers at once. Wait a few seconds and send it again.', { state: await state() });
      }

      if (!n) return fail(req, 'EMPTY', 'Say something. I am listening.');

      const current = await state();
      const requires = STAGE_REQUIRES[stage];
      if (requires && !current.solved[String(requires)]) {
        await log(false, 'locked');
        return fail(req, 'LOCKED', 'You skipped a door. Go back.', { state: current });
      }
      if (current.solved[String(stage)]) {
        await log(true, 'repeat');
        return ok(req, {
          correct: true,
          repeat: true,
          message: SUCCESS[stage],
          next: STAGE_NEXT[stage],
          state: current,
          finish: current.finish,
        });
      }

      /* ------------------------------------------------- the four key stages */
      if (stage !== 5) {
        const correct = STAGE_ANSWERS[stage].includes(n);
        // Neither of these is read before the reply, and neither gates it, so
        // they go together rather than one after the other.
        await Promise.all([
          log(correct, 'checked'),
          db.rpc('admin_increment_stage_attempts', { p_session: session.id, p_stage: stage }),
        ]);
        if (!correct) return ok(req, { correct: false, message: [wrongReply(stage, n)], state: current });

        const { data: done } = await db.rpc('admin_complete_stage', { p_session: session.id, p_stage: stage });
        const rows = (done ?? []) as { solved_at: string }[];
        if (!rows.length) {
          // Another request got there first. Not an error: the same solve.
          const after = await state();
          return ok(req, { correct: true, repeat: true, message: SUCCESS[stage], next: STAGE_NEXT[stage], state: after, finish: after.finish });
        }

        // Open the stages this solve unlocks, and move the session marker.
        const after = await state();
        const nextStage = stageFromSolved(after.solved);
        const unlocks = after.unlocked.filter((x) => x <= 5).map((s) => ({ session_id: session!.id, stage_number: s }));

        // One upsert for every stage this opens rather than one per stage, and
        // the rest of the bookkeeping in parallel: a participant waiting on a
        // "correct" is the slowest thing in the game, and none of these writes
        // is read before the answer goes back.
        await Promise.all([
          db.from('stage_progress').upsert(unlocks, { onConflict: 'session_id,stage_number', ignoreDuplicates: true }),
          db.from('game_sessions').update({ current_stage: nextStage }).eq('id', session.id),
          // Stage 2 is the recording: there is nothing to submit for it, and it
          // is finished the moment its message is decoded. Closing it here keeps
          // the organiser's stage-by-stage view honest rather than leaving a row
          // that is permanently "open".
          stage === 3
            ? db.rpc('admin_complete_stage', { p_session: session.id, p_stage: 2 })
            : Promise.resolve(),
          audit(db, user.id, 'stage.solved', session.id, { player: player.display_name, stage, at: rows[0].solved_at }),
        ]);

        // `after` was read after the solve landed, so the only thing in it that
        // the writes above changed is the stage marker. Patching that is exact,
        // and saves re-reading the session and rebuilding the whole state.
        const final = after.competition
          ? { ...after, competition: { ...after.competition, currentStage: nextStage } }
          : after;
        return ok(req, { correct: true, message: SUCCESS[stage], next: STAGE_NEXT[stage], solvedAt: rows[0].solved_at, state: final });
      }

      /* ---------------------------------------------------------- the finale */
      const secs = parseTimecode(body.time);
      if (isNaN(secs)) {
        await log(false, 'invalid_time');
        return fail(req, 'BAD_TIME', 'Give me the moment as minutes and seconds, for example 0:42. This did not cost you an attempt.', { state: current });
      }
      if (session.final_tries >= set.final_max_tries) {
        await log(false, 'no_tries');
        return fail(req, 'NO_TRIES', `You have used all ${set.final_max_tries} attempts. The idea stays with me.`, { state: current });
      }

      const { data: tried } = await db
        .from('game_sessions')
        .update({ final_tries: session.final_tries + 1 })
        .eq('id', session.id)
        .eq('final_tries', session.final_tries)
        .select('final_tries')
        .maybeSingle();
      if (!tried) {
        // Someone else incremented it between the read and the write.
        session = await activeSession(db, player.id);
        return fail(req, 'RETRY', 'Two answers arrived at once. Send that one again.', { state: await buildState(db, player, session, set) });
      }
      session = { ...session, final_tries: (tried as { final_tries: number }).final_tries };

      const wordRight = STAGE_ANSWERS[5].includes(n);
      const momentRight = Math.abs(secs - FINAL_SECONDS) <= FINAL_TOLERANCE_SECONDS;
      const correct = wordRight && momentRight;
      await log(correct, 'checked', secs);

      if (!correct) {
        const after = await buildState(db, player, session, set);
        const reply = wordRight
          ? 'Right word, wrong moment. Show me you did not guess.'
          : wrongReply(5, n);
        const left = after.finalTriesLeft;
        const tail = left === 1 ? 'One attempt left.' : `${left} attempts left.`;
        return ok(req, { correct: false, state: after, message: [reply, tail] });
      }

      const { data: finished } = await db.rpc('admin_complete_stage', { p_session: session.id, p_stage: 5 });
      const finishRows = (finished ?? []) as { solved_at: string }[];
      if (finishRows.length) {
        await db
          .from('game_sessions')
          .update({
            status: 'completed',
            completed_at: finishRows[0].solved_at,
            current_stage: 6,
            final_word: n,
          })
          .eq('id', session.id)
          .eq('status', 'active');
        await db.from('players').update({ participant_status: 'completed' }).eq('id', player.id);
        await audit(db, user.id, 'session.completed', session.id, { player: player.display_name, at: finishRows[0].solved_at });
      }
      session = await activeSession(db, player.id);
      const after = await buildState(db, player, session, set);
      return ok(req, { correct: true, message: SUCCESS[5], finish: after.finish, state: after });
    }

    return fail(req, 'UNKNOWN_ACTION', 'Unknown action.');
  } catch (e) {
    console.error('game function error', action, e);
    return fail(req, 'SERVER', 'Something went wrong at our end. Your progress is safe — try that again.', {}, 200);
  }
});
