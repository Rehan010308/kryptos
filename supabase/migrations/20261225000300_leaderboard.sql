-- The leaderboard, and the realtime publication.
--
-- The ranking is computed here, in the database, from columns only the service
-- role can write. Nothing a participant sends is an input to it.
--
-- Order of precedence, exactly as the event rules state it:
--   1. finished inside the time limit, ahead of everybody who did not
--   2. lowest total completion time
--   3. fewer hints used
--   4. earlier server-recorded completion stamp
-- Participants who did not finish are ranked null and listed separately.

create or replace view public.session_results
with (security_invoker = false) as
select
  s.id                as session_id,
  p.id                as player_id,
  p.display_name,
  s.status,
  s.started_at,
  s.deadline_at,
  s.completed_at,
  s.current_stage,
  s.total_hints_used,
  -- The hour the participant was actually given, before any organiser grant.
  (s.deadline_at - make_interval(secs => s.extra_seconds)) as base_deadline_at,
  s.extra_seconds,
  case
    when s.completed_at is null then null
    else (extract(epoch from (s.completed_at - s.started_at)))::integer
  end as total_seconds,
  (
    s.completed_at is not null
    and s.completed_at <= (s.deadline_at - make_interval(secs => s.extra_seconds))
  ) as within_limit,
  s.last_activity_at
from public.game_sessions s
join public.players p on p.id = s.player_id;

comment on view public.session_results is 'Flattened session facts. Derived only from service-role-written columns.';

create or replace view public.leaderboard
with (security_invoker = false) as
select
  case
    when r.completed_at is not null then
      rank() over (
        partition by (r.completed_at is not null)
        order by
          (not r.within_limit),
          r.total_seconds,
          r.total_hints_used,
          r.completed_at
      )
  end as rank,
  r.session_id,
  r.display_name,
  r.status,
  r.completed_at,
  r.total_seconds,
  r.total_hints_used,
  r.within_limit,
  r.current_stage,
  r.started_at
from public.session_results r;

comment on view public.leaderboard is 'Public standings. Finishers ranked; everyone else carries a null rank.';

grant select on public.leaderboard to anon, authenticated;
-- session_results is the organiser-facing detail behind the view, and is read
-- only by the Edge Functions. No role but service_role gets it.
revoke all on public.session_results from anon, authenticated;

-- ------------------------------------------------------------- realtime
-- Realtime applies RLS to postgres_changes, so a participant subscribed to
-- hint_requests receives their own rows and nobody else's, and an organiser
-- receives all of them. That is the whole delivery mechanism for a hint.

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end
$$;

alter publication supabase_realtime add table public.hint_requests;
alter publication supabase_realtime add table public.game_sessions;
alter publication supabase_realtime add table public.stage_progress;

-- Realtime needs the old row to match a policy on UPDATE, which requires the
-- full row image in the WAL.
alter table public.hint_requests  replica identity full;
alter table public.game_sessions  replica identity full;
alter table public.stage_progress replica identity full;
