/**
 * THE ORGANISER BACKEND.
 *
 * Every action here first resolves the caller's JWT and then checks for a row
 * in organizer_roles using the service role. A participant's token reaches this
 * function and is refused by that check; there is no path through it that
 * depends on the dashboard's URL being secret.
 *
 * Anything that changes participant data writes an audit row.
 */
import {
  admin, audit, callerOrganizer, corsHeaders, fail, nowIso, ok, readBody,
} from '../_shared/http.ts';
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const MAX_HINT_LENGTH = 1000;
/** The largest single grant of extra time, in minutes. */
const MAX_OVERRIDE_MINUTES = 120;

type Settings = {
  event_code: string;
  mode: string;
  duration_seconds: number;
  hint_allowance: number;
  final_max_tries: number;
  opened_at: string;
};

async function settings(db: SupabaseClient): Promise<Settings> {
  const { data } = await db.from('event_settings').select('*').eq('id', true).single();
  return data as Settings;
}

/** Builds the participant table in one pass over three queries, not N+1. */
async function participantRows(db: SupabaseClient) {
  const [{ data: results }, { data: hints }] = await Promise.all([
    db.from('session_results').select('*'),
    db.from('hint_requests').select('session_id, status'),
  ]);

  const hintsBySession = new Map<string, { used: number; pending: number }>();
  for (const h of (hints ?? []) as { session_id: string; status: string }[]) {
    const e = hintsBySession.get(h.session_id) ?? { used: 0, pending: 0 };
    if (h.status === 'sent') e.used++;
    if (h.status === 'pending') e.pending++;
    hintsBySession.set(h.session_id, e);
  }

  const rows = ((results ?? []) as Record<string, unknown>[]).map((r) => {
    const h = hintsBySession.get(r.session_id as string) ?? { used: 0, pending: 0 };
    const deadline = Date.parse(r.deadline_at as string);
    return {
      sessionId: r.session_id as string,
      playerId: r.player_id as string,
      name: r.display_name as string,
      status: r.status as string,
      currentStage: r.current_stage as number,
      startedAt: r.started_at as string,
      deadlineAt: r.deadline_at as string,
      completedAt: r.completed_at as string | null,
      totalSeconds: r.total_seconds as number | null,
      withinLimit: r.within_limit as boolean,
      hintsUsed: h.used,
      hintsPending: h.pending,
      extraSeconds: r.extra_seconds as number,
      lastActivityAt: r.last_activity_at as string,
      elapsedSeconds: Math.max(0, Math.round((Date.now() - Date.parse(r.started_at as string)) / 1000)),
      remainingSeconds: r.status === 'active' ? Math.max(0, Math.round((deadline - Date.now()) / 1000)) : 0,
    };
  });

  // Finishers first, in rank order; then everyone still going, furthest on first.
  rows.sort((a, b) => {
    const af = a.status === 'completed', bf = b.status === 'completed';
    if (af !== bf) return af ? -1 : 1;
    if (af && bf) {
      if (a.withinLimit !== b.withinLimit) return a.withinLimit ? -1 : 1;
      if (a.totalSeconds !== b.totalSeconds) return (a.totalSeconds ?? 0) - (b.totalSeconds ?? 0);
      if (a.hintsUsed !== b.hintsUsed) return a.hintsUsed - b.hintsUsed;
      return Date.parse(a.completedAt!) - Date.parse(b.completedAt!);
    }
    if (a.currentStage !== b.currentStage) return b.currentStage - a.currentStage;
    return Date.parse(a.startedAt) - Date.parse(b.startedAt);
  });

  return rows.map((r, i) => ({ ...r, rank: r.status === 'completed' ? i + 1 : null }));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return fail(req, 'METHOD', 'Use POST.', {}, 405);

  const db = admin();
  const body = await readBody(req);
  const action = String(body.action ?? '');

  const who = await callerOrganizer(req, db);
  if (!who) {
    // Deliberately the same answer for "not signed in" and "signed in as a
    // participant": neither is told which it was.
    return fail(req, 'FORBIDDEN', 'This is the organisers’ control room. Your account cannot open it.', {}, 403);
  }

  try {
    // Keep the board honest: close anything whose hour ran out while nobody
    // was looking, before counting anything.
    await db.rpc('admin_expire_overdue_sessions');
    const set = await settings(db);

    /* -------------------------------------------------------------- whoami */
    if (action === 'whoami') {
      return ok(req, { organiser: { id: who.id, email: who.email, role: who.role }, settings: set });
    }

    /* ------------------------------------------------------------ overview */
    if (action === 'overview') {
      const [rows, { count: hintTotal }, { count: hintPending }, { data: recent }] = await Promise.all([
        participantRows(db),
        db.from('hint_requests').select('*', { count: 'exact', head: true }),
        db.from('hint_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
        db.from('answer_submissions')
          .select('id, session_id, stage_number, submitted_at, is_correct, answer_text, outcome')
          .order('submitted_at', { ascending: false })
          .limit(40),
      ]);

      const { count: registered } = await db.from('players').select('*', { count: 'exact', head: true });
      const activeWindow = Date.now() - 10 * 60 * 1000;
      const byStage: Record<string, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      for (const r of rows) {
        if (r.status === 'active') byStage[String(Math.min(5, r.currentStage))]++;
      }

      const names = new Map(rows.map((r) => [r.sessionId, r.name]));
      return ok(req, {
        settings: set,
        status: { state: set.mode === 'PAUSED' ? 'paused' : set.mode === 'ENDED' ? 'ended' : 'live', mode: set.mode, eventName: set.event_code },
        totals: {
          registered: registered ?? 0,
          started: rows.length,
          active: rows.filter((r) => r.status === 'active').length,
          recentlyActive: rows.filter((r) => Date.parse(r.lastActivityAt) >= activeWindow).length,
          completed: rows.filter((r) => r.status === 'completed').length,
          expired: rows.filter((r) => r.status === 'expired').length,
          hintRequests: hintTotal ?? 0,
          hintsPending: hintPending ?? 0,
        },
        byStage,
        recent: ((recent ?? []) as Record<string, unknown>[]).map((r) => ({
          ...r,
          name: names.get(r.session_id as string) ?? '—',
        })),
      });
    }

    /* -------------------------------------------------------- participants */
    if (action === 'participants') {
      return ok(req, { participants: await participantRows(db) });
    }

    /* --------------------------------------------------------- participant */
    if (action === 'participant') {
      const sessionId = String(body.sessionId ?? '');
      const { data: result } = await db.from('session_results').select('*').eq('session_id', sessionId).maybeSingle();
      if (!result) return fail(req, 'NOT_FOUND', 'No such participant.');
      const [{ data: stages }, { data: submissions }, { data: hints }] = await Promise.all([
        db.from('stage_progress').select('*').eq('session_id', sessionId).order('stage_number'),
        db.from('answer_submissions').select('*').eq('session_id', sessionId).order('submitted_at', { ascending: true }),
        db.from('hint_requests').select('*').eq('session_id', sessionId).order('requested_at', { ascending: true }),
      ]);
      const hintRows = (hints ?? []) as { status: string }[];
      return ok(req, {
        participant: result,
        stages: stages ?? [],
        submissions: submissions ?? [],
        hints: hints ?? [],
        hintSummary: {
          allowance: set.hint_allowance,
          used: hintRows.filter((h) => h.status === 'sent').length,
          pending: hintRows.filter((h) => h.status === 'pending').length,
          rejected: hintRows.filter((h) => h.status === 'rejected').length,
        },
      });
    }

    /* ------------------------------------------------------- hint requests */
    if (action === 'hintRequests') {
      const filter = String(body.filter ?? 'all');
      let q = db
        .from('hint_requests')
        .select('id, session_id, player_id, stage_number, requested_at, status, hint_content, responded_at, organizer_id')
        .order('requested_at', { ascending: false })
        .limit(300);
      if (['pending', 'sent', 'rejected'].includes(filter)) q = q.eq('status', filter);
      const { data } = await q;
      const requests = (data ?? []) as Record<string, unknown>[];

      // Decorate with the participant's name and running hint count, so the
      // organiser never has to guess who they are answering.
      const sessionIds = [...new Set(requests.map((r) => r.session_id as string))];
      const { data: results } = sessionIds.length
        ? await db.from('session_results').select('session_id, display_name, current_stage, status, deadline_at').in('session_id', sessionIds)
        : { data: [] };
      const meta = new Map(((results ?? []) as Record<string, unknown>[]).map((r) => [r.session_id as string, r]));
      const usedBySession = new Map<string, number>();
      for (const r of requests) {
        if (r.status === 'sent') usedBySession.set(r.session_id as string, (usedBySession.get(r.session_id as string) ?? 0) + 1);
      }

      return ok(req, {
        allowance: set.hint_allowance,
        requests: requests.map((r) => {
          const m = meta.get(r.session_id as string) as Record<string, unknown> | undefined;
          const used = usedBySession.get(r.session_id as string) ?? 0;
          return {
            id: r.id as string,
            sessionId: r.session_id as string,
            name: (m?.display_name as string) ?? '—',
            stage: r.stage_number as number,
            currentStage: (m?.current_stage as number) ?? null,
            sessionStatus: (m?.status as string) ?? null,
            deadlineAt: (m?.deadline_at as string) ?? null,
            requestedAt: r.requested_at as string,
            status: r.status as string,
            content: r.hint_content as string | null,
            respondedAt: r.responded_at as string | null,
            hintsUsed: used,
            hintsRemaining: Math.max(0, set.hint_allowance - used),
          };
        }),
      });
    }

    /* ------------------------------------------------------------ sendHint */
    if (action === 'sendHint') {
      const id = String(body.requestId ?? '');
      const text = String(body.hint ?? '').trim().slice(0, MAX_HINT_LENGTH);
      if (!text) return fail(req, 'EMPTY_HINT', 'Write the hint before sending it.');

      // The guard against answering the wrong participant twice: the update
      // only lands on a request that is still pending.
      const { data, error } = await db
        .from('hint_requests')
        .update({ status: 'sent', hint_content: text, organizer_id: who.id, responded_at: new Date().toISOString() })
        .eq('id', id)
        .eq('status', 'pending')
        .select('id, session_id, player_id, stage_number')
        .maybeSingle();
      if (error || !data) {
        return fail(req, 'NOT_PENDING', 'That request is no longer waiting — somebody has already answered it. Reload the queue.');
      }
      const row = data as { session_id: string; stage_number: number };

      // The allowance is spent when the hint is delivered, not when it is asked
      // for, so a rejected request costs the participant nothing.
      const { count } = await db
        .from('hint_requests')
        .select('*', { count: 'exact', head: true })
        .eq('session_id', row.session_id)
        .eq('status', 'sent');
      await db.from('game_sessions').update({ total_hints_used: count ?? 0 }).eq('id', row.session_id);

      await audit(db, who.id, 'hint.sent', id, { sessionId: row.session_id, stage: row.stage_number, length: text.length });
      return ok(req, { sent: true, hintsUsed: count ?? 0 });
    }

    /* ---------------------------------------------------------- rejectHint */
    if (action === 'rejectHint') {
      const id = String(body.requestId ?? '');
      const reason = String(body.reason ?? '').trim().slice(0, 200);
      const { data } = await db
        .from('hint_requests')
        .update({ status: 'rejected', organizer_id: who.id, responded_at: new Date().toISOString() })
        .eq('id', id)
        .eq('status', 'pending')
        .select('id, session_id')
        .maybeSingle();
      if (!data) return fail(req, 'NOT_PENDING', 'That request is no longer waiting. Reload the queue.');
      await audit(db, who.id, 'hint.rejected', id, { sessionId: (data as { session_id: string }).session_id, reason });
      return ok(req, { rejected: true });
    }

    /* --------------------------------------------------------- leaderboard */
    if (action === 'leaderboard') {
      const { data } = await db
        .from('leaderboard')
        .select('rank, session_id, display_name, status, completed_at, total_seconds, total_hints_used, within_limit, current_stage, started_at')
        .order('rank', { ascending: true, nullsFirst: false })
        .limit(500);
      return ok(req, { rows: data ?? [], updatedAt: nowIso() });
    }

    /* -------------------------------------------- remove one participant */
    if (action === 'removeParticipant') {
      const sessionId = String(body.sessionId ?? '');
      const deletePlayer = body.deletePlayer === true;
      const reason = String(body.reason ?? '').trim().slice(0, 300);

      const { data, error } = await db.rpc('admin_remove_session', {
        p_session: sessionId,
        p_delete_player: deletePlayer,
      });
      if (error) {
        console.error('admin_remove_session failed', error);
        return fail(req, 'SERVER', 'The removal did not go through. Nothing was deleted. Try again.');
      }
      const result = (data ?? {}) as { removed?: boolean; name?: string; previousStatus?: string };
      if (!result.removed) return fail(req, 'NOT_FOUND', 'No such participant — somebody may have removed them already.');

      await audit(db, who.id, 'participant.removed', sessionId, {
        name: result.name,
        previousStatus: result.previousStatus,
        playerDeleted: deletePlayer,
        reason,
      });
      return ok(req, { removed: true, name: result.name ?? null, playerDeleted: deletePlayer });
    }

    /* -------------------------------------------------- clear everything */
    if (action === 'resetEvent') {
      // Typing the event code is the guard. It is not a password — the caller
      // is already a confirmed organiser — it is there so this cannot happen
      // by a mis-click during an event.
      const confirm = String(body.confirm ?? '').trim().toUpperCase();
      if (confirm !== set.event_code.toUpperCase()) {
        return fail(req, 'BAD_CONFIRM', `Type ${set.event_code} to confirm. Nothing was deleted.`);
      }
      const deletePlayers = body.deletePlayers === true;

      // The function returns what it deleted, which is what goes in the log.
      const { data, error } = await db.rpc('admin_reset_event', { p_delete_players: deletePlayers });
      if (error) {
        console.error('admin_reset_event failed', error);
        return fail(req, 'SERVER', 'The reset did not go through. Nothing was deleted. Try again.');
      }
      const cleared = (data ?? {}) as Record<string, unknown>;

      await audit(db, who.id, 'event.reset', null, { ...cleared, mode: set.mode });
      return ok(req, { cleared });
    }

    /* -------------------------------------------------------- event status */
    if (action === 'setEventMode') {
      const mode = String(body.mode ?? '');
      if (!['LIVE', 'PAUSED', 'ENDED'].includes(mode)) return fail(req, 'BAD_MODE', 'Mode must be LIVE, PAUSED or ENDED.');
      await db.from('event_settings').update({ mode, updated_at: new Date().toISOString() }).eq('id', true);
      await audit(db, who.id, 'event.mode', null, { mode });
      return ok(req, { settings: await settings(db) });
    }

    /* ------------------------------------------------------- time override */
    if (action === 'grantTime') {
      const sessionId = String(body.sessionId ?? '');
      const minutes = Math.round(Number(body.minutes));
      const reason = String(body.reason ?? '').trim().slice(0, 300);
      if (!Number.isFinite(minutes) || minutes <= 0 || minutes > MAX_OVERRIDE_MINUTES) {
        return fail(req, 'BAD_MINUTES', `Grant between 1 and ${MAX_OVERRIDE_MINUTES} minutes.`);
      }
      if (!reason) return fail(req, 'NO_REASON', 'Say why this participant is being given extra time. It goes in the audit log.');

      const { data: before } = await db.from('game_sessions').select('*').eq('id', sessionId).maybeSingle();
      if (!before) return fail(req, 'NOT_FOUND', 'No such participant.');
      const s = before as { status: string; deadline_at: string; extra_seconds: number; completed_at: string | null };
      if (s.status === 'completed') return fail(req, 'ALREADY_DONE', 'That participant has already finished.');

      const add = minutes * 60;
      // An expired attempt is reopened from now, so the grant is the time the
      // organiser actually intended to give rather than time already gone.
      const from = s.status === 'expired' ? Date.now() : Math.max(Date.now(), Date.parse(s.deadline_at));
      const { data: after } = await db
        .from('game_sessions')
        .update({
          deadline_at: new Date(from + add * 1000).toISOString(),
          extra_seconds: s.extra_seconds + add,
          status: 'active',
          expired_at: null,
        })
        .eq('id', sessionId)
        .select('deadline_at, extra_seconds, status')
        .single();
      await db.from('players').update({ participant_status: 'playing' })
        .eq('id', (before as { player_id: string }).player_id)
        .eq('participant_status', 'expired');

      await audit(db, who.id, 'session.time_granted', sessionId, {
        minutes,
        reason,
        previousDeadline: s.deadline_at,
        newDeadline: (after as { deadline_at: string }).deadline_at,
        wasExpired: s.status === 'expired',
      });
      return ok(req, { session: after });
    }

    /* ------------------------------------------------------- test duration */
    if (action === 'setDuration') {
      // Exists so a staging project can run short competitions. Production is
      // 3600; anything that changes it is audited like every other override.
      const seconds = Math.round(Number(body.seconds));
      if (!Number.isFinite(seconds) || seconds < 60 || seconds > 86400) {
        return fail(req, 'BAD_DURATION', 'The competition length must be between 60 and 86400 seconds.');
      }
      await db.from('event_settings').update({ duration_seconds: seconds, updated_at: new Date().toISOString() }).eq('id', true);
      await audit(db, who.id, 'event.duration', null, { seconds, previous: set.duration_seconds });
      return ok(req, { settings: await settings(db) });
    }

    /* ----------------------------------------------------------- audit log */
    if (action === 'auditLogs') {
      const limit = Math.min(500, Math.max(1, Number(body.limit) || 100));
      const { data } = await db
        .from('audit_logs')
        .select('id, actor_id, action, target_id, details, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);
      return ok(req, { rows: data ?? [] });
    }

    return fail(req, 'UNKNOWN_ACTION', 'Unknown action.');
  } catch (e) {
    console.error('organiser function error', action, e);
    return fail(req, 'SERVER', 'Something went wrong at our end. Nothing was changed. Try that again.');
  }
});
