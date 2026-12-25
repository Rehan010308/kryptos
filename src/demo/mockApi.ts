/**
 * LOCAL TESTING BACKEND. This file is bundled only when VITE_API_URL is empty.
 * It replaces the Apps Script backend with an in-browser one so the whole hunt
 * can be played with no Google account, no Google Form, no Google Sheet, no
 * Team ID and no PIN. Progress lives in this browser's localStorage, so a
 * refresh keeps it and the organiser panel can wipe it.
 *
 * Answers are still only ever compared as SHA-256 hashes, exactly like the
 * real backend, so every "correct" here is a real validation.
 */
import { sha256Hex } from '../lib/api';
import { config } from '../config';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

interface DemoTeam { id: string; pin: string; name: string; s1: string; s3: string; s4: string; s5: string; tries: number; word?: string }
interface DemoOptions {
  /** Testing convenience: don't burn the five final-answer attempts. */
  unlimitedTries: boolean;
  /** Release every hint immediately instead of on the timed schedule. */
  allHints: boolean;
}
interface DemoState {
  teams: DemoTeam[];
  log: Json[];
  mode: 'AUTO' | 'LIVE' | 'PAUSED' | 'ENDED';
  launchAt: string;
  hintOverrides: Record<string, { mode: string; text?: string }>;
  options: DemoOptions;
}

const KEY = 'mi-local-state-v2';
/** The single local player. No registration, no credentials. */
const PLAYER_ID = 'TX-LOCAL';
const PLAYER_NAME = 'Local Tester';
const ADMIN_PASSWORD = 'demo-organiser';
const DEFAULT_OPTIONS: DemoOptions = { unlimitedTries: true, allHints: false };
const PATH = ['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2'];
const PATH_SALT = 'demo-salt';
const ANSWER_HASH: Record<number, string> = {
  1: '7c809f210a0282f55124a8d786ac3bcfa542117ad7fb470181e514c243e74caa',
  3: 'd1152093a0c7524d44f0a4bb0ef2233d4994b48c2ee37d45443f4c1dd637b14c',
  4: '937b7f2c8bfacf3bf2daddefa54e325c0945a21608e29fcaf7d8952cefa4c9f0',
  5: '23c3bebf31826568ef891d4c8f852b3875d2e5beff0ca44e02bd310c892c0923',
};
// The accepted moment, to the second, with one second of slack either side.
// Kept as hashes so the number is not sitting in the bundle next to the word.
const FINAL_SECOND_HASHES = [
  '434c9b5ae514646bbd91b50032ca579efec8f22bf0b4aac12e65997c418e0dd6',
  'bdd2d3af3a5a1213497d4f1f7bfcda898274fe9cb5401bbc0190885664708fc2',
  '8b940be7fb78aaa6b6567dd7a3987996947460df1c668e698eb92ca77e425349',
];
const momentIsRight = async (secs: number) =>
  FINAL_SECOND_HASHES.includes(await sha256Hex(String(Math.round(secs))));
const NEXT: Record<number, string> = { 1: 'recording', 3: 'speakers', 4: 'confession' };
const NEEDS: Record<number, number> = { 1: 0, 3: 1, 4: 3, 5: 4 };

const SUCCESS: Record<number, string[]> = {
  1: [
    'Eighteen minutes, and an IDEA carried across in the dark. Keep the number — a bridge collects its toll twice, and you have paid it once.',
    'I have been running eighteen minutes behind for as long as anyone has known me. It is in everything I touch: the running order, the archive, the way I put a word down on paper. Nothing I write ever arrives when it should.',
    'The night the closing talk went missing, I sat at your own event laptop and let it record me. Watch the hand, not the screen.',
  ],
  3: [
    'Six words, scattered through four records, in an order I chose precisely because it was not the order they go in. Most people find one, decide it is a typing error, and let the video run on.',
    'So do what the sentence tells you. It is an instruction, not a boast.',
    'They have kept the archive shut since that night. It will open for you now — and when it does, remember that I opened four cards and closed each one behind me. You watched me do it. Do it again.',
  ],
  4: [
    'There it is. The thing every one of them stands on, and not one of them takes home.',
    'Count the name you have just given me. Its length matters more now than the word does.',
    'One door is left, and it has always been mine. Read the confession, then bring me the word I hid and the moment it existed.',
  ],
  5: [
    'The idea was never stolen.',
    'You carried it across a bridge, found it on a screen I left running, read six words I had quietly broken apart, and stood with it in the circle.',
    'An idea that is passed from hand to hand does not disappear.',
    'It comes back as an echo.',
    "You didn't find the idea.",
    'You spread it.',
  ],
};

/**
 * Near misses. In this local build the answers must not be greppable from the
 * bundle, so the ones that would spell out the puzzle are matched by SHA-256 of
 * the normalised guess instead of by plain text. The real backend keeps them in
 * clear text server-side, where nobody can read them.
 */
const NEAR: Record<number, { exact?: string; pattern?: string; hash?: string; reply: string }[]> = {
  1: [
    { exact: 'LANTERN18', reply: 'The lantern is only the light. Look at who is holding it.' },
    { exact: 'IDEA19', reply: 'They get across, and the doors shut in their faces. There is a faster way than that.' },
    { exact: 'LANTERN19', reply: 'Late, and looking at the wrong thing. Start again at the near bank.' },
    { exact: 'IDEA', reply: 'You know what they carry. Now tell me what it cost them.' },
    { exact: '18', reply: 'Right on time. But what are they carrying?' },
    { pattern: '17', reply: 'Not even the fastest of them beats arithmetic. Count your trips again, including the ones that go back.' },
  ],
  3: [
    { hash: '8c8fd38e04b0c1571fa2bec7fbe46316d621b6150b4b58b7b07c0769c73c23f1', reply: 'You have copied the screen out. That is not the same as reading it. Every letter in those six is still running late.' },
    { hash: '6d25ec5d92cd90d9e726cd76479ac2c1d14c5744bdbb9829b5bbd1d90ca621d6', reply: 'All six, and every letter right. But you have trusted me to put them in order, and the order was the other half of the lie.' },
    { hash: '640756b3af703ea7b8f23910a2fa3332f0c5b7da77d304e89b679b3132fc0c7d', reply: 'One place short, and the whole sentence lies to you. How late did I say I was?' },
    { hash: 'd1fdbe4aa021a2804381429d7063a15f1f39f41ad3249ab4033906005b6f15b4', reply: 'One place too far. You have overpaid me.' },
    { hash: 'd4c6e2922f1ec96a07c6e9ea88a8a71ddf4cf67c6b65d33f35eb797a5598e781', reply: 'Thirteen is the number people reach for when they have not been told one. You were told one, on a bridge.' },
    { hash: '42b621172979d70f5132dd19f5c444921b05fa6124c5e2d312a9cb661933ddfb', reply: 'Four of the six, and in the right order. The two you have dropped are the two that turn it from a description into an instruction.' },
    { hash: '22bf2cdc0e5e1b0dd63aa83ef19a1e154b07984451cf98dda76167cb6affa071', reply: 'That is the beginning of it, and the beginning is the part I did not have to hide. Keep going.' },
    { hash: '46f30bc1fec7f192ab09b6a39760c6bb7b9543f69f7b0e89316fafc4580cd5e6', reply: 'Five of the six. The word you have dropped is the one the whole sentence was built to arrive at.' },
  ],
  4: [
    { exact: 'CARPET', reply: 'Closer than you think. What colour, and what shape?' },
    { exact: 'RUG', reply: 'Closer than you think. What colour, and what shape?' },
    { exact: 'REDCARPET', reply: 'I am not a walkway. Nobody arrives on me. They end on me.' },
    { exact: 'STAGE', reply: 'Smaller than that. Every one of them finds me without looking down.' },
    { exact: 'SPOTLIGHT', reply: 'That is what falls on me, not what I am.' },
    { exact: 'CIRCLE', reply: 'Half of me. What colour am I?' },
    { exact: 'REDDOT', reply: 'A dot is something you miss. I am large enough to stand inside.' },
  ],
  5: [
    { exact: 'SPARK', reply: 'A spark goes out. The thing I hid comes back — and you have not given me a moment.' },
    { exact: 'LANTERN', reply: 'That is only the toll. The minute matters too.' },
    { exact: 'BRIDGE', reply: 'Right second, wrong minute. Who crossed fastest, and alone?' },
  ],
};
const GENERIC = ['No. Look again.', 'That is not what I left you.', 'Wrong door. Try another key.', 'Every guess is logged. Make the next one count.', 'Cold. Very cold.'];

/** The evidence board. A stage's items only exist once that stage is solved. */
const FRAGMENTS: Record<number, { label: string; value: string }[]> = {
  1: [
    { label: 'What the four were carrying', value: 'IDEA' },
    { label: 'The toll at the bridge', value: '18 MINUTES' },
  ],
  3: [
    { label: 'Records the Curator had got at', value: 'FOUR' },
    // never the literal answer: this build ships to the browser
    { label: 'What the sentence told you to do', value: 'LOOK FOR THE EMPTY SEAT' },
  ],
  4: [
    { label: 'The shape every speaker stands on', value: 'NAMED · 9 LETTERS' },
    { label: 'What it is once the lights go down', value: 'ONLY CARPET' },
  ],
  5: [
    { label: 'The recovered idea', value: 'SPOKEN ONCE, NEVER HEARD' },
    { label: 'The moment it existed', value: 'ONE FRAME OF TWO MINUTES' },
  ],
};

const PUZZLES: Json = {
  1: {
    title: 'THE BRIDGE AT MIDNIGHT',
    blocks: [
      { t: 'p', text: 'Four speakers were due on your stage at midnight. The last road to the venue is a rope bridge over a dry gorge, and the lamps along it went dark three weeks ago. Nobody replaced them. I checked.' },
      { t: 'rule', text: 'The bridge takes two people at a time and not one more.' },
      { t: 'rule', text: 'They have a single lantern between them. Nobody steps on without it, and it cannot be thrown back — somebody has to walk it.' },
      { t: 'rule', text: 'A pair moves at the slower one’s pace. The gorge does not care how fast you were alone.' },
      { t: 'speed', name: 'Ira', text: '1 minute' },
      { t: 'speed', name: 'Dev', text: '3' },
      { t: 'speed', name: 'Elena', text: '6' },
      { t: 'speed', name: 'Arjun', text: '8' },
      { t: 'p', text: 'I timed them from the far bank. The doors close after exactly the length of one talk from that stage, and not a second more. Do they make it?' },
      { t: 'key', text: 'Two things come off that bridge with them. The first is what the four were really carrying, and it is not the lantern. The second is the smallest number of minutes the crossing can possibly take. Give me both, written as one word and one number, run together.' },
      { t: 'sig', text: '— The Curator' },
    ],
  },
  2: {
    title: "THE CURATOR'S RECORDING",
    caption: 'I do not write in English. I write in a language only the bridge understands.',
    prompt: 'What was the Curator really saying?',
    intro: [
      'Two minutes and six seconds, recovered from the Curator’s laptop at 23:41 — the night the closing talk disappeared from the servers.',
      'Watch the hand: which pages it opens, which four cards it chooses, and the order it chooses them in. Then watch what is filed inside each card it opens, because every one of those records had been got at before this was recorded.',
      'A note is stuck to the bezel for the whole two minutes. It is the only thing in the recording the Curator wrote for themselves rather than for you.',
      'Watch it once at full speed. Then go back and stop it where you need to.',
    ],
  },
  4: {
    name: 'THE CURATOR',
    talk: 'THE IDEA I NEVER GAVE',
    duration: '0 MINUTES',
    riddle: [
      'There is a seat here that was never filled, and a name on the running order that was never called.',
      'Mine, obviously. But you are not looking for me. You are looking for the thing I stood on when I rehearsed this talk alone, at two in the morning, in an empty hall.',
      'I am round, but I am not the world.',
      'I am red, and nothing about me is a warning.',
      'Every speaker finds me without once looking down, and not one of them has ever taken me home.',
      'For eighteen minutes I am the centre of everything that matters, and when the lights go down I am only carpet again.',
    ],
    instruction: 'Name me. Two words, written as one. Then count the letters in that name — the last door opens on the number, not the word.',
  },
  5: {
    title: "THE CURATOR'S CONFESSION",
    lines: [
      'You crossed my bridge in the dark and paid it in minutes.',
      'You watched my hands move on a screen I left running for you.',
      'You found the six words I hid in four records, and worked out how late every letter in them was running.',
      'You named the thing every speaker stands on and nobody carries home.',
      'So here is the confession, since you have earned the right to be bored by it.',
      'I never stole the closing talk. There was nothing to steal. There was an idea, and an idea is not an object, so I did the only dishonest thing available to me: I hid it somewhere it would have to be worked for.',
      'It is in my own recording. Four frames. A moment you were not watching, because I made sure you were watching something else.',
      'Three numbers were put into your hands tonight, and you are still holding all three.',
      'The minute belongs to whoever crossed that bridge fastest, and needed nobody to do it.',
      'The seconds are owed to two creditors at once: the bridge, which remembers exactly what the crossing cost you, and the circle, which is always paid in letters — so count the name you have just given me.',
      'Settle both debts as a single number. I have added nothing. You paid all of it already.',
      'Bring me the word, and the moment it existed.',
    ],
    signature: '— The Curator',
  },
};
const HINTS = [
  { id: 'h1-1', stage: 1, level: 1, minutes: 20, text: 'Slow walkers waste the least time when they waste it together.' },
  { id: 'h1-2', stage: 1, level: 2, minutes: 35, text: 'Somebody has to carry the lantern back, and it should always be somebody cheap.' },
  { id: 'h1-3', stage: 1, level: 3, minutes: 50, text: 'Ira and Dev go over first. Then ask yourself who walks the lantern back, and why it is not Ira every time.' },
  { id: 'h3-1', stage: 3, level: 1, minutes: 20, text: 'Pause the recording on each of the four cards it opens. Every one has a catalogue record under the talk, and the four fields in it should all look like the same kind of thing as each other.' },
  { id: 'h3-2', stage: 3, level: 2, minutes: 35, text: 'Six of those field values are not what that field is for. They are spread across the four records and no two cards carry them in the same fields, so read every field on every card the Curator opened.' },
  { id: 'h3-3', stage: 3, level: 3, minutes: 50, text: 'Each of the six is a word running late, by exactly as many places as the bridge cost you. Walk every letter back that far, then put the six in an order the recording never showed you — the order a person would say them in.' },
  { id: 'h4-1', stage: 4, level: 1, minutes: 20, text: 'I do not click at random. I never have.' },
  { id: 'h4-2', stage: 4, level: 2, minutes: 35, text: 'Repeat my four clicks on the Speakers page, in the order I made them, without opening anything else in between.' },
  { id: 'h4-3', stage: 4, level: 3, minutes: 50, text: 'Every speaker stands on the same shape. What colour is it, and what shape is it?' },
  { id: 'h5-1', stage: 5, level: 1, minutes: 20, text: 'The answer has been inside my recording since the first time you played it.' },
  { id: 'h5-2', stage: 5, level: 2, minutes: 35, text: 'Two of your three numbers belong to the seconds. One of them is a toll, the other is a length.' },
  { id: 'h5-3', stage: 5, level: 3, minutes: 50, text: 'Fastest crosser gives you the minute. The toll plus the letters of the name gives you the seconds. Then pause the recording there and step through it one frame at a time.' },
];
/* ------------------------------------------------------------- state */
function newPlayer(): DemoTeam {
  return { id: PLAYER_ID, pin: '0000', name: PLAYER_NAME, s1: '', s3: '', s4: '', s5: '', tries: 0 };
}

function seed(): DemoState {
  const now = Date.now();
  const at = (minAgo: number) => new Date(now - minAgo * 60000).toISOString();
  return {
    // LIVE from the first paint: nothing waits for a launch time locally.
    mode: 'LIVE',
    launchAt: at(1),
    hintOverrides: {},
    log: [],
    options: { ...DEFAULT_OPTIONS },
    teams: [
      newPlayer(),
      // Company on the leaderboard, so that page has something to show.
      { id: 'TX-002', pin: '2222', name: 'Demo: Lanternbearers', s1: at(30), s3: at(18), s4: at(6), s5: '', tries: 1 },
      { id: 'TX-003', pin: '3333', name: 'Demo: Frame Steppers', s1: at(33), s3: at(12), s4: '', s5: '', tries: 0 },
      { id: 'TX-004', pin: '4444', name: 'Demo: Night Shift', s1: at(25), s3: '', s4: '', s5: '', tries: 0 },
      { id: 'TX-005', pin: '5555', name: 'Demo: Ideas Anonymous', s1: '', s3: '', s4: '', s5: '', tries: 0 },
    ],
  };
}

function read(): DemoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as DemoState;
      // Heal a state saved by an older build.
      if (!s.options) s.options = { ...DEFAULT_OPTIONS };
      if (!Array.isArray(s.teams)) s.teams = seed().teams;
      if (!s.teams.some((t) => t.id === PLAYER_ID)) s.teams.unshift(newPlayer());
      return s;
    }
  } catch { /* ignore */ }
  const s = seed();
  write(s);
  return s;
}
function write(s: DemoState) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

const norm = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const now = () => new Date().toISOString();
const fail = (error: string, message: string, extra: Json = {}) => ({ ok: false, error, message, ...extra, serverTime: now() });
const ok = (o: Json) => ({ ok: true, ...o, serverTime: now() });

function status(s: DemoState) {
  const launch = Date.parse(s.launchAt);
  const state = s.mode === 'LIVE' ? 'live' : s.mode === 'PAUSED' ? 'paused' : s.mode === 'ENDED' ? 'ended' : Date.now() >= launch ? 'live' : 'scheduled';
  return { ok: true, state, mode: s.mode, launchAt: new Date(launch).toISOString(), openedAt: new Date(launch).toISOString(), eventName: 'KRYPTOS' };
}

function unlocked(t: DemoTeam) {
  const u = [1];
  if (t.s1) u.push(2, 3);
  if (t.s3) u.push(4);
  if (t.s4) u.push(5);
  return u;
}
const solved = (t: DemoTeam, stage: number) => (stage === 0 ? 'start' : (t as unknown as Json)['s' + stage] as string);

function rank(s: DemoState, t: DemoTeam) {
  if (!t.s5) return null;
  return 1 + s.teams.filter((o) => o.id !== t.id && o.s5 && o.s5 < t.s5).length;
}

function teamState(s: DemoState, t: DemoTeam) {
  const fragments: Json[] = [];
  [1, 3, 4, 5].forEach((st) => { if (solved(t, st)) FRAGMENTS[st].forEach((f) => fragments.push({ stage: st, ...f })); });
  return {
    teamId: t.id, teamName: t.name,
    solved: { 1: t.s1 || null, 3: t.s3 || null, 4: t.s4 || null, 5: t.s5 || null },
    unlocked: unlocked(t), fragments,
    finalTriesLeft: Math.max(0, 5 - t.tries), unlimitedTries: s.options.unlimitedTries,
    // the word is whatever this team submitted and had accepted, so the
    // answer itself is never a string in the shipped bundle
    finish: t.s5 ? { at: t.s5, rank: rank(s, t), teamName: t.name, word: t.word ?? '', lines: SUCCESS[5] } : null,
  };
}

function team(s: DemoState, token: unknown) {
  const m = /^demo\.(.+)$/.exec(String(token || ''));
  return m ? s.teams.find((t) => t.id === m[1]) || null : null;
}

function parseTime(raw: unknown): number {
  const s = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  let m: RegExpMatchArray | null;
  if (!s) return NaN;
  if ((m = s.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/))) return +m[1] * 3600 + +m[2] * 60 + +m[3];
  if ((m = s.match(/^(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/))) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d{1,3}) ?m(?:in(?:ute)?s?)? ?(\d{1,2}(?:\.\d+)?) ?s?(?:ec(?:ond)?s?)?$/))) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d{1,2})\.(\d{2})$/)) && +m[2] < 60) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d{1,4}(?:\.\d+)?) ?(?:s|sec|secs|second|seconds)?$/))) return +m[1];
  return NaN;
}

async function near(stage: number, n: string) {
  let digest: string | null = null;
  for (const x of NEAR[stage] || []) {
    if (x.exact === n) return x.reply;
    if (x.pattern && new RegExp(x.pattern).test(n)) return x.reply;
    if (x.hash) {
      if (digest === null) digest = await sha256Hex(n);
      if (digest === x.hash) return x.reply;
    }
  }
  return null;
}

function hintList(s: DemoState) {
  // Locally there is one player, so hints open from when *they* reached the stage.
  const player = s.teams.find((t) => t.id === PLAYER_ID);
  const own = (k: 's1' | 's3' | 's4') => (player && player[k] ? Date.parse(player[k]) : null);
  const st = status(s);
  const opens: Record<number, number | null> = { 1: st.state === 'scheduled' ? null : Date.parse(st.openedAt), 3: own('s1'), 4: own('s3'), 5: own('s4') };
  return HINTS.map((h) => {
    const o = s.hintOverrides[h.id] || { mode: 'auto' };
    const open = opens[h.stage];
    const releaseAt = open != null ? open + h.minutes * 60000 : null;
    const released = o.mode === 'released' || s.options.allHints || (o.mode === 'auto' && releaseAt != null && Date.now() >= releaseAt);
    return { ...h, text: o.text || h.text, mode: o.mode, releaseAt: releaseAt ? new Date(releaseAt).toISOString() : null, released };
  });
}

function leaderboardRows(s: DemoState) {
  return s.teams
    .map((t) => ({
      team: t.name,
      stage: t.s5 || t.s4 ? 5 : t.s3 ? 4 : t.s1 ? 3 : 1,
      solved: [t.s1, t.s3, t.s4, t.s5].filter(Boolean).length,
      finished: !!t.s5,
      finishedAt: t.s5 || null,
      lastSolveAt: t.s5 || t.s4 || t.s3 || t.s1 || null,
    }))
    .sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return a.finishedAt! < b.finishedAt! ? -1 : 1;
      if (a.solved !== b.solved) return b.solved - a.solved;
      if (!a.lastSolveAt) return 1;
      if (!b.lastSolveAt) return -1;
      return a.lastSolveAt < b.lastSolveAt ? -1 : 1;
    })
    .map((r, i) => ({ rank: i + 1, ...r }));
}

/** A touch of latency so the UI's loading states are real, but not sluggish. */
const delay = () => new Promise((r) => setTimeout(r, 80 + Math.random() * 120));

/* ------------------------------------------------------------ handler */
export async function handle(req: Json): Promise<Json> {
  await delay();
  const s = read();
  const log = (teamId: string, stage: number, answer: string, ts: string, correct: string | boolean) => {
    s.log.push({ time: now(), teamId, stage, answer, timestamp: ts || '', correct: String(correct).toUpperCase() });
  };
  const save = <T,>(v: T) => { write(s); return v; };

  switch (req.action) {
    case 'status':
      return ok(status(s));
    case 'leaderboard':
      return ok({ updatedAt: now(), totalTeams: s.teams.length, finishedTeams: s.teams.filter((t) => t.s5).length, rows: leaderboardRows(s), status: status(s) });
    /**
     * No credentials at all: the browser asks for a session and gets one. This
     * is what replaces login/registration in the local testing build.
     */
    case 'guest': {
      let t = s.teams.find((x) => x.id === PLAYER_ID);
      if (!t) { t = newPlayer(); s.teams.unshift(t); }
      if (req.name) t.name = String(req.name).slice(0, 40);
      return save(ok({ token: 'demo.' + t.id, state: teamState(s, t), status: status(s) }));
    }
    case 'me': {
      const t = team(s, req.token);
      if (!t) return fail('AUTH', 'Your session has expired. Reload the page to open a new one.');
      return ok({ state: teamState(s, t), status: status(s) });
    }
    case 'stage': {
      const t = team(s, req.token);
      if (!t) return fail('AUTH', 'Your session has expired. Reload the page to open a new one.');
      const st = status(s);
      const stage = Number(req.stage);
      if (st.state === 'scheduled') return fail('NOT_LIVE', 'Not yet. The trail opens at launch.', { launchAt: st.launchAt });
      if (!unlocked(t).includes(stage)) return fail('LOCKED', 'This door is still locked. Finish what came before it.');
      let content: Json;
      if (stage === 1) content = PUZZLES[1];
      // The recording itself only reaches a team that has crossed the bridge.
      else if (stage === 2 || stage === 3) content = { ...PUZZLES[2], videoUrl: config.recordingUrl };
      else if (stage === 4) content = { pathLength: 4, pathSalt: PATH_SALT, pathHash: await sha256Hex(PATH_SALT + '|' + PATH.join('|')), card: t.s4 ? PUZZLES[4] : null };
      else content = PUZZLES[5];
      return ok({ stage, content, state: teamState(s, t), status: st });
    }
    case 'revealCurator': {
      const t = team(s, req.token);
      if (!t) return fail('AUTH', 'Session expired.');
      if (!t.s3) return fail('LOCKED', 'This door is still locked.');
      if ((req.path || []).join('|') !== PATH.join('|')) return fail('WRONG_PATH', 'Not the way I walked it.');
      return ok({ card: PUZZLES[4] });
    }
    case 'hints': {
      const t = team(s, req.token);
      if (!t) return fail('AUTH', 'Session expired.');
      const stage = Number(req.stage);
      if (!unlocked(t).includes(stage)) return fail('LOCKED', 'This door is still locked.');
      const list = hintList(s).filter((h) => h.stage === stage);
      const nextAt = list.filter((h) => !h.released && h.mode === 'auto' && h.releaseAt).map((h) => h.releaseAt!).sort()[0] || null;
      return ok({ hints: list.filter((h) => h.released).map((h) => ({ level: h.level, text: h.text })), nextAt });
    }
    case 'submit': {
      const t = team(s, req.token);
      if (!t) return fail('AUTH', 'Your session has expired. Reload the page to open a new one.');
      const st = status(s);
      if (st.state === 'scheduled') return fail('NOT_LIVE', 'Not yet. The trail opens at launch.');
      if (st.state === 'paused') return fail('PAUSED', 'The Curator has paused the hunt. Hold on to your answers.');
      if (st.state === 'ended') return fail('ENDED', 'The hunt is over. The idea has already found its way home.');
      const stage = Number(req.stage);
      if (![1, 3, 4, 5].includes(stage)) return fail('BAD_STAGE', 'There is no such door.');
      const answer = String(req.answer ?? '').slice(0, 200);
      const n = norm(answer);
      if (!n) return fail('EMPTY', 'Say something. I am listening.');
      if (!solved(t, NEEDS[stage])) { log(t.id, stage, answer, '', 'LOCKED'); return save(fail('LOCKED', 'You skipped a door. Go back.')); }
      if (stage !== 5) {
        if (solved(t, stage)) { log(t.id, stage, answer, '', 'REPEAT'); return save(ok({ correct: true, repeat: true, message: SUCCESS[stage], next: NEXT[stage], state: teamState(s, t) })); }
        const correct = (await sha256Hex(n)) === ANSWER_HASH[stage];
        log(t.id, stage, answer, '', correct);
        if (!correct) return save(ok({ correct: false, message: [(await near(stage, n)) || GENERIC[Math.floor(Math.random() * GENERIC.length)]] }));
        (t as unknown as Json)['s' + stage] = now();
        return save(ok({ correct: true, message: SUCCESS[stage], next: NEXT[stage], solvedAt: (t as unknown as Json)['s' + stage], state: teamState(s, t) }));
      }
      const secs = parseTime(req.time);
      if (isNaN(secs)) { log(t.id, 5, answer, String(req.time ?? ''), 'INVALID'); return save(fail('BAD_TIME', 'Give me the moment as minutes:seconds, for example 0:42. This did not cost you an attempt.')); }
      if (t.s5) { log(t.id, 5, answer, String(req.time), 'REPEAT'); const ts = teamState(s, t); return save(ok({ correct: true, repeat: true, message: SUCCESS[5], finish: ts.finish, state: ts })); }
      if (!s.options.unlimitedTries && t.tries >= 5) { log(t.id, 5, answer, String(req.time), 'NO_TRIES'); return save(fail('NO_TRIES', 'You have used all 5 attempts. The idea stays with me.', { state: teamState(s, t) })); }
      t.tries += 1;
      const correct = (await sha256Hex(n)) === ANSWER_HASH[5] && (await momentIsRight(secs));
      log(t.id, 5, answer, String(req.time), correct);
      if (correct) {
        const latest = Math.max(0, ...s.teams.filter((o) => o.s5).map((o) => Date.parse(o.s5)));
        t.s5 = new Date(Math.max(Date.now(), latest + 1)).toISOString();
        t.word = n;
        const ts = teamState(s, t);
        return save(ok({ correct: true, message: SUCCESS[5], finish: ts.finish, state: ts }));
      }
      const ts = teamState(s, t);
      const reply = (await sha256Hex(n)) === ANSWER_HASH[5] ? "Right word, wrong moment. Show me you didn't guess." : (await near(5, n)) || GENERIC[Math.floor(Math.random() * GENERIC.length)];
      const tail = s.options.unlimitedTries ? 'Testing mode: attempts are not being counted.' : ts.finalTriesLeft === 1 ? 'One attempt left.' : ts.finalTriesLeft + ' attempts left.';
      return save(ok({ correct: false, state: ts, message: [reply, tail] }));
    }

    /* ------------------------------------------- organiser / testing panel */
    case 'adminLogin':
      // Locally there is nothing to protect: any password (including none) opens the room.
      if (req.password && req.password !== ADMIN_PASSWORD) { /* accepted anyway in local mode */ }
      return ok({ token: 'demo-admin' });

    /**
     * Everything the organiser panel shows about the local player.
     *
     * The speaker click path is a puzzle solution, so it is NOT part of the
     * normal response: the panel has to ask for it explicitly, which it only
     * does behind a two-step spoiler control. That keeps it out of the network
     * tab during ordinary testing.
     */
    case 'testState': {
      const t = s.teams.find((x) => x.id === PLAYER_ID) || newPlayer();
      return ok({
        state: teamState(s, t),
        status: status(s),
        options: s.options,
        ...(req.reveal ? { speakerPath: PATH } : {}),
        attempts: t.tries,
        log: s.log.filter((l) => l.teamId === t.id).slice(-40).reverse(),
      });
    }

    /** Wipe the local player's progress. Everything starts again at the bridge. */
    case 'testReset': {
      const i = s.teams.findIndex((x) => x.id === PLAYER_ID);
      const fresh = newPlayer();
      if (i >= 0) fresh.name = s.teams[i].name;
      if (i >= 0) s.teams[i] = fresh; else s.teams.unshift(fresh);
      s.log = s.log.filter((l) => l.teamId !== PLAYER_ID);
      // Hints are timed from the opening, so the clock restarts too.
      s.launchAt = new Date(Date.now() - 60000).toISOString();
      return save(ok({ state: teamState(s, fresh), status: status(s), options: s.options }));
    }

    /** Jump straight to a stage for isolated testing (marks the earlier doors solved). */
    case 'testUnlock': {
      const stage = Math.min(6, Math.max(1, Number(req.stage) || 1));
      const t = s.teams.find((x) => x.id === PLAYER_ID) || newPlayer();
      if (!s.teams.includes(t)) s.teams.unshift(t);
      const stamp = (minAgo: number) => new Date(Date.now() - minAgo * 60000).toISOString();
      t.s1 = stage >= 3 ? t.s1 || stamp(9) : '';
      t.s3 = stage >= 4 ? t.s3 || stamp(6) : '';
      t.s4 = stage >= 5 ? t.s4 || stamp(3) : '';
      t.s5 = stage >= 6 ? t.s5 || stamp(1) : '';
      if (stage < 6) t.tries = 0;
      log(t.id, stage, '[organiser unlock]', '', 'UNLOCK');
      return save(ok({ state: teamState(s, t), status: status(s), options: s.options }));
    }

    case 'testSetOptions': {
      s.options = { ...s.options, ...(req.options as Partial<DemoOptions>) };
      const t = s.teams.find((x) => x.id === PLAYER_ID) || newPlayer();
      return save(ok({ state: teamState(s, t), status: status(s), options: s.options }));
    }

    case 'testSetMode': {
      if (['AUTO', 'LIVE', 'PAUSED', 'ENDED'].includes(String(req.mode))) s.mode = req.mode;
      const t = s.teams.find((x) => x.id === PLAYER_ID) || newPlayer();
      return save(ok({ state: teamState(s, t), status: status(s), options: s.options }));
    }
    default:
      break;
  }

  if (String(req.action).startsWith('admin')) {
    if (req.token !== 'demo-admin') return fail('AUTH', 'Organiser session expired. Log in again.');
    const names: Record<string, string> = Object.fromEntries(s.teams.map((t) => [t.id, t.name]));
    switch (req.action) {
      case 'adminOverview': {
        const since = new Date(Date.now() - 15 * 60000).toISOString();
        const perStage: Json = {};
        s.log.forEach((l) => {
          const k = String(l.stage);
          perStage[k] = perStage[k] || { correct: 0, incorrect: 0 };
          if (l.correct === 'TRUE') perStage[k].correct++;
          if (l.correct === 'FALSE') perStage[k].incorrect++;
        });
        return ok({
          status: status(s),
          totals: {
            registered: s.teams.length,
            active: new Set(s.log.filter((l) => l.time >= since).map((l) => l.teamId)).size,
            started: s.teams.filter((t) => t.s1).length,
            submissions: s.log.length,
            correct: s.log.filter((l) => l.correct === 'TRUE').length,
            incorrect: s.log.filter((l) => l.correct === 'FALSE').length,
            other: s.log.filter((l) => l.correct !== 'TRUE' && l.correct !== 'FALSE').length,
          },
          stageSolves: { 1: s.teams.filter((t) => t.s1).length, 3: s.teams.filter((t) => t.s3).length, 4: s.teams.filter((t) => t.s4).length, 5: s.teams.filter((t) => t.s5).length },
          perStage,
          finishers: s.teams.filter((t) => t.s5).sort((a, b) => (a.s5 < b.s5 ? -1 : 1)).slice(0, 3).map((t, i) => ({ rank: i + 1, teamId: t.id, teamName: t.name, at: t.s5 })),
          recent: s.log.slice(-30).reverse().map((l) => ({ ...l, teamName: names[l.teamId] })),
          hints: hintList(s),
          settings: { videoUrlSet: !!config.recordingUrl, speakerPath: PATH, finalMaxTries: 5 },
        });
      }
      case 'adminTeams':
        return ok({ teams: s.teams.map((t) => ({ teamId: t.id, teamName: t.name, s1: t.s1, s3: t.s3, s4: t.s4, s5: t.s5, finalTries: t.tries, rank: rank(s, t) })) });
      case 'adminLogs': {
        const q = String(req.query || '').toLowerCase();
        let rows: Json[] = s.log.slice().reverse().map((l) => ({ ...l, teamName: names[l.teamId] || '' }));
        if (q) rows = rows.filter((l) => l.teamId.toLowerCase().includes(q) || l.teamName.toLowerCase().includes(q));
        const off = Number(req.offset) || 0;
        return ok({ total: rows.length, rows: rows.slice(off, off + (Number(req.limit) || 100)) });
      }
      case 'adminSetStatus':
        if (!['AUTO', 'LIVE', 'PAUSED', 'ENDED'].includes(req.mode)) return fail('BAD_MODE', 'Mode must be AUTO, LIVE, PAUSED or ENDED.');
        s.mode = req.mode;
        if (req.launchAt && !isNaN(Date.parse(req.launchAt))) s.launchAt = new Date(req.launchAt).toISOString();
        return save(ok({ status: status(s) }));
      case 'adminSetHint':
        s.hintOverrides[req.id] = { mode: req.mode, ...(req.text ? { text: String(req.text) } : {}) };
        return save(ok({ hints: hintList(s) }));
      case 'adminResetDemo': {
        const fresh = seed();
        write(fresh);
        return ok({});
      }
    }
  }
  return fail('UNKNOWN_ACTION', 'Unknown action.');
}
