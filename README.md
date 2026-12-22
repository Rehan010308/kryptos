# KRYPTΦS — THE MISSING IDEA: a digital treasure hunt

A five-stage online hunt for a live event. Teams follow a villain called the Curator from a bridge riddle, through a recovered screen recording, four scattered cipher slips and a hidden speaker card, to a final word hidden in one frame of the video.

- **Frontend:** React 19, TypeScript, Tailwind CSS 4, Framer Motion, Lucide icons, Vite.
- **Backend:** a Google Apps Script web app (`backend/`).
- **Database:** one Google Sheet called HUNT CONTROL.

Without a backend URL the site runs in **local testing mode**, which is how this checkout is configured (`.env.local` sets `VITE_API_URL=` empty):

- **No sign-in of any kind.** No Google account, no Google Form, no Google Sheet, no Apps Script, no Team ID, no PIN. Opening the page opens a session.
- A mock backend (`src/demo/mockApi.ts`) validates every answer in the browser, against SHA-256 hashes, exactly like the real one. Nothing is faked: a wrong answer is still refused.
- Progress is kept in `localStorage`, so refreshing or closing the tab keeps your place.
- Stage 2 plays the real recording from `public/media/curator-recording.mp4`: 1920×1080, 30 fps, two minutes,
  rendered by `tools/make-recording.mjs` from `tools/recording/scene.html` (3600 deterministic frames) with a
  synthesised soundtrack from `tools/make-audio.mjs`. The speaker stills in the recording are the same files the
  site serves, in the same order, so card 03 on the laptop is card 03 on the page. Configure a `VIDEO_URL` on
  the backend to serve a different file.
- A discreet **organiser testing panel** sits in the corner of every page: click `TEST`, press `Ctrl+Shift+T`, or add `?test=1`. It can reset the hunt, unlock any stage on its own, show live progress, show what the validator replied to each submission, lift the five-attempt limit, release all hints and switch the hunt between LIVE / PAUSED / ENDED. The same controls are at the top of `/organiser`, which needs no password locally.
- The yellow ribbon under the header says the site is in testing mode, so nobody mistakes it for the live hunt.

### Quick start

```bash
npm install
npm run dev        # http://localhost:5173 — open it and press "Start the hunt"
```

Walkthrough: `IDEA18` → watch the recording and collect the four slips → put them on the reconstruction
desk and turn the wheel back 18 → `FIND THE SPEAKER WHO NEVER SPOKE` → on `/speakers` click cards
**3 → 1 → 4 → 2** → `REDCIRCLE` → final answer `ECHO` at `1:27`.

### Where the four slips are

Stage 3 is not one ciphertext on one screen. It is four marked fragments of one sentence, and three of
them are in the recording:

| Slip | Text | Where |
| --- | --- | --- |
| Φ I | `XAFV LZW` | typed into the notes app at 0:59, deleted at 1:08 |
| Φ II | `KHWSCWJ` | the one line the redactor missed in `final_talk.txt`, from 1:25 |
| Φ III | `OZG FWNWJ` | printed by the terminal at 1:46 |
| Φ IV | `KHGCW` | **not in the recording.** It is clipped to Julian Treasure's card on `/speakers` |

The sticky note on the Curator's screen is the only instruction: *Φ I — IV, in that order. every letter
walks back what the bridge took.* It never names a method and never gives a number — the number is the
toll from Stage 1. Nothing in the participant interface says "Caesar", "shift" or "18", and the
reconstruction desk starts empty: every character on it was typed by the player.

The final timestamp is derived the same way, from evidence the player already holds: the minute is the
fastest crosser (1), the seconds are the toll (18) plus the letters in the Stage 4 answer (9). The
confession points at all three without writing the sum down.

> **Do not use this build for the real hunt.** Because there is no server, the testing build ships the puzzle text and the speaker click path to the browser. Answers themselves are never shipped — they are compared as SHA-256 hashes, and the testing panel lists no answers — but a determined player can still read the stage text out of the bundle. That is fine for testing and for showing the experience to your team, and wrong for a live competition. For the real event set `VITE_API_URL` to your Apps Script `/exec` URL: the login flow, Team IDs and PINs come back automatically, answers stay on the server, and the mock backend and testing panel are dropped from the bundle entirely.

---

## 1. What's in the box

```
backend/
  Code.gs              request handler: sessions, validation, locking, logging, leaderboard, hints, organiser API
  Config.gs            answers, stage text, near-miss replies, hints, speaker path (server-side only)
  appsscript.json      manifest (V8 runtime, Asia/Kolkata time zone)
  test/run-tests.mjs   runs the backend in Node against fake Google services (107 checks)
src/
  config.ts            public settings: event name, dates, links, organisers, speaker lineup
  pages/               Hunt (/hunt, includes Stage 1), Recording, Speakers, Confession, Leaderboard, Organiser, NotFound
  components/          layout, puzzle UI, video player with frame stepping, visual pieces
  components/TestPanel.tsx        organiser testing panel (testing builds only)
  lib/                 API client, session handling, testing log, sound, helpers
  demo/mockApi.ts      local no-sign-in backend (left out of builds that have VITE_API_URL)
```

### Routes

| Route | What it is | Who can open it |
| --- | --- | --- |
| `/hunt` | Landing page, case file, how it works, the five stages, **Stage 1**, your session, rules | Everyone |
| `/hunt/recording` | Stage 2 recording and Stage 3 cipher checkpoint | Anyone who solved Stage 1 |
| `/speakers` | Speaker lineup. Repeating the recording's click path reveals the Curator card (Stage 4) | Everyone. The hidden card needs Stage 3. |
| `/hunt/confession` | Stage 5 final riddle, final submission, ECHO reveal | Anyone who solved Stage 4 |
| `/hunt/leaderboard` | Live public leaderboard (refreshes every 30 s) | Everyone |
| `/organiser` | Organiser control room and testing controls | Open locally; organiser password with a real backend. Not linked from the nav. |

---

## 2. Set up the Google Sheet and backend (about 15 minutes)

1. **Create the sheet.** In Google Sheets, make a blank spreadsheet. Open **Extensions → Apps Script**.
2. **Add the code.** In the Apps Script editor:
   - Replace the contents of `Code.gs` with `backend/Code.gs`.
   - Add a file named `Config` (**+ → Script**) and paste `backend/Config.gs`.
   - Open **Project Settings**, tick *Show "appsscript.json" manifest file*, and replace it with `backend/appsscript.json`.
3. **Edit `Config.gs`.** At minimum set `EVENT_NAME`, `DEFAULT_LAUNCH_AT` and `SPEAKER_PATH`. See section 4.
4. **Run the setup.** Reload the spreadsheet. A **Hunt Control** menu appears. Run **1. Set up / repair sheet tabs** and approve the permissions. This:
   - renames the file to HUNT CONTROL,
   - creates the **Teams** tab (`TeamID | PIN | TeamName | S1 | S3 | S4 | S5 | FinalTries | Email`) and the **Log** tab (`Time | TeamID | Stage | Answer | Timestamp | Correct`),
   - formats the PIN and time columns as plain text, so a PIN like `0423` keeps its zero,
   - creates the server secrets.
5. **Set the organiser password.** Run **Hunt Control → 2. Set organiser password** and use at least 10 characters. Only a salted hash is stored.
6. **Add teams.** Paste team names from the registration form into the `TeamName` column. Optionally paste emails into `Email`. Run **3. Fill missing Team IDs and PINs**, which fills in `TX-001`, `TX-002`, … and random 4-digit PINs.
7. **Deploy the web app.** Click **Deploy → New deployment → Web app**, with *Execute as: Me* and *Who has access: Anyone*. Copy the URL that ends in `/exec`.
8. **Add the video later.** In Apps Script, open **Project Settings → Script Properties** and add `VIDEO_URL` with your YouTube (unlisted), Google Drive or `.mp4` link. This works without redeploying.
9. **Send credentials 24 hours before launch.** Run **Hunt Control → 4. Email credentials to teams**. Consumer Gmail sends about 100 emails a day, so split large batches across days or use a mail-merge add-on.

> **Redeploying:** after any change to `Code.gs` or `Config.gs`, go to **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy**. The `/exec` URL stays the same. Saving the script alone does **not** update the live web app.

### Script Properties (change these without redeploying)

| Property | Purpose |
| --- | --- |
| `VIDEO_URL` | Recording link, sent only to teams past Stage 1 |
| `LAUNCH_AT` | Launch time (ISO, for example `2027-01-15T18:00:00+05:30`). Easier to set from the organiser dashboard. |
| `HUNT_STATUS` | `AUTO`, `LIVE`, `PAUSED` or `ENDED`. Set from the dashboard. |
| `SPEAKER_PATH` | Comma-separated speaker ids, for example `speaker-3,speaker-1,speaker-4,speaker-2`. Overrides `Config.gs`. |
| `HINT_OVERRIDES` | Written by the dashboard when you release, hide or rewrite hints |
| `SESSION_SECRET`, `PATH_SALT`, `ADMIN_SALT`, `ADMIN_PASSWORD_HASH` | Created by setup. Don't share them. |

---

## 3. Configure and deploy the website

```bash
npm install
cp .env.example .env.production   # then set VITE_API_URL to your /exec URL
npm run build                     # output in dist/
```

| Variable | Value |
| --- | --- |
| `VITE_API_URL` | Your Apps Script `/exec` URL. **Empty = local testing mode: no sign-in, in-browser backend.** |
| `VITE_ROUTER` | `browser` for clean URLs such as `/hunt/recording` (the host must send unknown paths to `index.html`), or `hash` for `/#/hunt/recording` URLs that work on any static host |
| `VITE_BASE` | `/` when the site is at a domain root. Use `./` with `VITE_ROUTER=hash` for a sub-folder. |

Then edit `src/config.ts` with the event name, date and launch labels, contact email, organising team and speaker lineup. (The local testing build has no registration step, so there is no form URL to set.)

**Hosting** (any static host works):

- **Vercel:** import the repo and add the env variables. `vercel.json` already rewrites every path to `index.html`.
- **Netlify:** build command `npm run build`, publish folder `dist`. `public/_redirects` handles the rewrites.
- **GitHub Pages or a sub-folder of an existing site:** build with `VITE_ROUTER=hash VITE_BASE=./`.
- **An existing event site on WordPress or Wix:** host the hunt on a subdomain such as `hunt.yourevent.org` and link to it.

`npm run dev` runs it locally. `npm run build:demo` builds the demo version.

---

## 4. Replacing the speakers and uploading the final video

**Speakers.** In `src/config.ts`, replace each placeholder with `name`, `talk`, `description` and optionally `photo` (put images in `public/speakers/` and use `/speakers/name.jpg`). Remove `placeholder: true`. **Keep the ids** (`speaker-1` … `speaker-8`) or update them consistently.

**The click path.** When you record the video, click four speaker cards in a deliberate order. That order is the path. Write the ids in that order into `SPEAKER_PATH` in `Config.gs`, or into the Script Property. Card numbers on the page (01, 02, …) follow the order in `config.ts`, so "3rd card" is `speaker-3` unless you reorder them. **Record the video on the deployed site after the real lineup is in.**

**The video.** Follow the storyboard in the planning doc: the sticky note, the four clicks, the cipher typed in the Notes app, decoy words at 0:18, 0:27 and 1:18, and **ECHO at 1:27** for 3 frames.

- Upload to YouTube as **Unlisted** and paste the link into the `VIDEO_URL` Script Property. YouTube links get the site's frame-step controls (±1 frame, ±5 s), which matter on phones.
- A direct `.mp4` link also gets frame stepping.
- Google Drive works but has no frame stepping.
- After uploading, frame-step to 1:27 on a phone and a laptop to confirm the word is on that exact second.

---

## 5. Security model

- **Answers never reach the browser.** Answers, stage text, near-miss replies, hints, the video URL and the speaker path live in the Apps Script project. The production bundle was checked: it contains none of `IDEA18`, `REDCIRCLE`, `ECHO`, the ciphertext, the riddle text or the answer hashes.
- **Stage content is gated.** The Stage 1 riddle is sent only after launch. The video, the Stage 4 card and the final riddle are sent only to teams that unlocked them. The final word reaches a team only in its own completion data.
- **Sessions.** Logging in returns an HMAC-signed token (12 hours) that the server checks on every request. Changing a team's PIN signs that team out. **Hunt Control → Sign out every team and organiser** rotates the secret. The token sits in `localStorage` for convenience, but it proves nothing until the server verifies it.
- **Brute force.** Six wrong PINs lock a Team ID for 15 minutes. Answer submissions are limited to 20 per team per minute. Organiser logins lock after 8 failures.
- **The click path** never appears in the page. Teams past Stage 3 receive a salted SHA-256 hash, the browser compares clicks against it, and the server checks the real path before revealing the card.
- **The organiser panel** is a separate login with its own password and token. Team tokens are rejected there, and the page sets `noindex`.
- **CSV exports** neutralise spreadsheet formulas typed into answers.

### What changed from the starter script in the planning doc

| Issue in the starter | Fix |
| --- | --- |
| Team ID and PIN were sent with every request and never rate-limited (10,000 PINs to try) | Token-based sessions, PIN lockout, constant-time comparison |
| PINs with a leading zero (`0423`) become numbers in Sheets and never match | PINs are normalised to 4 digits, and setup formats the column as text |
| `lock.waitLock` throws after the timeout, and Apps Script then returns an HTML error page the site can't parse | `tryLock` returns a clear "busy, try again" answer, and every error is returned as JSON |
| Every request held the global lock, including wrong answers, which would queue hundreds of teams at launch | Only state changes (correct answers, final attempts) take the lock, and data is re-read inside it |
| Rank depended on counting the header row | Rank is computed explicitly. Finish times are strictly increasing, so two teams can't share a millisecond. |
| An unreadable timestamp still used up a final attempt | Unreadable times are refused without counting. `1:27`, `01:27`, `87`, `87s`, `87 seconds`, `1m27s` and `1.27` are all accepted. |
| A network retry could count a final attempt twice | Every submission carries a `requestId`, and repeats get the cached response |
| No launch gating, pause or end | `AUTO`, `LIVE`, `PAUSED` and `ENDED` modes, controlled from the dashboard |
| The video URL and stage pages were protected only by unlisted URLs | All gated content is served by the API after an unlock check |
| Leaderboard read the whole sheet on every poll | 15-second server cache. Teams data is cached for 8 seconds and cleared on every write. |
| Saving the script doesn't update the web app | Documented above under Redeploying |

### Capacity

Apps Script allows about 30 simultaneous executions per script. Most requests take 0.3–1 s and only correct answers queue on the lock, so a few hundred teams is fine. Run the load test in the checklist the day before.

---

## 6. Testing checklist

**Automated**

- [ ] `npm run test:backend`: 107 backend checks (login, lockout, launch gating, stage order, near-misses, the cipher, path hash, final attempts, duplicate requests, rankings, hints, organiser API, revocation, logging).
- [ ] `npm run typecheck`.
- [ ] Build with your real `VITE_API_URL`, then search `dist/` for your answers (`grep -ri "idea18\|redcircle\|echo" dist`). Expect no matches.

**Local testing build** (`npm run dev`, no sign-in; reset between runs from the `TEST` panel)

- [x] The site opens straight into the hunt. No login screen, no Google redirect, no Team ID or PIN anywhere.
- [x] Stage 1 rejects `LANTERN18`, `IDEA19`, `LANTERN19` and anything with `17` with the Curator's own replies, and accepts `idea 18` (case and spacing ignored).
- [x] Stage 2 reconstruction: play, pause, scrub and step frame by frame. `LANTERN` 0:18, `BRIDGE` 0:27, clicks on 3 → 1 → 4 → 2, ciphertext typed by 1:18, `SPARK` 1:18, `ECHO` 1:27.
- [x] Stage 3 rejects the ciphertext and a shift-3 decode, and accepts `Find the speaker who never spoke!`.
- [x] Speakers: clicking 1 → 2 → 3 → 4 reveals nothing; 3 → 1 → 4 → 2 reveals the Curator card.
- [x] Stage 4 near-misses (`CARPET`, `RUG`, `REDCARPET`, `STAGE`, `X`, `REDX`, `CIRCLE`), then `red circle` opens stage 5.
- [x] Stage 5 rejects `SPARK` 1:18, `LANTERN` 0:18, `BRIDGE` 0:27, `ECHO` at the wrong time and an unreadable timestamp; accepts `1:27`, `01:27` and `86`–`88` seconds.
- [x] Refreshing any page keeps progress. Reset puts all five stages back behind their doors.
- [x] Testing panel: stage jumps, hint release, attempt limit on and off, PAUSED/ENDED refusing submissions, validation log.
- [x] 390 px wide and 1440 px wide: no horizontal scrolling, the recording stays readable.

**Rehearsal on the real backend** (use test teams, then **Hunt Control → Reset hunt progress**)

- [ ] Wrong PIN, right PIN, and log out then back in on another page.
- [ ] Before launch: countdown shows and Stage 1 stays hidden. Set **Live now** from the dashboard and the stage opens within 30 s.
- [ ] Stage 1: `LANTERN18` gets the near-miss line and `IDEA18` unlocks the recording.
- [ ] Opening `/hunt/recording`, `/hunt/confession` or `/speakers` before the right stage shows the locked screen.
- [ ] The video plays on Android and iPhone. Frame-stepping to 0:18, 0:27, 1:18 and 1:27 shows each word.
- [ ] Stage 3: pasting the ciphertext gets a near-miss line, and the decoded sentence opens the Speakers page.
- [ ] Speakers: wrong click order reveals nothing. The recorded order reveals the Curator card, and `REDCIRCLE` opens the Confession.
- [ ] Stage 5: `SPARK` at `1:18` gets a near-miss and uses an attempt. `ECHO` at `1:27` triggers the reveal with position and time. A sixth attempt is refused.
- [ ] The leaderboard updates within 30 s and shows no IDs, PINs or emails.
- [ ] Dashboard: release, hide and rewrite a hint and see it on the stage page. Pause blocks submissions. Both CSV exports open in Sheets.
- [ ] Load test: 20 people submit Stage 1 at the same moment. Everyone gets an answer and the Log has 20 rows.
- [ ] Clear test rows, reset progress, set the real launch time, and send credentials.

**On event day**

- [ ] Keep the dashboard open. **Pause** if something breaks. **Ended** freezes the leaderboard.
- [ ] Before announcing the winner, read their Log rows (the dashboard search works by team name) and call them.

---


## Deploying

A push to `main` publishes to GitHub Pages via `.github/workflows/deploy.yml`.

GitHub Pages serves static files with no rewrites, so the workflow deploys the
**demo** build (`npm run build:demo`), configured in `.env.demo`:

```
VITE_API_URL=      # empty: the in-browser backend, no sign-in
VITE_ROUTER=hash   # /#/speakers survives a refresh; /speakers would 404
VITE_BASE=./       # relative, so it works from /<repo>/ and from a domain root
```

Mode-specific env files win in Vite, so `.env.demo` overrides a local
`.env.local` and the deployed build is the same whoever runs it.

For a real event with the Apps Script backend, deploy the default build
(`npm run build`) to a host that can rewrite unknown paths to `index.html` —
`vercel.json` and `public/_redirects` are already set up for Vercel and Netlify.
That build uses clean URLs, keeps answers on the server, and drops the mock
backend and the testing panel from the bundle entirely.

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
