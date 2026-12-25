-- Row Level Security.
--
-- The shape of it: participants may READ their own rows and nothing else, and
-- may write nothing anywhere. Every write in the game goes through an Edge
-- Function holding the service role, which is the only way a completion stamp,
-- a stage unlock or a hint allowance can change.
--
-- Organisers are identified by a row in organizer_roles, checked server-side
-- through a SECURITY DEFINER function so the check itself cannot be subverted
-- by RLS on that table.

-- ------------------------------------------------------- identity helpers

-- Is the caller an organiser? Reads organizer_roles with the definer's rights,
-- so an organiser does not need a policy on that table to be recognised.
create or replace function private.is_organizer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizer_roles r
    where r.user_id = (select auth.uid())
  );
$$;

revoke execute on function private.is_organizer() from public;
grant execute on function private.is_organizer() to authenticated, service_role;

-- The player row belonging to the caller, or null. Used by participant
-- policies so they never need a join the planner has to re-check per row.
create or replace function private.my_player_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.players p
  where p.auth_user_id = (select auth.uid())
  limit 1;
$$;

revoke execute on function private.my_player_id() from public;
grant execute on function private.my_player_id() to authenticated, service_role;

-- -------------------------------------------------------------- enable RLS

alter table public.players             enable row level security;
alter table public.game_sessions       enable row level security;
alter table public.stage_progress      enable row level security;
alter table public.answer_submissions  enable row level security;
alter table public.hint_requests       enable row level security;
alter table public.organizer_roles     enable row level security;
alter table public.audit_logs          enable row level security;
alter table public.event_settings      enable row level security;
alter table public.submission_throttle enable row level security;

-- Force it for table owners too, so a future owner-privileged connection does
-- not quietly sidestep the policies. The service role is explicitly exempt
-- (BYPASSRLS), which is how the Edge Functions still work.
alter table public.players             force row level security;
alter table public.game_sessions       force row level security;
alter table public.stage_progress      force row level security;
alter table public.answer_submissions  force row level security;
alter table public.hint_requests       force row level security;
alter table public.organizer_roles     force row level security;
alter table public.audit_logs          force row level security;
alter table public.submission_throttle force row level security;

-- ----------------------------------------------------------------- players

create policy players_read_own on public.players
  for select to authenticated
  using (auth_user_id = (select auth.uid()));

create policy players_read_all_organizer on public.players
  for select to authenticated
  using ((select private.is_organizer()));

-- ----------------------------------------------------------- game_sessions

create policy game_sessions_read_own on public.game_sessions
  for select to authenticated
  using (player_id = (select private.my_player_id()));

create policy game_sessions_read_all_organizer on public.game_sessions
  for select to authenticated
  using ((select private.is_organizer()));

-- ---------------------------------------------------------- stage_progress

create policy stage_progress_read_own on public.stage_progress
  for select to authenticated
  using (
    exists (
      select 1 from public.game_sessions s
      where s.id = stage_progress.session_id
        and s.player_id = (select private.my_player_id())
    )
  );

create policy stage_progress_read_all_organizer on public.stage_progress
  for select to authenticated
  using ((select private.is_organizer()));

-- ------------------------------------------------------ answer_submissions

create policy answer_submissions_read_own on public.answer_submissions
  for select to authenticated
  using (
    exists (
      select 1 from public.game_sessions s
      where s.id = answer_submissions.session_id
        and s.player_id = (select private.my_player_id())
    )
  );

create policy answer_submissions_read_all_organizer on public.answer_submissions
  for select to authenticated
  using ((select private.is_organizer()));

-- ----------------------------------------------------------- hint_requests
-- A participant sees their own requests and, once sent, their own hint text.
-- Nobody else's hint is readable by anybody but an organiser: there is no
-- policy that returns another participant's row.

create policy hint_requests_read_own on public.hint_requests
  for select to authenticated
  using (player_id = (select private.my_player_id()));

create policy hint_requests_read_all_organizer on public.hint_requests
  for select to authenticated
  using ((select private.is_organizer()));

-- --------------------------------------------------------- organizer_roles
-- An organiser may see the roster. A participant gets nothing — not even the
-- knowledge that the table has rows.

create policy organizer_roles_read_organizer on public.organizer_roles
  for select to authenticated
  using ((select private.is_organizer()));

-- --------------------------------------------------------------- audit_logs

create policy audit_logs_read_organizer on public.audit_logs
  for select to authenticated
  using ((select private.is_organizer()));

-- ----------------------------------------------------------- event_settings
-- Readable by anyone, so the landing page can say whether the event is live.
-- Writable by nobody but the service role.

create policy event_settings_read_all on public.event_settings
  for select to anon, authenticated
  using (true);

-- ------------------------------------------------------ submission_throttle
-- Internal bookkeeping. No policies at all: with RLS enabled and no policy,
-- every non-service role sees an empty table and can write nothing.

-- --------------------------------------------------------- table privileges
-- Belt and braces alongside RLS: revoke the write grants PostgREST's roles
-- hold by default, so an unexpected future policy cannot turn into a write.

revoke insert, update, delete on public.players             from anon, authenticated;
revoke insert, update, delete on public.game_sessions       from anon, authenticated;
revoke insert, update, delete on public.stage_progress      from anon, authenticated;
revoke insert, update, delete on public.answer_submissions  from anon, authenticated;
revoke insert, update, delete on public.hint_requests       from anon, authenticated;
revoke insert, update, delete on public.organizer_roles     from anon, authenticated;
revoke insert, update, delete on public.audit_logs          from anon, authenticated;
revoke insert, update, delete on public.event_settings      from anon, authenticated;
revoke all                    on public.submission_throttle from anon, authenticated;
