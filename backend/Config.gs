/**
 * THE MISSING IDEA — server-side configuration.
 *
 * Everything in this file stays on Google's servers. The website never sees
 * answers, the speaker click path, the video URL or any stage text until a
 * team has earned it. Edit values here, then deploy a NEW VERSION of the
 * web app (Deploy -> Manage deployments -> Edit -> Version: New version).
 *
 * Values that change on event day (launch time, hunt status, video URL,
 * hints) are better changed from the organiser dashboard or Script
 * Properties, which take effect without redeploying.
 */

var CONFIG = {
  // Leave empty when this script is bound to the HUNT CONTROL sheet
  // (Extensions -> Apps Script). Otherwise paste the spreadsheet ID.
  SPREADSHEET_ID: '',

  EVENT_NAME: '[YOUR EVENT NAME]',

  // Fallback launch time. The dashboard / Script Property LAUNCH_AT wins.
  DEFAULT_LAUNCH_AT: '2027-01-15T18:00:00+05:30',

  // Fallback video URL (YouTube, Google Drive or direct .mp4).
  // The Script Property VIDEO_URL wins, so you can swap it without redeploying.
  VIDEO_URL: '',

  // The four speaker cards clicked in the recording, in order. These ids
  // must match the `id` fields of the speakers in the website's src/config.ts.
  // Script Property SPEAKER_PATH (comma separated) wins if set.
  SPEAKER_PATH: ['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2'],

  SESSION_HOURS: 12,
  ADMIN_SESSION_HOURS: 8,
  FINAL_MAX_TRIES: 5,
  FINAL_TOLERANCE_SECONDS: 1,
  LOGIN_MAX_FAILS: 6,          // per Team ID, then locked for LOGIN_LOCK_MINUTES
  LOGIN_LOCK_MINUTES: 15,
  ADMIN_MAX_FAILS: 8,
  SUBMIT_MAX_PER_MINUTE: 20,   // per team, all stages together
  LOCK_WAIT_MS: 20000,
  LEADERBOARD_CACHE_SECONDS: 15,
  TEAMS_CACHE_SECONDS: 8,
  ACTIVE_WINDOW_MINUTES: 15,   // "currently participating" on the dashboard
};

/** Accepted answers are compared after removing everything except A-Z and 0-9. */
var STAGES = {
  1: {
    needs: 0,
    answers: ['IDEA18'],
    next: 'recording',
    success: [
      'Fragment recovered: an IDEA. Toll paid: 18 minutes. Keep that number. This bridge always collects twice.',
      'I have been running eighteen minutes behind for as long as anyone has known me. It is in everything I touch \u2014 the running order, the archive, the way I put a word down on paper. Nothing I write ever arrives when it should.',
      'Last night someone recorded their screen on our event laptop. We recovered the file. Watch the hand, not the screen.',
    ],
  },
  3: {
    needs: 1,
    answers: ['FINDTHESPEAKERWHONEVERSPOKE'],
    next: 'speakers',
    success: [
      'Six words, scattered through four records, in an order I chose precisely because it was not the order they go in.',
      "The archive will open for you now. Our lineup has a seat nobody filled, and you have already watched me reach it: four cards, opened in an order I chose. Do what I did.",
    ],
  },
  4: {
    needs: 3,
    answers: ['REDCIRCLE'],
    next: 'confession',
    success: [
      'You stood where every speaker stands. Nine letters, remember them. One door left.',
    ],
  },
};

var FINAL = {
  needs: 4,
  word: 'ECHO',
  seconds: 87, // 1:27
  success: [
    'The idea was never stolen.',
    'You carried it across a bridge, found it on a screen I left running, read six words I had quietly broken apart, and stood with it in the circle.',
    "An idea that's passed from hand to hand doesn't disappear.",
    'It comes back as an echo.',
    "You didn't find the idea.",
    'You spread it.',
  ],
};

/** Curator replies for tempting wrong answers. `exact` is compared after normalising. */
var NEAR_MISSES = {
  1: [
    { exact: 'LANTERN18', reply: "The lantern is only the light. Look at who's holding it." },
    { exact: 'IDEA19', reply: "They made it across, but a minute late for the talk. There's a faster way." },
    { exact: 'LANTERN19', reply: 'Late, and looking at the wrong thing. Start again.' },
    { exact: 'IDEA', reply: 'You know what they carry. Now tell me how long it took.' },
    { exact: '18', reply: 'Right on time. But what are they carrying?' },
    { pattern: '17', reply: 'Not even the fastest speaker beats physics. Check your trips.' },
  ],
  3: [
    { exact: 'LZWKHGCWXAFVOZGFWNWJKHWSCWJ', reply: "You have copied the screen out. That is not the same as reading it. Every letter in those six is still running late." },
    { exact: 'THESPOKEFINDWHONEVERSPEAKER', reply: "All six, and every letter right. But you have trusted me to put them in order, and the order was the other half of the lie." },
    { exact: 'UIFTQPLFGJOEXIPOFWFSTQFBLFS', reply: "One place short, and the whole sentence lies to you. How late did I say I was?" },
    { exact: 'SGDRONJDEHMCVGNMDUDQRODZJDQ', reply: "One place too far. You have overpaid me." },
    { exact: 'YMJXUTPJKNSIBMTSJAJWXUJFPJW', reply: "Thirteen is the number people reach for when they have not been told one. You were told one, on a bridge." },
    { exact: 'SPEAKERWHONEVERSPOKE', reply: "Four of the six, and in the right order. The two you have dropped are the two that turn it from a description into an instruction." },
    { exact: 'FINDTHESPEAKER', reply: "That is the beginning of it, and the beginning is the part I did not have to hide. Keep going." },
    { exact: 'FINDTHESPEAKERWHONEVER', reply: "Almost all of it. One of the six is still sitting there as I left it." },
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
    { exact: 'SPARK', reply: 'A spark goes out. The thing I hid comes back. And you have not given me a moment.' },
    { exact: 'LANTERN', reply: 'That is only the toll. The minute matters too.' },
    { exact: 'BRIDGE', reply: 'Right second, wrong minute. Who crossed fastest, and alone?' },
  ],
};

var GENERIC_WRONG = [
  'No. Look again.',
  'That is not what I left you.',
  'Wrong door. Try another key.',
  'Every guess is logged. Make the next one count.',
  'Cold. Very cold.',
];

/** The Idea Ledger: shown to a team only once it has solved the stage. */
var FRAGMENTS = {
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

/** Stage text, served only to teams that have unlocked the stage. */
var PUZZLES = {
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
      'Two minutes and six seconds, recovered from the Curator’s laptop at 23:41, the night the closing talk disappeared from the servers.',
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

/**
 * Default hint schedule. `minutes` counts from the moment the stage first
 * opened for ANY team (stage 1: launch; stage 3: first Stage 1 solve;
 * stage 4: first Stage 3 solve; stage 5: first Stage 4 solve), so every team
 * sees a hint at the same moment. Organisers can force-release, hide or
 * rewrite any hint from the dashboard.
 */
var HINTS = [
  { id: 'h1-1', stage: 1, level: 1, minutes: 20, text: 'Slow walkers waste the least time when they waste it together.' },
  { id: 'h1-2', stage: 1, level: 2, minutes: 35, text: 'Somebody has to carry the lantern back, and it should always be somebody cheap.' },
  { id: 'h1-3', stage: 1, level: 3, minutes: 50, text: 'Ira and Dev go over first. Then ask yourself who walks the lantern back, and why it is not Ira every time.' },
  { id: 'h3-1', stage: 3, level: 1, minutes: 20, text: 'Pause the recording on each of the four cards it opens. Every one has a catalogue record under the talk, and the four fields in it should all look like the same kind of thing.' },
  { id: 'h3-2', stage: 3, level: 2, minutes: 35, text: 'Six of those field values are not what that field is for. They are spread across the four records and no two cards carry them in the same fields, so read every field on every card the Curator opened.' },
  { id: 'h3-3', stage: 3, level: 3, minutes: 50, text: 'Each of the six is a word running late, by exactly as many places as the bridge cost you. Walk every letter back that far, then put the six in an order the recording never showed you — the order a person would say them in.' },
  { id: 'h4-1', stage: 4, level: 1, minutes: 20, text: 'I do not click at random. I never have.' },
  { id: 'h4-2', stage: 4, level: 2, minutes: 35, text: 'Repeat my four clicks on the Speakers page, in the order I made them, without opening anything else in between.' },
  { id: 'h4-3', stage: 4, level: 3, minutes: 50, text: 'Every speaker stands on the same shape. What colour is it, and what shape is it?' },
  { id: 'h5-1', stage: 5, level: 1, minutes: 20, text: 'The answer has been inside my recording since the first time you played it.' },
  { id: 'h5-2', stage: 5, level: 2, minutes: 35, text: 'Two of your three numbers belong to the seconds. One of them is a toll, the other is a length.' },
  { id: 'h5-3', stage: 5, level: 3, minutes: 50, text: 'Fastest crosser gives you the minute. The toll plus the letters of the name gives you the seconds. Then pause the recording there and step through it one frame at a time.' },
];
