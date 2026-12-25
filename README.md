# KRYPTΦS KRYPTOS — THE MISSING IDEA

A five-stage online competition for a live event. Participants follow a villain
called the Curator from a bridge riddle, through a recovered screen recording and
six fragments of one sentence hidden in four catalogue records, to a hidden
speaker card and a final word buried in four frames of the video.

Each team gets **one hour** and **three hints**, and an organiser writes every
hint by hand.

- **Frontend:** React 19, TypeScript, Tailwind CSS 4, Framer Motion, Vite.
- **Backend:** Supabase — Auth, PostgreSQL with row level security, two Deno
  Edge Functions, and Realtime for hint delivery.
- **Hosting:** GitHub Pages, static, with the backend called over HTTPS.

> **Setting it up for the first time? Read [SETUP.md](SETUP.md).** It is the
> whole thing, from creating a Supabase account to rehearsing with sixty
> participants, assuming no prior knowledge.

## Which backend a build talks to

Decided at build time, from two environment variables. Vite replaces them with
literals, so the backends a build is not using are dropped from the bundle
rather than merely left unused.

| `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` | `VITE_API_URL` | What you get |
| --- | --- | --- |
| **set** | — | **The competition.** Accounts, the server-held one-hour clock, the three-hint allowance, the organiser control room, the ranked leaderboard. |
| — | set | The original Google Apps Script backend, unchanged, for an existing deployment. |
| — | — | **The open version.** No accounts, no server, no clock. The whole hunt plays in the browser against `src/demo/mockApi.ts`. |

The open version is what deploys until the two repository secrets are set, so the
public URL keeps working while the backend is being set up.

### The competition, in one paragraph each

**The hour.** When a participant presses *Begin*, the database writes
`started_at` and `deadline_at` once, and never rewrites either. The countdown in
the header is `deadline_at` minus the server's clock, with the offset between
that clock and the browser's measured on every request — so moving the computer's
clock changes how fast the digits appear to move and nothing else. Every
submission is checked against `deadline_at` on the server before it is validated.
A refresh, a new tab, a different device, a closed laptop: the same hour, still
running. When it ends, submissions close, the attempt is recorded as
`expired`, and everything found up to that point is kept.

**The three hints.** Not three per stage — three for the whole competition.
Asking does not reveal anything: the request lands in the organisers' control
room and waits there until a person writes an answer to it. The ceiling is
enforced by a single SQL statement that locks the session row, counts what has
been sent and what is pending, and inserts the request only if there is room, so
two tabs asking at once cannot between them obtain a fourth. A rejected request
costs nothing. A hint is written to one request and readable by one participant,
which row level security enforces at the database rather than in the interface.

**The leaderboard.** Computed in a database view from columns only the service
role can write: a finish inside the time limit first, then the lowest total time,
then the fewest hints, then the earliest server-recorded completion. Anybody who
ran out of time is listed separately and can never appear above somebody who did
not.

### Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

With no `.env` values set this runs the open version: no sign-in, progress in
`localStorage`, answers validated in the browser against SHA-256 hashes exactly
as the server validates them, so a wrong answer is still genuinely refused.

A discreet **testing panel** sits in the corner of every page — click `TEST`,
press `Ctrl+Shift+T`, or add `?test=1`. It can reset the hunt, unlock any stage
on its own, show what the validator replied to each submission, lift the
five-attempt limit and switch the hunt between LIVE / PAUSED / ENDED. It exists
only in builds with no real backend.

**Walkthrough:** `IDEA18` → watch the recording and read the four catalogue
records it opens → `FIND THE SPEAKER WHO NEVER SPOKE` → on `/speakers` open the
cards **3 → 1 → 4 → 2** → `REDCIRCLE` → `ECHO` at `1:27`.

### How Stage 3 actually works

Six words of one sentence, each shifted forward eighteen places, distributed
across the four catalogue records the Curator opens on camera — and shuffled, so
the order they appear in is not the order they go in:

| On screen | Card it is filed under | Field | Reads back as |
| --- | --- | --- | --- |
| `LZW-2006` | 03 · Sir Ken Robinson | Accession | THE |
| `KHGCW-09` | 01 · Simon Sinek | Shelfmark | SPOKE |
| `XAFV` | 01 · Simon Sinek | Transcript | FIND |
| `OZG` | 04 · Amy Cuddy | Catalogued as | WHO |
| `FWNWJ-10` | 02 · Brené Brown | Accession | NEVER |
| `KHWSCWJ` | 02 · Brené Brown | Catalogued as | SPEAKER |

Every record is rendered identically — no highlight, no tooltip, no ordering, no
label saying which field is wrong. Nothing in the participant interface says
"Caesar", "shift" or "18": the number is the toll from Stage 1, and the only
instruction is the Curator's own line that every letter is running as late as the
bridge cost. The archive on the live site shows the **repaired** records, so the
night's values survive in exactly one place — the recording.

The final timestamp is derived the same way, from three things the participant is
already holding: the minute is the fastest crosser (1), and the seconds are the
toll (18) plus the letters in the Stage 4 answer (9). 60 + 18 + 9 = 87 = 1:27. The
confession points at all three without writing the sum down.

> **A note on the open version.** With no server, it ships the stage text and a
> salted hash of the click path to the browser. Answers themselves are never
> shipped — they are compared as SHA-256 hashes — but a determined player can
> read the stage text out of the bundle. That is fine for testing and for showing
> your team the experience, and wrong for a live competition. Set the two
> Supabase variables and all of it moves to the server.

---

## 1. What's in the box

```
supabase/
  migrations/
    ...schema.sql        tables, constraints, indexes
    ...rls.sql           row level security: read your own rows, write nothing
    ...leaderboard.sql   the ranking view, and the realtime publication
    ...rpc.sql           the atomic operations (hint ceiling, stage completion, throttle)
  functions/
    _shared/content.ts   answers, the click path, the final second, stage text — server only
    _shared/http.ts      CORS, the service-role client, the two identity checks
    game/index.ts        the participant backend: start, stage, submit, hints
    organiser/index.ts   the control room backend, behind an organizer_roles check
  organiser.sql          creating organisers, event settings, clearing a rehearsal
  config.toml            Supabase CLI configuration
backend/                 the original Apps Script backend, kept working
src/
  config.ts              public settings: event name, links, organisers, speaker lineup
  lib/supabase.ts        the client, and the switch that picks a backend
  lib/auth.ts            sign-up, sign-in, sign-out. No organiser sign-up anywhere.
  lib/session.tsx        the session, the clock, and the realtime subscription
  lib/api.ts             one call() over three transports
  components/Competition.tsx   the countdown, the expired screen, the result card
  components/Hints.tsx         request a hint, wait for a person, read the reply
  components/Watermark.tsx     the per-participant forensic mark on the recording
  pages/Join.tsx               account, team name, Begin
  pages/organiser/Dashboard.tsx  the control room
  demo/mockApi.ts        the in-browser backend, dropped from real builds
tests/
  logic.test.mjs         the answers, the cipher chain, the ranking, the clock (no browser)
  gameplay.spec.mjs      a real Chromium through all five stages
tools/
  verify-backend.mjs     conformance against a live Supabase project
  load-test.mjs          sixty simultaneous participants
```

### Routes

| Route | What it is | Who can open it |
| --- | --- | --- |
| `/join` | Account, team name, and the button that starts the hour | Everyone (competition builds) |
| `/hunt` | Landing page, case file, the five stages, **Stage 1**, your session, rules | Everyone |
| `/hunt/recording` | Stage 2 recording and the Stage 3 checkpoint | Anyone who solved Stage 1 |
| `/speakers` | Speaker archive. Repeating the recording's click order reveals the Curator card (Stage 4) | Sealed until Stage 3 is solved |
| `/hunt/confession` | Stage 5, the final submission, and the reveal | Anyone who solved Stage 4 |
| `/hunt/leaderboard` | Live standings | Everyone |
| `/organiser` | The control room | An account with a row in `organizer_roles`, checked inside an Edge Function. Not linked from the nav, and `noindex`. |

---

## 2. Setting up the backend

**For the competition, follow [SETUP.md](SETUP.md).** It covers creating the
Supabase project, applying the four migrations, deploying the two Edge
Functions, creating organiser accounts, pointing the site at the project, and
rehearsing with sixty participants.

The short version, once you have read it:

```bash
npm install -g supabase
supabase login
supabase link --project-ref <your-project-ref>
supabase db push                       # the four migrations
supabase functions deploy game
supabase functions deploy organiser
```

Then set `SUPABASE_URL` and `SUPABASE_ANON_KEY` as GitHub repository secrets and
push. The service-role key is injected into the Edge Functions by Supabase and is
never copied anywhere.

<details>
<summary>The original Google Apps Script backend (still supported)</summary>

`backend/` is unchanged and still works: set `VITE_API_URL` to the web app's
`/exec` URL instead of the Supabase variables. It has no competition timer, no
manually approved hints and no organiser roles — it is kept so an existing
deployment is not broken by this one. `npm run test:backend` still runs its 110
checks. Its own setup — the HUNT CONTROL sheet, the Script Properties and the
redeploy dance — is documented in `backend/Config.gs` and `backend/Code.gs`.

</details>

---

## 3. Configuring the website

```bash
npm install
cp .env.example .env.production.local   # then fill in the two Supabase values
npm run build                           # output in dist/
```

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Your project URL, `https://<ref>.supabase.co`. Set this and the key below to run the competition. |
| `VITE_SUPABASE_ANON_KEY` | The **publishable key** (`sb_publishable_...`), which Supabase used to call the `anon` key. Public by design; see the security model below. |
| `VITE_ROUTER` | `hash` for `/#/hunt/recording` URLs, which work on any static host including GitHub Pages. `browser` for clean URLs, which need a host that rewrites unknown paths to `index.html`. |
| `VITE_BASE` | `./` for a project sub-folder such as `username.github.io/kryptos/`. `/` for a domain root. |
| `VITE_API_URL` | Only for the legacy Apps Script backend. Leave empty. |

**Never put the `service_role` key in any of these.** It is the one real secret
in the system, Supabase injects it into the Edge Functions for you, and anything
in a `VITE_` variable is compiled into the JavaScript the browser downloads.

Then edit `src/config.ts` for the event name, contact email, organising team and
speaker lineup.

**Hosting** (any static host works):

- **GitHub Pages:** already wired up. Set the two repository secrets and push.
- **Vercel:** import the repo and add the env variables with `VITE_ROUTER=browser`
  and `VITE_BASE=/`. `vercel.json` already rewrites every path to `index.html`.
- **Netlify:** build `npm run build`, publish `dist`. `public/_redirects` handles
  the rewrites.
- **An existing event site on WordPress or Wix:** host this on a subdomain such
  as `hunt.yourevent.org` and link to it.

---

## 4. Replacing the speakers and re-rendering the video

Both are optional — the lineup and the recording that ships are finished and
consistent with each other. Only do this if you are changing the speakers.

**Speakers.** In `src/config.ts`, replace each entry's `name`, `talk`,
`description`, `event`, `year`, `topic` and `photo` (images go in
`public/speakers/`). **Keep the ids** (`speaker-1` … `speaker-8`): the recording
refers to the cards by position, and the Stage 4 click path is written in terms
of those ids.

**The click path** lives in `supabase/functions/_shared/content.ts` as
`SPEAKER_PATH`, and must match the order the recording's cursor opens the cards
in. Change one and you must change the other, then redeploy the function.

**The cipher.** The six shifted words are rendered into the recording by
`tools/recording/scene.html` (the `rec` arrays, around line 131). The repaired
values the live archive shows are in `src/config.ts` under each speaker's
`record`. `npm run test:logic` checks that the on-screen fragments still decode
to the Stage 3 answer, so a mistake here fails the build rather than the event.

**Re-rendering** takes about five minutes — see *Rebuilding the recording* below.
Then run `node tools/check-flashes.mjs` and `node tools/verify-recording.mjs`.

## 5. Security model

The shape of it: **the browser is told what it has earned and nothing else, and
it cannot write anything anywhere.**

- **Answers never reach the browser.** The accepted answers, the speaker click
  path and the final second exist in `supabase/functions/_shared/content.ts` and
  nowhere else. `npm run test:logic` fails the build if `IDEA18`, `REDCIRCLE` or
  `FINDTHESPEAKERWHONEVERSPOKE` appears anywhere under `src/`.
- **Row level security on every participant table**, with `force row level
  security` so a future table owner cannot sidestep it either. Participants have
  a SELECT policy for their own rows and **no INSERT, UPDATE or DELETE policy at
  all**; the write grants PostgREST hands `anon` and `authenticated` are revoked
  on top of that. Every write in the game goes through an Edge Function holding
  the service role.
- **What that makes impossible, tested over HTTP in `npm run verify:backend`:** a
  participant cannot move their own deadline, fake a stage completion, reset
  their hint count, approve their own hint request, read another participant's
  hints or progress, or insert themselves into `organizer_roles` — not through
  the website and not by querying PostgREST directly.
- **The deadline** is `deadline_at`, written once from the database's clock and
  checked on the server before every submission. The browser only renders it.
- **The hint ceiling** is one SQL statement that locks the session row, counts
  sent and pending, and inserts only if there is room. Four simultaneous requests
  yield exactly one.
- **One completion per stage** comes from a unique index on
  `(session_id, stage_number)` plus a conditional UPDATE, so a double submission
  is a no-op rather than a second solve. Every submission carries a `requestId`
  and a retry replays the original verdict.
- **Stage content is gated.** The Stage 1 riddle, the recording, the Stage 4 card
  and the final riddle are sent only to a participant who has unlocked them.
- **The click path never appears in the page.** The browser posts its four clicks
  and is told yes or no. (The open version, having no server, compares a salted
  hash locally instead.)
- **Organiser rights** are a row in `organizer_roles`, written only from the
  Supabase SQL editor, and checked with the service role inside the Edge Function
  before it answers anything. A participant's token reaches that function and is
  refused. The dashboard's URL is not what protects it.
- **Everything that changes participant data is audited** — stage solves, hints
  sent and rejected, time grants, mode changes — with the actor and the reason.
- **Rate limiting**: six submissions per session per ten seconds, counted in a
  bucketed ledger rather than by scanning the submissions table.
- **CSV exports** neutralise spreadsheet formulas typed into answers.
- **The deploy fails** rather than publishing a build that was meant to be the
  competition but silently fell back to the in-browser backend, or one with
  anything service-key-shaped inside it.

### Video protection, and its limits

- No download control, no native context menu (which is where *Save video as*
  lives), no picture-in-picture, no remote playback, and the media path appears
  nowhere in the interface.
- Optionally served from a private Storage bucket as a signed URL that expires
  in two hours and is only handed to a participant past Stage 1.
- **A forensic watermark** — event code, team name and a short form of the
  session id — is rendered into every frame the participant sees, in two places,
  one of which drifts between six edge positions so no single crop is clean for
  long. It avoids the centre of the frame, where the evidence is.
- **What none of this can do is stop a screen recorder or a phone pointed at the
  monitor.** No website can. What covers that gap is the design of the puzzle:
  the recording alone does not solve anything, because the shift comes off the
  bridge, the click order comes off the cursor, and the final moment has to be
  worked out from three numbers collected in three different stages. Uploading
  the video to an AI tool yields six shifted words and no way to know what to do
  with them. And every frame of the leaked copy names the account it played on.

### Capacity

Sized for 50–60 simultaneous participants, which the Supabase free tier covers
with room to spare: a full event is roughly 5,000 Edge Function invocations
against a monthly allowance of 500,000, and a few megabytes of a 500 MB database.

The design keeps the request count down deliberately. Nothing is written for an
animation, a cursor movement or a bridge interaction — only meaningful gameplay
events reach the server. Hints arrive over Realtime rather than by polling, and
the leaderboard is a single view read on a 30-second refresh. The throttle ledger
is bucketed so repeated submissions cost an upsert rather than a scan.

Two things to get right: the **project region** (nearest to the venue — this is
the single biggest factor in how the game feels) and running
`npm run test:load -- --users 60` on staging the day before. The numbers it
prints are the real answer for your project, in your region.

---

## 6. Testing

```bash
npm run typecheck        # the whole project, including the Edge Functions' callers
npm run test:logic       # 27 checks: answers, cipher chain, ranking, hints, the clock
npm run test:e2e         # 16 checks: a real Chromium through all five stages
npm run check:functions  # type-checks the Edge Functions against real supabase-js (needs Deno)
npm run test:backend     # 110 checks against the legacy Apps Script backend
```

`test:logic` needs no browser and no database. Among other things it
brute-forces the bridge to prove the optimum really is eighteen minutes, decodes
the six on-screen fragments to prove they give the Stage 3 answer, confirms
60 + 18 + 9 = 1:27, and checks that both backends validate the same four answers.

`test:e2e` builds nothing — run `npm run build` first, or pass `--build`. It
detects whether the build uses hash or clean URLs and navigates accordingly, so
the same specs cover the deployed GitHub Pages build.

Against a live Supabase project:

```bash
npm run verify:backend             # every security and edge-case rule, over HTTP
npm run verify:backend -- --expiry # also waits out a shortened deadline (~70s)
npm run test:load -- --users 60    # sixty simultaneous participants
```

Both need `SUPABASE_URL` and `SUPABASE_ANON_KEY`; `verify:backend` also needs
`ORGANISER_EMAIL` and `ORGANISER_PASSWORD`. **Run them on a staging project** —
the load test leaves sixty finished attempts behind. See SETUP.md steps 10–11.

### By hand, before the event

- [ ] One complete play-through on the real project, by a person, on a phone.
- [ ] Request a hint; confirm it appears in the control room within a second,
      that sending it reaches only that participant, and that rejecting one
      costs nothing.
- [ ] Sign in on a second device mid-attempt; confirm the same clock.
- [ ] Event mode is LIVE and the competition length is 60 minutes.
- [ ] Two organiser accounts exist and both have signed in once.

---


## Deploying

A push to `main` publishes to GitHub Pages via `.github/workflows/deploy.yml`.

GitHub Pages serves static files with no rewrites, so the workflow writes
`.env.production.local` — the highest-priority env file Vite reads, which makes
the build deterministic whatever is in the other `.env` files — with:

```
VITE_ROUTER=hash   # /#/speakers survives a refresh; /speakers would 404
VITE_BASE=./       # relative, so it works from /<repo>/ and from a domain root
VITE_SUPABASE_URL=        <- from the SUPABASE_URL repository secret
VITE_SUPABASE_ANON_KEY=   <- from the SUPABASE_ANON_KEY repository secret
```

**With both secrets set, the deploy is the competition. With either missing, it
is the open version.** The build log says which, and the workflow then refuses to
publish if the result does not match: it checks that the in-browser backend was
actually dropped, that the bundle really does call the Edge Functions, and that
nothing shaped like a service key is inside it.

The workflow also runs `typecheck` and `test:logic` before building, so a change
that breaks an answer or the ranking never reaches the site.

For a host that can rewrite unknown paths to `index.html` — Vercel, Netlify,
Cloudflare Pages — set `VITE_ROUTER=browser` and `VITE_BASE=/` for clean URLs.
`vercel.json` and `public/_redirects` are already set up.

## Rebuilding the recording

```bash
node tools/make-recording.mjs          # 3600 frames + audio + H.264/AAC mux, ~5 min
node tools/preview-frames.mjs .preview 540 1700 2610   # just these frames, for eyeballing a change
node tools/check-flashes.mjs           # proves the four hidden words sit on the right frames
node tools/verify-recording.mjs        # stills at every story beat + the audio pulled back out
node tools/inspect-audio.mjs <wav>     # loudness profile, band balance, transients, clipping
```

`check-flashes.mjs` is the one that matters: it decodes the encoded MP4 and confirms LANTERN, BRIDGE,
SPARK and ECHO each occupy exactly twelve frames starting at 0:18, 0:27, 1:18 and 1:27, and that all four
are drawn identically so the real one cannot be picked out by eye. Run it after any change to the scene.

The soundtrack is mixed in four named buses (room, ui, score, stingers) with the interface always above
the music, so a keystroke is never buried. `inspect-audio.mjs` reports whether every scripted event still
clears the floor by at least 8 dB.

## 7. Accessibility and performance

- Keyboard navigation throughout, with visible focus, a skip link, focus trapping in dialogs and Escape to close.
- `prefers-reduced-motion` turns off the grain, the decode effect, typing effects and ripples.
- Sound is off by default. The speaker button turns on synthesised effects, so there are no audio files to download.
- Fonts are self-hosted variable fonts. Pages other than `/hunt` are code-split. The main bundle is about 150 kB gzipped.
