-- KRYPTΦS KRYPTOS — competition schema.
--
-- Everything a participant does that matters is written here by an Edge
-- Function running with the service role. Participants hold a normal
-- `authenticated` JWT and are granted SELECT on their own rows only; they have
-- no INSERT/UPDATE/DELETE policy on any table in this file, which is what makes
-- "a player cannot move their own clock" true rather than merely intended.
--
-- Times are all `timestamptz` and all set from `now()` inside the database, so
-- the participant's computer clock never enters the record.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- helpers

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ------------------------------------------------------------- enum types

create type participant_status as enum ('registered', 'playing', 'completed', 'expired', 'disqualified');
create type session_status     as enum ('active', 'completed', 'expired', 'abandoned');
create type stage_status       as enum ('unlocked', 'completed');
create type hint_status        as enum ('pending', 'sent', 'rejected', 'cancelled');
create type organizer_role     as enum ('organizer', 'admin');

-- --------------------------------------------------------- event settings
-- A single row holding the event-wide switches. `duration_seconds` exists so a
-- staging project can run 3-minute competitions for testing; production keeps
-- the 3600 default and the check constraint below refuses anything absurd.

create table public.event_settings (
  id              boolean primary key default true,
  event_code      text        not null default 'KRYPTOS',
  mode            text        not null default 'LIVE',
  duration_seconds integer    not null default 3600,
  hint_allowance  integer     not null default 3,
  final_max_tries integer     not null default 5,
  opened_at       timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint event_settings_singleton check (id),
  constraint event_settings_mode_valid check (mode in ('LIVE', 'PAUSED', 'ENDED')),
  constraint event_settings_duration_sane check (duration_seconds between 60 and 86400),
  constraint event_settings_allowance_sane check (hint_allowance between 0 and 10),
  constraint event_settings_code_shape check (event_code ~ '^[A-Z0-9-]{2,16}$')
);

insert into public.event_settings (id) values (true);

comment on table public.event_settings is 'Singleton of event-wide switches. duration_seconds is 3600 in production.';

-- ----------------------------------------------------------------- players

create table public.players (
  id                 uuid primary key default gen_random_uuid(),
  auth_user_id       uuid unique references auth.users (id) on delete cascade,
  display_name       text not null,
  participant_status participant_status not null default 'registered',
  created_at         timestamptz not null default now(),
  constraint players_display_name_shape check (char_length(btrim(display_name)) between 2 and 40)
);

-- Case-insensitive uniqueness, so two teams cannot both be "Night Shift".
create unique index players_display_name_key on public.players (lower(btrim(display_name)));
create index players_status_idx on public.players (participant_status);

comment on table public.players is 'One row per participant or team. Identity only; no progress.';

-- ----------------------------------------------------------- game sessions

create table public.game_sessions (
  id                uuid primary key default gen_random_uuid(),
  player_id         uuid not null references public.players (id) on delete cascade,
  started_at        timestamptz not null default now(),
  deadline_at       timestamptz not null,
  completed_at      timestamptz,
  expired_at        timestamptz,
  current_stage     smallint not null default 1,
  status            session_status not null default 'active',
  total_hints_used  smallint not null default 0,
  final_tries       smallint not null default 0,
  -- The recovered word, as the participant actually typed it. Written only by
  -- the Edge Function, and only once stage five is accepted.
  final_word        text,
  -- Seconds added by an organiser override, with every grant in audit_logs.
  extra_seconds     integer not null default 0,
  last_activity_at  timestamptz not null default now(),
  constraint game_sessions_stage_range check (current_stage between 1 and 6),
  constraint game_sessions_hints_range check (total_hints_used between 0 and 10),
  constraint game_sessions_tries_range check (final_tries >= 0),
  constraint game_sessions_extra_sane check (extra_seconds between 0 and 86400),
  constraint game_sessions_deadline_after_start check (deadline_at > started_at),
  constraint game_sessions_completed_after_start check (completed_at is null or completed_at >= started_at),
  -- A completed session must carry its finishing stamp, and vice versa.
  constraint game_sessions_completed_consistent check (
    (status = 'completed') = (completed_at is not null)
  )
);

-- One live attempt per player. A player who finished or expired keeps their
-- row; this index simply refuses a second *active* one, which is what stops a
-- refresh or a second tab from opening a fresh hour.
create unique index game_sessions_one_active_per_player
  on public.game_sessions (player_id)
  where status = 'active';

create index game_sessions_player_idx   on public.game_sessions (player_id);
create index game_sessions_status_idx   on public.game_sessions (status);
create index game_sessions_deadline_idx on public.game_sessions (deadline_at) where status = 'active';
-- Supports the leaderboard's primary ordering without a sort.
create index game_sessions_finish_idx
  on public.game_sessions (completed_at)
  where status = 'completed';

comment on column public.game_sessions.deadline_at is 'started_at + event duration (+ any audited override). The only clock that counts.';

-- ---------------------------------------------------------- stage progress

create table public.stage_progress (
  id                  uuid primary key default gen_random_uuid(),
  session_id          uuid not null references public.game_sessions (id) on delete cascade,
  stage_number        smallint not null,
  unlocked_at         timestamptz not null default now(),
  completed_at        timestamptz,
  -- Seconds between unlocking the stage and solving it. Written by the Edge
  -- Function from two database-side timestamps.
  completion_duration integer,
  attempts_count      integer not null default 0,
  status              stage_status not null default 'unlocked',
  constraint stage_progress_stage_range check (stage_number between 1 and 5),
  constraint stage_progress_attempts_sane check (attempts_count >= 0),
  constraint stage_progress_duration_sane check (completion_duration is null or completion_duration >= 0),
  constraint stage_progress_completed_consistent check (
    (status = 'completed') = (completed_at is not null)
  )
);

-- The guard against a double completion: the row is created once per stage and
-- then only ever updated.
create unique index stage_progress_session_stage_key
  on public.stage_progress (session_id, stage_number);

comment on table public.stage_progress is 'One row per stage a session has reached. Unique on (session, stage), so a stage cannot complete twice.';

-- ------------------------------------------------------------ submissions

create table public.answer_submissions (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.game_sessions (id) on delete cascade,
  stage_number smallint not null,
  submitted_at timestamptz not null default now(),
  is_correct   boolean not null,
  -- What the participant typed, normalised, kept for the organiser's timeline.
  -- Capped so a pasted essay cannot bloat the table.
  answer_text  text,
  -- Timestamp field of the stage-five answer, in seconds.
  answer_time  numeric(8, 2),
  outcome      text not null default 'checked',
  -- De-duplicates a retried request so one submission is never counted twice.
  request_id   uuid,
  constraint answer_submissions_stage_range check (stage_number between 1 and 5),
  constraint answer_submissions_answer_len check (answer_text is null or char_length(answer_text) <= 200),
  constraint answer_submissions_outcome_valid check (
    outcome in ('checked', 'repeat', 'locked', 'expired', 'rate_limited', 'invalid_time', 'no_tries', 'paused')
  )
);

create index answer_submissions_session_idx on public.answer_submissions (session_id, submitted_at desc);
create index answer_submissions_stage_idx   on public.answer_submissions (stage_number, is_correct);
create index answer_submissions_recent_idx  on public.answer_submissions (submitted_at desc);
-- Makes the idempotency lookup an index hit rather than a scan.
create unique index answer_submissions_request_key
  on public.answer_submissions (session_id, request_id)
  where request_id is not null;

comment on table public.answer_submissions is 'Every answer checked, right or wrong. Append-only; the organiser timeline reads it.';

-- ---------------------------------------------------------- hint requests

create table public.hint_requests (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references public.game_sessions (id) on delete cascade,
  player_id     uuid not null references public.players (id) on delete cascade,
  stage_number  smallint not null,
  requested_at  timestamptz not null default now(),
  status        hint_status not null default 'pending',
  organizer_id  uuid references auth.users (id) on delete set null,
  hint_content  text,
  responded_at  timestamptz,
  constraint hint_requests_stage_range check (stage_number between 1 and 5),
  constraint hint_requests_content_len check (hint_content is null or char_length(hint_content) <= 1000),
  -- A sent hint must carry text and a moment; a pending one must carry neither.
  constraint hint_requests_sent_has_content check (
    status <> 'sent' or (hint_content is not null and char_length(btrim(hint_content)) > 0 and responded_at is not null)
  ),
  constraint hint_requests_pending_clean check (
    status <> 'pending' or (responded_at is null and organizer_id is null)
  )
);

-- One pending request per session. Opening a second tab and asking again
-- cannot queue up a way around the allowance.
create unique index hint_requests_one_pending_per_session
  on public.hint_requests (session_id)
  where status = 'pending';

create index hint_requests_session_idx on public.hint_requests (session_id, requested_at desc);
create index hint_requests_player_idx  on public.hint_requests (player_id);
-- The organiser's queue: pending first, oldest first.
create index hint_requests_pending_idx on public.hint_requests (requested_at) where status = 'pending';
create index hint_requests_status_idx  on public.hint_requests (status);

comment on table public.hint_requests is 'Hint lifecycle. A hint only exists once an organiser writes it; nothing is automatic.';

-- --------------------------------------------------------- organiser roles

create table public.organizer_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       organizer_role not null default 'organizer',
  label      text,
  created_at timestamptz not null default now(),
  constraint organizer_roles_label_len check (label is null or char_length(label) <= 60)
);

comment on table public.organizer_roles is 'Who may open the control room. Rows are created out of band (SQL editor), never by the app.';

-- -------------------------------------------------------------- audit log

create table public.audit_logs (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references auth.users (id) on delete set null,
  action     text not null,
  target_id  uuid,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint audit_logs_action_len check (char_length(action) between 2 and 60)
);

create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx   on public.audit_logs (actor_id, created_at desc);
create index audit_logs_target_idx  on public.audit_logs (target_id);

comment on table public.audit_logs is 'Every organiser action that changes participant data. Append-only.';

-- ------------------------------------------------------ rate-limit ledger
-- One row per session per second-bucket, so repeated submissions cost an
-- upsert rather than a count over answer_submissions.

create table public.submission_throttle (
  session_id uuid not null references public.game_sessions (id) on delete cascade,
  bucket     timestamptz not null,
  hits       smallint not null default 1,
  primary key (session_id, bucket)
);

comment on table public.submission_throttle is 'Per-session submission counter, bucketed to ten seconds.';
