-- Clearing the board.
--
-- Two deliberately destructive primitives, so the organisers can take a test
-- run off the leaderboard during the event and wipe the whole thing clean
-- before it starts. Both are called only by the `organiser` Edge Function,
-- after it has confirmed the caller holds an organiser role, and both leave an
-- audit row behind.
--
-- Deleting a session takes its stage progress, submissions, hint requests and
-- throttle rows with it: every one of those tables references game_sessions
-- with `on delete cascade`. Nothing here touches audit_logs — the record of
-- what was removed has to outlive the removal.

-- Removes one attempt from the record. The player either goes back to
-- 'registered' (their name is kept, they may start again) or is deleted with
-- the attempt, which frees the name for somebody else.
create or replace function public.admin_remove_session(
  p_session uuid,
  p_delete_player boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player uuid;
  v_name   text;
  v_status text;
begin
  select s.player_id, p.display_name, s.status::text
    into v_player, v_name, v_status
  from public.game_sessions s
  join public.players p on p.id = s.player_id
  where s.id = p_session;

  if v_player is null then
    return jsonb_build_object('removed', false);
  end if;

  delete from public.game_sessions where id = p_session;

  if p_delete_player then
    delete from public.players where id = v_player;
  else
    update public.players set participant_status = 'registered' where id = v_player;
  end if;

  return jsonb_build_object(
    'removed', true,
    'playerId', v_player,
    'name', v_name,
    'previousStatus', v_status,
    'playerDeleted', p_delete_player
  );
end;
$$;

revoke execute on function public.admin_remove_session(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_remove_session(uuid, boolean) to service_role;

comment on function public.admin_remove_session(uuid, boolean) is
  'Deletes one attempt (cascading its progress, answers and hints). Organiser-only, via the Edge Function.';

-- Empties the competition. Every attempt goes; the registered names go too
-- when asked. event_settings, organizer_roles and audit_logs are untouched, so
-- the event keeps its mode, its length, its organisers and its history.
create or replace function public.admin_reset_event(p_delete_players boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sessions integer;
  v_stages   integer;
  v_answers  integer;
  v_hints    integer;
  v_players  integer := 0;
begin
  select count(*) into v_sessions from public.game_sessions;
  select count(*) into v_stages   from public.stage_progress;
  select count(*) into v_answers  from public.answer_submissions;
  select count(*) into v_hints    from public.hint_requests;

  -- One delete: the four tables above hang off this one by cascade.
  delete from public.game_sessions;
  -- Cascades already emptied it; this is here so a stray row from an older
  -- schema cannot survive a reset.
  delete from public.submission_throttle;

  if p_delete_players then
    select count(*) into v_players from public.players;
    delete from public.players;
  else
    update public.players set participant_status = 'registered'
    where participant_status <> 'registered';
  end if;

  return jsonb_build_object(
    'sessions', v_sessions,
    'stages', v_stages,
    'answers', v_answers,
    'hints', v_hints,
    'players', v_players,
    'playersDeleted', p_delete_players
  );
end;
$$;

revoke execute on function public.admin_reset_event(boolean) from public, anon, authenticated;
grant execute on function public.admin_reset_event(boolean) to service_role;

comment on function public.admin_reset_event(boolean) is
  'Empties every attempt, and optionally every registration. Keeps event_settings, organizer_roles and audit_logs.';
