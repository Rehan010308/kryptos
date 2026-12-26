# Setting up the backend and deploying — from scratch

This is the whole thing, assuming you have never used Supabase before. Follow it
in order. Nothing is skippable, nothing needs a credit card, and the free tier
covers an event of 50–60 participants comfortably.

**Time needed: about 45 minutes**, most of it waiting for things to finish.

Two things to know before you start:

- **Your site keeps working throughout.** Until you add the two repository
  secrets in step 9, every push deploys the open, no-sign-in version that is
  live today. Nothing breaks while you are halfway through.
- **One key must never leave Supabase.** The **secret key** (`sb_secret_...`,
  called `service_role` in older tutorials). It is the only real secret in this
  system. Steps below tell you where the safe keys go; if you ever find yourself
  pasting a key labelled *secret* or *service_role* into this repository or a
  `.env` file, stop.

---

## What you are building

```
   The participant's browser                      Supabase (your project)
   ─────────────────────────                      ───────────────────────

   kryptos (GitHub Pages)   ──  sign in  ───────▶  Auth
   static files only                               │
        │                                          │ a JWT identifying them
        │                                          ▼
        └──  every game action  ──────────────▶  Edge Function: game
             (start, submit, hint, stage)          │
                                                   │ service role
                                                   ▼
   organiser's browser  ────────────────────▶  PostgreSQL
   /organiser               Edge Function:      · players, game_sessions
                            organiser           · stage_progress, hint_requests
                                                · answer_submissions, audit_logs
                                                row level security on all of it
```

The website holds no answers, no deadline and no hint count. It asks the server,
and the server decides. That is the entire security model, and it is why a
participant cannot change their own clock by changing their computer's.

---

## Step 1 — Create a Supabase account and project

1. Go to **https://supabase.com** and click **Start your project**. Sign in with
   GitHub (easiest, since the site already lives there).
2. Click **New project**.
3. Fill in:
   - **Name**: `kryptos` (or your event name)
   - **Database Password**: click **Generate a password** and **save it in your
     password manager**. You will almost certainly never need it, but it cannot
     be recovered, only reset.
   - **Region**: the one closest to where your *participants* are, not to you.
     For participants in India, `South Asia (Mumbai)` (`ap-south-1`). This is
     the single biggest factor in how fast the game feels, and **it cannot be
     changed after the project is created** — a project in the wrong region
     means making a new one.
   - **Pricing plan**: Free.
4. Click **Create new project** and wait. It takes two or three minutes.

> **Do this twice if you can.** Make a second project called `kryptos-staging`
> the same way. Then you can rehearse the whole event — including the
> sixty-participant load test, which leaves sixty finished attempts behind — on
> the staging one, and keep the real leaderboard clean. If you only make one,
> you can still run everything, but run the tidy-up in step 13 before the event.

---

## Step 2 — Find your project URL and keys

In your project, go to **Settings** (the cog, bottom left) → **API Keys**
(older projects: **Settings → API**).

You need two values. Copy them into a scratch note for now:

| What you are looking for | What it looks like | What it is for |
|---|---|---|
| **Project URL** | `https://abcdefgh.supabase.co` | Public. Goes in the website. |
| **Publishable key** | `sb_publishable_…` | Public. Goes in the website. |
| **Secret key** | `sb_secret_…`, hidden behind a *Reveal* button | **Never leaves Supabase.** You will not paste this anywhere. |

> **If the dashboard only shows you "Publishable key" and "Project URL", that is
> correct and you are not missing anything.** Supabase renamed these. Older
> tutorials, including most of the ones you will find by searching, use the old
> names:
>
> | Old name | New name |
> |---|---|
> | `anon` / `public` key | **Publishable key** (`sb_publishable_…`) |
> | `service_role` key | **Secret key** (`sb_secret_…`) |
>
> Wherever this guide or the repository says `SUPABASE_ANON_KEY`, use your
> **publishable key**. The variable keeps its old name so that projects created
> before the rename still work; the value is the same thing either way.

The publishable key being public is not a mistake. It identifies your project to
the auth endpoints and nothing more — every table in this schema has row level
security switched on and no write policy for ordinary accounts, so the key by
itself opens nothing.

You never copy the secret key anywhere. Supabase injects it into the Edge
Functions for you, under whichever naming scheme your project uses, and
`supabase/functions/_shared/http.ts` reads both.

---

## Step 3 — Turn off email confirmation

This matters. With confirmations on, a participant cannot play until they go
and open an email — and on an online event, where they are registering on their
own at whatever moment they sit down, that is a support request you will be
answering all evening.

1. **Authentication** → **Sign In / Providers** (older dashboards: **Providers**).
2. Open **Email**.
3. Turn **Confirm email** **off**.
4. Leave **Enable email provider** **on**.
5. Save.

While you are here, go to **Authentication** → **URL Configuration** and set
**Site URL** to your deployed address:

```
https://rehan010308.github.io/kryptos/
```

---

## Step 4 — Create the database

You have two ways to do this. **Option A is easier**; option B is better if you
expect to change the schema later.

### Option A — paste four files into the SQL editor (no tools to install)

1. **SQL Editor** (left sidebar) → **New query**.
2. Open `supabase/migrations/20261225000100_schema.sql` from this repository,
   copy **all** of it, paste it in, and click **Run**.
3. Repeat, **in this exact order**, as four separate queries:
   - `20261225000100_schema.sql`  ← the tables
   - `20261225000200_rls.sql`     ← the security policies
   - `20261225000300_leaderboard.sql` ← the ranking and realtime
   - `20261225000400_rpc.sql`     ← the atomic operations

Each should finish with `Success. No rows returned`. If one errors, read the
message: the usual cause is running them out of order, since each builds on the
one before.

> Running the first file twice will fail with `type ... already exists`. That is
> harmless and means it already ran. Do not try to "fix" it by deleting things.

### Option B — the Supabase CLI

If you would rather have proper migrations:

```bash
# Install the CLI (one of these)
npm install -g supabase          # any platform
winget install Supabase.CLI      # Windows
brew install supabase/tap/supabase   # macOS

supabase login                   # opens your browser

# The project ref is the "abcdefgh" part of your project URL,
# also shown under Settings -> General.
cd TEDX
supabase link --project-ref abcdefgh

supabase db push                 # applies all four migrations in order
```

### Check it worked

**Table Editor** in the sidebar should now list: `answer_submissions`,
`audit_logs`, `event_settings`, `game_sessions`, `hint_requests`,
`organizer_roles`, `players`, `stage_progress`, `submission_throttle`.

Run this in the SQL editor — it should return nine rows, all with
`rowsecurity = true`:

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

If any row says `false`, the RLS file did not run. Run it again.

---

## Step 5 — Deploy the two Edge Functions

This is the part that needs the CLI; there is no way to do it from the
dashboard. If you used Option A above, install and link the CLI now:

```bash
npm install -g supabase
supabase login
cd TEDX
supabase link --project-ref abcdefgh
```

Then:

```bash
supabase functions deploy game
supabase functions deploy organiser
```

Each takes about thirty seconds. When they finish, **Edge Functions** in the
sidebar lists `game` and `organiser`.

> **You do not set any secrets for these.** Supabase injects `SUPABASE_URL`,
> `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` into every function
> automatically. That is how the functions can write to the database while the
> browser cannot, and why the service-role key never has to be copied anywhere.

### Check it worked

```bash
curl -s -X POST "https://abcdefgh.supabase.co/functions/v1/game" \
  -H "apikey: YOUR_PUBLISHABLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"action":"status"}'
```

You should get something like:

```json
{"ok":true,"state":"live","mode":"LIVE","durationSeconds":3600,"hintAllowance":3,...}
```

`"durationSeconds":3600` is the one-hour competition. If you get
`{"ok":false,"error":"SERVER"}`, open **Edge Functions → game → Logs** and read
the error; it is almost always a migration that did not run.

---

## Step 6 — Optional: put the recording in private storage

Skip this if you want. Without it, the recording ships inside the website as a
static file — which works perfectly, but means the file sits at a fixed, if
unadvertised, address.

With it, the recording is served as a signed URL that expires after two hours
and is only ever handed to a participant who has already crossed the bridge.

1. **Storage** → **New bucket**. Name it `evidence`. Leave **Public bucket**
   **off**. Create.
2. Upload `public/media/curator-recording.mp4` into it.
3. Tell the function where it is:

   ```bash
   supabase secrets set RECORDING_BUCKET=evidence RECORDING_PATH=curator-recording.mp4
   supabase functions deploy game
   ```

Now the Stage 2 response carries a signed URL instead of an empty string, and
the website uses it in place of the bundled copy.

---

## Step 7 — Lock the functions to your site (optional, recommended)

By default the Edge Functions answer any origin. Every request still needs a
valid token, so this is not a hole — but there is no reason to answer anybody
else's page:

```bash
supabase secrets set ALLOWED_ORIGINS=https://rehan010308.github.io
supabase functions deploy game
supabase functions deploy organiser
```

Leave it unset while you are developing locally, or add
`http://localhost:5173` to the list.

---

## Step 8 — Create your organiser account

**Order matters here.** The account has to exist before it can be promoted.

1. Open the deployed site (or run `npm run dev` locally) and go to **/join**.
2. Register with the email address you want to use as an organiser, and a
   password. **You do not need to name a team or press Begin.** Stop after the
   account is created.
3. Back in Supabase: **SQL Editor** → **New query**, and run this with your
   email address substituted in:

   ```sql
   insert into public.organizer_roles (user_id, role, label)
   select id, 'admin', 'Hunt lead'
   from auth.users
   where email = 'you@example.com'
   on conflict (user_id) do update
     set role = excluded.role, label = excluded.label;
   ```

4. Confirm:

   ```sql
   select u.email, r.role, r.label
   from public.organizer_roles r
   join auth.users u on u.id = r.user_id;
   ```

   One row, with your email. If you get none, the email did not match — check
   for a typo, and check the account really was created.

`supabase/organiser.sql` has this plus the statements for adding a second
organiser, removing one, and clearing a rehearsal.

> **There is no organiser sign-up anywhere in the product**, and there never
> will be. The only way to become an organiser is for somebody with access to
> this SQL editor to insert that row. A participant signing in at `/organiser`
> is told plainly that their account cannot open it.

---

## Step 9 — Point the website at your project

1. On GitHub, open your repository → **Settings** → **Secrets and variables** →
   **Actions**.
2. **New repository secret**, twice:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | your Project URL from step 2 |
   | `SUPABASE_ANON_KEY` | your **publishable key** (`sb_publishable_...`) from step 2 |

3. Go to the **Actions** tab → **Deploy to GitHub Pages** → **Run workflow**.

The build log will say **"Building the COMPETITION version"**. If it says
"Building the OPEN version", one of the two secrets is missing or misspelled.

The workflow then checks three things and fails the deploy rather than
publishing a broken event: that the in-browser backend really was dropped, that
the bundle really does call the Edge Functions, and that nothing shaped like a
service key ended up inside it.

### Running it locally against your project

Create `.env.production.local` (it is gitignored):

```
VITE_SUPABASE_URL=https://abcdefgh.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_ROUTER=hash
VITE_BASE=./
```

Then `npm run build && npm run preview`.

---

## Step 10 — Prove it works

Run the conformance suite against your project. This checks every rule the
competition depends on, including the ones only an attacker would try:

```bash
SUPABASE_URL=https://abcdefgh.supabase.co \
SUPABASE_ANON_KEY=your-anon-key \
ORGANISER_EMAIL=you@example.com \
ORGANISER_PASSWORD=your-password \
npm run verify:backend
```

On Windows PowerShell:

```powershell
$env:SUPABASE_URL="https://abcdefgh.supabase.co"
$env:SUPABASE_ANON_KEY="your-anon-key"
$env:ORGANISER_EMAIL="you@example.com"
$env:ORGANISER_PASSWORD="your-password"
npm run verify:backend
```

It checks, among other things, that:

- starting twice does not reset the clock
- stages cannot be skipped, and a stage cannot be solved twice
- a retried submission is counted once, and two simultaneous ones produce one solve
- the fourth hint request is refused, and four at once yield exactly one
- a pending or rejected hint carries no text, and a rejected one costs nothing
- one participant cannot read another's hint or progress, **including by
  querying the tables directly rather than going through the website**
- a participant cannot move their own deadline, fake a stage completion, reset
  their hint count, or make themselves an organiser
- a participant's token is refused by every organiser action
- a time grant requires a reason and lands in the audit log

Add `--expiry` to also test the deadline itself. It shortens the competition to
sixty seconds, waits it out, confirms that submissions close and progress is
kept, then puts the length back:

```bash
npm run verify:backend -- --expiry
```

**Only ever run that on staging**, or before the event on the real project.

---

## Step 10b — A note on Supabase's signup rate limit

Supabase limits `/auth/v1/signup` to **30 requests per five minutes, per IP
address**.

**For an online event where participants register from their own homes, this is
a non-issue** — each household is a different IP, so nobody is sharing a budget
with anybody else.

It matters in exactly two situations:

- **The load test** (step 11), because sixty signups come from your one machine.
  The tool handles this itself: it creates the accounts slowly in a first phase,
  caches them, and only then runs the concurrent gameplay it is actually
  measuring. Nothing for you to configure.
- **Many participants on one network** — a computer lab, or a hall on shared
  wifi. Not your case, but if it ever is: have them register the day before, or
  raise the limit under **Authentication → Rate Limits** in the dashboard.

Sign-*ins* are limited far more generously (150 per five minutes per IP), so
coming back on a second device is never a problem.

---

## Step 11 — Rehearse with sixty people

```bash
SUPABASE_URL=https://abcdefgh.supabase.co \
SUPABASE_ANON_KEY=your-anon-key \
npm run test:load -- --users 60
```

This creates sixty accounts and drives all of them through the complete traffic
pattern at once. It prints p50, p95 and max latency per action, and lists every
error. **Run it on staging**: it leaves sixty finished attempts behind, and on
the real project they would appear on your leaderboard.

What good looks like: every participant completing, p95 under about 600 ms for
the game actions, and no errors. If `auth.signup` is the slow one, that is
Supabase's rate limiting rather than your database — raise `--ramp` to spread
the starts out.

---

## Step 12 — The day before

- [ ] **Event mode is LIVE.** Control room → Event controls.
- [ ] **Competition length is 60 minutes.** Same tab. If it says anything else,
      a test left it short. The control room shows a warning when it is not 60.
- [ ] **Two organiser accounts exist**, and the second person has signed in once
      and seen the dashboard. One person answering hints for sixty participants
      while also running an event is too few.
- [ ] **The rehearsal data is cleared** — control room → **Leaderboard** →
      **Clear the leaderboard** → **Clear the board**, if you tested on the real
      project. It asks you to type the event code first, and offers to delete the
      registered team names along with the attempts; for a clean start before an
      event, leave that ticked. Section 5 of `supabase/organiser.sql` does the
      same thing from the SQL editor and also deletes the participants' accounts.
- [ ] **One complete play-through on the real project**, by a person, on a phone.
- [ ] **The participants know the URL** and that they need an email address and
      a password. For an online event, send this in advance — the single most
      common thing to go wrong on the night is somebody discovering at the start
      that they need to make an account first, and spending five of their sixty
      minutes on it.
- [ ] **Tell them the clock starts when they press Begin**, not when the event
      starts. Otherwise somebody will open the page early, press it to see what
      happens, and burn their hour reading the case file.
- [ ] **Agree how participants reach you** — the control room shows you hint
      requests, but it has no chat. Whatever channel you are running the event
      on needs to be the one they ask on.

---

## Step 13 — During the event

Open **/organiser** and sign in. Leave the **Hints** tab up: a new request
appears there within a second, the tab title carries the waiting count, and
there is a banner on every other tab while anything is pending.

To answer a hint: read who it is and which stage they are on, write the hint in
the box, press **Send hint**, and confirm. Only that participant will see it.
**Reject** instead if the request is a fishing expedition — a rejection costs
them nothing.

If something goes wrong that was not a participant's fault — their connection
dropped, a power cut at their end — use **Event controls → Authorised time
override**. It needs a reason,
which goes into the audit log, and the leaderboard still records whether they
finished inside their original hour.

If something goes wrong for *everybody*, set the event to **PAUSED**. That
refuses new answers immediately. Note that it does **not** stop the clocks that
are already running, so follow it with time grants once you are live again.

To take an entry off the board — a test run somebody left behind, a false start,
a duplicate — press the bin icon beside their row on **Participants** or
**Leaderboard**. It deletes the attempt and everything recorded under it, asks
whether to free their team name as well, and writes the removal to the audit log.
Removing the attempt but keeping the name lets that person start a fresh hour;
that is the right choice for a false start. There is no undo, so export the
results from the **Leaderboard** tab first if the event is already over.

---

## Step 14 — Worth doing: take the answers out of the repository

**This repository is public, and it contains the answers in plain text** — in
`supabase/functions/_shared/content.ts`, and in `backend/Config.gs`, where they
have been since the first commit. A participant who finds
`github.com/<you>/kryptos` can read `IDEA18`, `REDCIRCLE` and `ECHO` and the
click order without solving anything.

That may be fine — plenty of events accept it, on the grounds that looking it up
is its own punishment. But if the leaderboard is going to mean something, close
it. There are three ways, in increasing order of thoroughness:

**1. Move the answers into Edge Function secrets** (about two minutes, no history
to rewrite):

```bash
supabase secrets set \
  KRYPTOS_ANSWERS='{"1":["IDEA18"],"3":["FINDTHESPEAKERWHONEVERSPOKE"],"4":["REDCIRCLE"],"5":["ECHO"]}' \
  KRYPTOS_SPEAKER_PATH='speaker-3,speaker-1,speaker-4,speaker-2' \
  KRYPTOS_FINAL_SECONDS=87
supabase functions deploy game
```

Then edit `supabase/functions/_shared/content.ts` and replace the fallback
literals with placeholders (`['SET-IN-SECRETS']`, `['x','x','x','x']`, `0`), and
do the same in `backend/Config.gs`. Commit that. The live answers now exist only
inside Supabase. Note that `npm run test:logic` checks the fallbacks, so it will
fail after this — that is the test doing its job; update the three assertions it
names, or run the suite before you make the change.

The two development tools read the same variables, so
`KRYPTOS_ANSWERS=... npm run verify:backend` still works afterwards.

**2. Make the repository private.** Publishing a *public* Pages site from a
private repository needs a paid GitHub plan, so this usually means moving the
hosting as well — Netlify and Cloudflare Pages both build from a private repo on
their free tiers, and `public/_redirects` is already in place for Netlify. This
also changes your URL.

**3. Rewrite the history** so the answers are gone from old commits too. This
rewrites `main`, which breaks every existing clone and fork. Only worth it if
the repository is also going private.

Whichever you pick, the puzzle's internal arithmetic still has to hold: the
shift is the bridge toll, the click order is what the recording shows, and the
final second is 60 + the toll + the letters in the Stage 4 answer. You cannot
change an answer without re-rendering the recording, and `npm run test:logic`
will tell you so.

---

## Troubleshooting

**"Something went wrong at our end" on every action.**
A migration did not run. **Edge Functions → game → Logs** names the missing
table or function. Re-run the migration files from step 4 in order.

**Sign-up says the account needs its email confirmed.**
Step 3 was skipped. Turn **Confirm email** off, then have them sign in.

**The organiser page says "Not an organiser account".**
The `organizer_roles` row is missing or on a different account. Re-run the check
query in step 8. The usual cause is signing up with one address and promoting
another.

**The leaderboard is empty but people are playing.**
Participants only appear once they press **Begin**. Check **Participants** in
the control room — if they are there and the leaderboard is not, hard-refresh.

**A participant says their timer restarted.**
It cannot have. The deadline is written once and never rewritten except by an
audited grant. Open their profile: **Started** and **Deadline** are the real
figures. What they more likely saw was signing in on a second device, where the
same deadline is simply shown again.

**Everything is slow.**
Check the project region (step 1). A project in `us-east` serving an event in
India adds about 250 ms to every single action. The region cannot be changed
after creation, so this means a new project.

**A participant cannot sign in on their phone but could on the laptop.**
They registered with a different email address. There is no way to merge the
two; give the phone the original address, or grant time and let them restart
with a new team name.

---

## What this costs

Nothing, at this size. The free tier gives 500 MB of database (this schema with
sixty participants uses a few megabytes), 500,000 Edge Function invocations a
month (a full event is about 5,000), 50,000 monthly active users, and 200
concurrent realtime connections. The one limit worth knowing is that a free
project is **paused after seven days of inactivity** — so if you set this up
early, open the dashboard once a week, or restore it from the dashboard on the
morning of the event and check step 5 again.
