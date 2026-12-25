/**
 * SERVER-ONLY GAME CONTENT.
 *
 * Nothing in this file is ever sent to a browser except through the narrow
 * responses the `game` function builds: the accepted answers, the speaker
 * click path and the final timestamp live here and nowhere else. Deploying the
 * Edge Functions is the only way to change them.
 *
 * Answers are compared after normalising to A-Z0-9, so capitals, spaces and
 * punctuation never matter to a participant.
 */

/**
 * THE ANSWERS, AND HOW TO TAKE THEM OUT OF THE REPOSITORY.
 *
 * The values below are the ones this event was built around, and they work as
 * they stand. But a public Git repository is a published document: a participant
 * who finds it can read them here, and in `backend/Config.gs`, which has carried
 * them in plain text since the first commit.
 *
 * If that matters for your event — and for a competition with a leaderboard it
 * probably does — override them with Edge Function secrets, which live only in
 * Supabase and appear in no file:
 *
 *   supabase secrets set KRYPTOS_ANSWERS='{"1":["IDEA18"],"3":["FINDTHESPEAKERWHONEVERSPOKE"],"4":["REDCIRCLE"],"5":["ECHO"]}'
 *   supabase secrets set KRYPTOS_SPEAKER_PATH='speaker-3,speaker-1,speaker-4,speaker-2'
 *   supabase secrets set KRYPTOS_FINAL_SECONDS=87
 *   supabase functions deploy game
 *
 * Then replace the literals below with placeholders, commit that, and the
 * answers exist in exactly one place that is not public. See SETUP.md step 14.
 *
 * Note that the overrides must still match the puzzle: the shift is the bridge
 * toll, the click order is what the recording shows, and the final second is
 * 60 + the toll + the letters in the Stage 4 answer. Changing an answer without
 * re-rendering the recording breaks the game, and `npm run test:logic` will say
 * so.
 */
function answersFromEnv(): Record<number, string[]> | null {
  const raw = Deno.env.get('KRYPTOS_ANSWERS');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    const out: Record<number, string[]> = {};
    for (const [stage, list] of Object.entries(parsed)) {
      out[Number(stage)] = list.map((a) => String(a).toUpperCase().replace(/[^A-Z0-9]/g, ''));
    }
    if (![1, 3, 4, 5].every((s) => out[s]?.length)) throw new Error('every stage needs at least one answer');
    return out;
  } catch (e) {
    // A malformed override would silently refuse every correct answer, which is
    // the worst possible way to find out. Fail loudly in the logs and fall back.
    console.error('KRYPTOS_ANSWERS could not be read; falling back to the built-in answers.', e);
    return null;
  }
}

export const STAGE_ANSWERS: Record<number, string[]> = answersFromEnv() ?? {
  1: ['IDEA18'],
  3: ['FINDTHESPEAKERWHONEVERSPOKE'],
  4: ['REDCIRCLE'],
  5: ['ECHO'],
};

/** The four cards the Curator opens on camera, in the order they are opened. */
const DEFAULT_SPEAKER_PATH = ['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2'];
const pathOverride = (Deno.env.get('KRYPTOS_SPEAKER_PATH') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
export const SPEAKER_PATH = pathOverride.length === DEFAULT_SPEAKER_PATH.length
  ? pathOverride
  : DEFAULT_SPEAKER_PATH;

/** The moment the recovered idea is on screen: 1:27, with a second either side. */
export const FINAL_SECONDS = Number(Deno.env.get('KRYPTOS_FINAL_SECONDS')) || 87;
export const FINAL_TOLERANCE_SECONDS = Number(Deno.env.get('KRYPTOS_FINAL_TOLERANCE')) || 1;

/** Which stage must already be solved before a stage will accept an answer. */
export const STAGE_REQUIRES: Record<number, number> = { 1: 0, 3: 1, 4: 3, 5: 4 };

/** Where a solved stage sends the participant next. */
export const STAGE_NEXT: Record<number, string> = { 1: 'recording', 3: 'speakers', 4: 'confession' };

export const SUCCESS: Record<number, string[]> = {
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
 * Replies to the wrong answers that are worth a reply. Each one confirms that
 * the Curator is reading, and corrects the participant's aim without naming
 * anything. `exact` is compared against the normalised guess.
 */
export const NEAR_MISSES: Record<number, { exact?: string; pattern?: RegExp; reply: string }[]> = {
  1: [
    { exact: 'LANTERN18', reply: 'The lantern is only the light. Look at who is holding it.' },
    { exact: 'IDEA19', reply: 'They get across, and the doors shut in their faces. There is a faster way than that.' },
    { exact: 'LANTERN19', reply: 'Late, and looking at the wrong thing. Start again at the near bank.' },
    { exact: 'IDEA', reply: 'You know what they carry. Now tell me what it cost them.' },
    { exact: '18', reply: 'Right on time. But what are they carrying?' },
    { pattern: /17/, reply: 'Not even the fastest of them beats arithmetic. Count your trips again, including the ones that go back.' },
  ],
  3: [
    // The six field values copied straight off the screen, in the order the
    // recording opens them: still running eighteen places late.
    { exact: 'LZWKHGCWXAFVOZGFWNWJKHWSCWJ', reply: 'You have copied the screen out. That is not the same as reading it. Every letter in those six is still running late.' },
    // Every letter walked back correctly, but left in the recording's order.
    { exact: 'THESPOKEFINDWHONEVERSPEAKER', reply: 'All six, and every letter right. But you have trusted me to put them in order, and the order was the other half of the lie.' },
    { exact: 'UIFTQPLFGJOEXIPOFWFSTQFBLFS', reply: 'One place short, and the whole sentence lies to you. How late did I say I was?' },
    { exact: 'SGDRONJDEHMCVGNMDUDQRODZJDQ', reply: 'One place too far. You have overpaid me.' },
    { exact: 'YMJXUTPJKNSIBMTSJAJWXUJFPJW', reply: 'Thirteen is the number people reach for when they have not been told one. You were told one, on a bridge.' },
    { exact: 'SPEAKERWHONEVERSPOKE', reply: 'Four of the six, and in the right order. The two you have dropped are the two that turn it from a description into an instruction.' },
    { exact: 'FINDTHESPEAKER', reply: 'That is the beginning of it, and the beginning is the part I did not have to hide. Keep going.' },
    { exact: 'FINDTHESPEAKERWHONEVER', reply: 'Five of the six. The word you have dropped is the one the whole sentence was built to arrive at.' },
    { exact: 'FINDTHESPEAKERWHONEVERSPOKEN', reply: 'Every letter right, and one too many. Read the last of the six again.' },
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

export const GENERIC_WRONG = [
  'No. Look again.',
  'That is not what I left you.',
  'Wrong door. Try another key.',
  'Every guess is logged. Make the next one count.',
  'Cold. Very cold.',
];

/** The evidence board. A stage's items only exist once that stage is solved. */
export const FRAGMENTS: Record<number, { label: string; value: string }[]> = {
  1: [
    { label: 'What the four were carrying', value: 'IDEA' },
    { label: 'The toll at the bridge', value: '18 MINUTES' },
  ],
  3: [
    { label: 'Records the Curator had got at', value: 'FOUR' },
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

/** Stage text. Sent only once the participant has unlocked the stage. */
export const PUZZLES: Record<number, unknown> = {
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

/** Normalises an answer the way every comparison in this backend does. */
export function normalise(input: unknown): string {
  return String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Parses "1:27", "87", "1m27s" and friends into seconds. NaN if unreadable. */
export function parseTimecode(raw: unknown): number {
  const s = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return NaN;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/))) return +m[1] * 3600 + +m[2] * 60 + +m[3];
  if ((m = s.match(/^(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/))) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d{1,3}) ?m(?:in(?:ute)?s?)? ?(\d{1,2}(?:\.\d+)?) ?s?(?:ec(?:ond)?s?)?$/))) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d{1,2})\.(\d{2})$/)) && +m[2] < 60) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d{1,4}(?:\.\d+)?) ?(?:s|sec|secs|second|seconds)?$/))) return +m[1];
  return NaN;
}

/** The Curator's reply to a wrong answer: a pointed one if it earns one. */
export function wrongReply(stage: number, normalised: string): string {
  for (const n of NEAR_MISSES[stage] ?? []) {
    if (n.exact && n.exact === normalised) return n.reply;
    if (n.pattern && n.pattern.test(normalised)) return n.reply;
  }
  return GENERIC_WRONG[Math.floor(Math.random() * GENERIC_WRONG.length)];
}
