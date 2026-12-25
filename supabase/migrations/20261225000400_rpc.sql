-- Small server-side primitives the Edge Functions lean on for atomicity.
--
-- They live in `public` because that is the only schema PostgREST exposes, but
-- EXECUTE is revoked from anon and authenticated, so the service role used by
-- the Edge Functions is the only caller. Nothing here widens what a browser can
-- do.

-- Counts a submission against a ten-second bucket and says whether it is
-- allowed. One statement, so two simultaneous submissions cannot both pass a
-- limit that only has room for one.
create or replace function public.admin_bump_throttle(p_session uuid, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bucket timestamptz := date_trunc('minute', now())
    + make_interval(secs => floor(extract(second from now()) / 10) * 10);
  v_hits smallint;
begin
  insert into public.submission_throttle as t (session_id, bucket, hits)
  values (p_session, v_bucket, 1)
  on conflict (session_id, bucket) do update set hits = t.hits + 1
  returning t.hits into v_hits;

  -- Keep the ledger small: a session's older buckets are of no further use.
  delete from public.submission_throttle
  where session_id = p_session and bucket < now() - interval '2 minutes';

  return v_hits <= p_limit;
end;
$$;

revoke execute on function public.admin_bump_throttle(uuid, integer) from public, anon, authenticated;
grant execute on function public.admin_bump_throttle(uuid, integer) to service_role;

-- Flips every active session whose deadline has passed to 'expired'. Called
-- opportunistically by both Edge Functions, so an abandoned attempt still lands
-- in the record as TIME EXPIRED rather than sitting 'active' for ever.
create or replace function public.admin_expire_overdue_sessions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with closed as (
    update public.game_sessions
    set status = 'expired', expired_at = now()
    where status = 'active' and deadline_at <= now()
    returning id, player_id
  ), touched as (
    update public.players p
    set participant_status = 'expired'
    from closed c
    where p.id = c.player_id and p.participant_status = 'playing'
    returning p.id
  )
  select count(*)::integer into v_count from closed;
  return v_count;
end;
$$;

revoke execute on function public.admin_expire_overdue_sessions() from public, anon, authenticated;
grant execute on function public.admin_expire_overdue_sessions() to service_role;

-- Atomically marks a stage solved, exactly once. Returns a row only on the
-- transition; a second call for the same stage returns nothing, which is how a
-- double submission becomes a harmless "you have already done this".
create or replace function public.admin_complete_stage(p_session uuid, p_stage smallint)
returns table (solved_at timestamptz, took_seconds integer)
language sql
security definer
set search_path = ''
as $$
  update public.stage_progress sp
  set status = 'completed',
      completed_at = now(),
      completion_duration = greatest(0, (extract(epoch from (now() - sp.unlocked_at)))::integer)
  where sp.session_id = p_session
    and sp.stage_number = p_stage
    and sp.status <> 'completed'
  returning sp.completed_at, sp.completion_duration;
$$;

revoke execute on function public.admin_complete_stage(uuid, smallint) from public, anon, authenticated;
grant execute on function public.admin_complete_stage(uuid, smallint) to service_role;

-- Counts a hint request against the allowance and opens it, atomically.
-- Returns the new request row, or nothing when the participant has no
-- allowance left or already has one waiting. Doing the check and the insert in
-- one statement is what stops two tabs from both getting a fourth hint.
create or replace function public.admin_open_hint_request(
  p_session uuid,
  p_player uuid,
  p_stage smallint,
  p_allowance integer
)
returns table (request_id uuid, opened_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_used integer;
  v_pending integer;
begin
  -- Lock the session row so the count below cannot be read twice at once.
  perform 1 from public.game_sessions where id = p_session for update;

  select
    count(*) filter (where status = 'sent'),
    count(*) filter (where status = 'pending')
  into v_used, v_pending
  from public.hint_requests
  where session_id = p_session;

  if v_pending > 0 or (v_used + v_pending) >= p_allowance then
    return;
  end if;

  return query
  insert into public.hint_requests (session_id, player_id, stage_number)
  values (p_session, p_player, p_stage)
  returning id, requested_at;
end;
$$;

revoke execute on function public.admin_open_hint_request(uuid, uuid, smallint, integer) from public, anon, authenticated;
grant execute on function public.admin_open_hint_request(uuid, uuid, smallint, integer) to service_role;

-- Counts an attempt against a stage. Separate from the submissions log so the
-- organiser's "attempts on this stage" figure survives log pruning, and so the
-- increment is a single atomic statement rather than a read and a write.
create or replace function public.admin_increment_stage_attempts(p_session uuid, p_stage smallint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.stage_progress
  set attempts_count = attempts_count + 1
  where session_id = p_session and stage_number = p_stage;
$$;

revoke execute on function public.admin_increment_stage_attempts(uuid, smallint) from public, anon, authenticated;
grant execute on function public.admin_increment_stage_attempts(uuid, smallint) to service_role;
