-- ---------------------------------------------------------------------------
-- CREATING AND REMOVING ORGANISERS
--
-- Run these in the Supabase SQL editor (left sidebar -> SQL Editor -> New
-- query). There is deliberately no way to do any of this from the website:
-- organiser rights exist only as a row in organizer_roles, and that row can
-- only be written by somebody who can already open the Supabase dashboard.
--
-- The order is always: the person signs up on the site like anybody else, and
-- THEN you promote their account here.
-- ---------------------------------------------------------------------------


-- 1. MAKE SOMEBODY AN ORGANISER ---------------------------------------------
-- Replace the email address with theirs. They must have signed up already.
-- 'admin' and 'organizer' both open the control room; the label is for your
-- own records.

insert into public.organizer_roles (user_id, role, label)
select id, 'admin', 'Hunt lead'
from auth.users
where email = 'you@example.com'
on conflict (user_id) do update
  set role = excluded.role,
      label = excluded.label;

-- Did it work? This should return one row.
select u.email, r.role, r.label, r.created_at
from public.organizer_roles r
join auth.users u on u.id = r.user_id
order by r.created_at;


-- 2. A SECOND ORGANISER FOR THE HINT DESK -----------------------------------
-- The person who will actually be answering hint requests during the event.

-- insert into public.organizer_roles (user_id, role, label)
-- select id, 'organizer', 'Hint desk'
-- from auth.users
-- where email = 'colleague@example.com'
-- on conflict (user_id) do nothing;


-- 3. REMOVE AN ORGANISER ----------------------------------------------------
-- Their account still exists and can still play; it just cannot open the
-- control room any more.

-- delete from public.organizer_roles
-- where user_id = (select id from auth.users where email = 'former@example.com');


-- 4. EVENT SETTINGS ---------------------------------------------------------
-- Everything here can also be changed from the control room's Event controls
-- tab. duration_seconds is the competition length and is 3600 in production.

-- select * from public.event_settings;

-- update public.event_settings set event_code = 'CRESCENT' where id = true;
-- update public.event_settings set mode = 'PAUSED' where id = true;   -- or LIVE / ENDED


-- 5. BEFORE THE REAL EVENT: CLEAR THE REHEARSAL --------------------------
-- The control room does this without the SQL editor: Leaderboard -> Clear the
-- leaderboard -> Clear the board, typing the event code to confirm. That route
-- keeps the audit log and the participants' accounts, and is the one to use
-- during an event. Use the block below when you want the harder wipe: the audit
-- log and the accounts themselves go too, which frees those email addresses to
-- register again.
--
-- Deletes every participant, attempt, answer and hint request, and resets the
-- audit log. The schema, the organiser roster and the event settings survive.
--
-- THIS CANNOT BE UNDONE. Only run it on a project you mean to wipe, and never
-- while an event is in progress. Uncomment the whole block to use it.

-- begin;
--   delete from public.audit_logs;
--   delete from public.submission_throttle;
--   delete from public.hint_requests;
--   delete from public.answer_submissions;
--   delete from public.stage_progress;
--   delete from public.game_sessions;
--   delete from public.players;
--   -- The accounts themselves. Leaving them would block those email addresses
--   -- from registering again. Organisers are kept.
--   delete from auth.users u
--   where not exists (select 1 from public.organizer_roles r where r.user_id = u.id);
-- commit;


-- 6. A QUICK LOOK AT THE EVENT ----------------------------------------------
-- Handy during the event if you would rather read SQL than the dashboard.

-- select display_name, status, current_stage, total_hints_used,
--        started_at, deadline_at, completed_at, total_seconds, within_limit
-- from public.session_results
-- order by completed_at nulls last, current_stage desc;

-- select * from public.leaderboard order by rank nulls last;

-- select h.status, count(*) from public.hint_requests h group by h.status;
