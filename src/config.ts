/**
 * Public website configuration. Everything here ships to the browser, so it
 * must never contain answers, the speaker click path, or any stage text that a
 * player has not earned. Those live in the backend (backend/Config.gs) and, in
 * the local testing build, in src/demo/mockApi.ts as SHA-256 hashes.
 *
 * Deployment-specific values come from environment variables (see .env.example):
 *   VITE_API_URL  Apps Script web-app URL (/exec). Empty = local testing mode.
 *   VITE_ROUTER   "browser" (clean URLs) or "hash" (/#/hunt URLs).
 *   VITE_BASE     Public path the site is served from.
 */

export interface Speaker {
  /** Must match the ids used in the backend's SPEAKER_PATH. */
  id: string;
  name: string;
  talk: string;
  description: string;
  /** The real event the talk was given at, e.g. "TED2006" or "TEDxHouston". */
  event: string;
  year: number;
  /** One-word topic, shown as a quiet tag on the card. */
  topic: string;
  /** Portrait in /public/speakers/. */
  photo: string;
  /**
   * The archive's record for this talk: accession code, shelfmark, the short
   * title it was catalogued under, and the state of its transcript.
   *
   * Most of these were filed by the events team and read like archive data.
   * Four of them do not. Nothing in the markup marks which four, and no two
   * of the four are wrong in the same field.
   */
  record: { ref: string; shelfmark: string; catalogued: string; transcript: string };
}

export const config = {
  /** The wordmark is rendered as KRYPT · Φ · S: the phi is the Curator's mark. */
  brandLead: 'KRYPT',
  brandPhi: 'Φ',
  brandTail: 'S',
  brandPlain: 'KRYPTOS',
  eventName: 'Crescent',
  caseName: 'THE MISSING IDEA',
  caseNumber: 'CASE FILE 001',
  huntSubtitle: 'A DIGITAL TREASURE HUNT',
  curatorLine: "An idea isn't worth spreading until someone works to find it.",

  eventDateLabel: 'OPEN NOW',
  launchTimeLabel: 'no sign-in required',
  /** Fallback launch time, used only until the backend answers. */
  launchAt: '2020-01-01T18:00:00+05:30',

  contactEmail: 'hunt@kryptos.live',
  talksUrl: 'https://www.ted.com/talks',
  organisingTeam: [
    { name: '[Organiser name]', role: 'Hunt lead' },
    { name: '[Organiser name]', role: 'Puzzles and story' },
    { name: '[Organiser name]', role: 'Web and backend' },
  ],
  copyrightHolder: 'Crescent',
  licenseLine: 'Five doors, one idea, and nothing to sign in to.',

  /**
   * The speaker directory. These are real TED and TEDx talks; the portraits are
   * the official stills from each talk's page on ted.com. The display order is
   * fixed: the recording refers to these cards by position, so changing the
   * order would break Stage 4.
   */
  speakers: [
    {
      id: 'speaker-1',
      name: 'Simon Sinek',
      talk: 'How great leaders inspire action',
      description: 'A simple model for inspirational leadership that starts with a golden circle and one question: why? His examples run from Apple to the Wright brothers.',
      event: 'TEDxPuget Sound',
      year: 2009,
      topic: 'Leadership',
      photo: 'speakers/simon-sinek.jpg',
      record: { ref: 'TX-09-0114', shelfmark: 'TX-09-A3', catalogued: 'Start with why', transcript: 'Complete' },
    },
    {
      id: 'speaker-2',
      name: 'Brené Brown',
      talk: 'The power of vulnerability',
      description: 'A researcher of human connection shares a deep insight from her work, one that sent her on a personal quest to know herself as well as to understand humanity.',
      event: 'TEDxHouston',
      year: 2010,
      topic: 'Connection',
      photo: 'speakers/brene-brown.jpg',
      record: { ref: 'TX-10-0231', shelfmark: 'TX-10-B7', catalogued: 'On vulnerability', transcript: 'Complete' },
    },
    {
      id: 'speaker-3',
      name: 'Sir Ken Robinson',
      talk: 'Do schools kill creativity?',
      description: 'An entertaining and profoundly moving case for an education system that nurtures creativity rather than undermining it.',
      event: 'TED2006',
      year: 2006,
      topic: 'Creativity',
      photo: 'speakers/ken-robinson.jpg',
      record: { ref: 'TD-06-0007', shelfmark: 'TD-06-A1', catalogued: 'Schools and creativity', transcript: 'Complete' },
    },
    {
      id: 'speaker-4',
      name: 'Amy Cuddy',
      talk: 'Your body language may shape who you are',
      description: 'Body language affects how others see us, and a social psychologist argues it may also change how we see ourselves.',
      event: 'TEDGlobal',
      year: 2012,
      topic: 'Psychology',
      photo: 'speakers/amy-cuddy.jpg',
      record: { ref: 'TG-12-0486', shelfmark: 'TG-12-C4', catalogued: 'Posture and power', transcript: 'Complete' },
    },
    {
      id: 'speaker-5',
      name: 'Pranav Mistry',
      talk: 'The thrilling potential of SixthSense technology',
      description: 'Tools that let the physical world interact with the world of data, including a deep look at the SixthSense device and a paradigm-shifting paper laptop.',
      event: 'TEDIndia',
      year: 2009,
      topic: 'Interfaces',
      photo: 'speakers/pranav-mistry.jpg',
      record: { ref: 'TI-09-0092', shelfmark: 'FWNWJ-09', catalogued: 'SixthSense', transcript: 'Complete' },
    },
    {
      id: 'speaker-6',
      name: 'Jill Bolte Taylor',
      talk: 'My stroke of insight',
      description: 'A brain scientist had a massive stroke and watched her own brain functions shut down one by one: motion, speech, self-awareness.',
      event: 'TED2008',
      year: 2008,
      topic: 'Neuroscience',
      photo: 'speakers/jill-bolte-taylor.jpg',
      record: { ref: 'TD-08-0051', shelfmark: 'TD-08-B2', catalogued: 'Stroke of insight', transcript: 'Gap at 04:12 — KHGCW' },
    },
    {
      id: 'speaker-7',
      name: 'Tim Urban',
      talk: 'Inside the mind of a master procrastinator',
      description: 'A journey through YouTube binges, Wikipedia rabbit holes and bouts of staring out of the window, and an argument for thinking harder about what we put off.',
      event: 'TED2016',
      year: 2016,
      topic: 'Behaviour',
      photo: 'speakers/tim-urban.jpg',
      record: { ref: 'KHWSCWJ', shelfmark: 'TD-16-D1', catalogued: 'On putting things off', transcript: 'Complete' },
    },
    {
      id: 'speaker-8',
      name: 'Julian Treasure',
      talk: 'How to speak so that people want to listen',
      description: 'A sound expert demonstrates the how-tos of powerful speaking, from vocal exercises to speaking with empathy.',
      event: 'TEDGlobal',
      year: 2013,
      topic: 'Sound',
      photo: 'speakers/julian-treasure.jpg',
      record: { ref: 'TG-13-0533', shelfmark: 'TG-13-A8', catalogued: 'OZG', transcript: 'Complete' },
    },
  ] as Speaker[],

  /** The recording, served from /public/media/. */
  recordingUrl: 'media/curator-recording.mp4',
  recordingPoster: 'media/curator-recording-poster.jpg',
  recordingLength: 120,

  leaderboardRefreshSeconds: 30,
  hintRefreshSeconds: 60,
  statusRefreshSeconds: 30,

  apiUrl: (import.meta.env.VITE_API_URL as string | undefined)?.trim() || '',
  router: (import.meta.env.VITE_ROUTER === 'hash' ? 'hash' : 'browser') as 'hash' | 'browser',
};

/** Resolves an asset in /public against the deployed base path. */
export const asset = (p: string) => `${import.meta.env.BASE_URL}${p.replace(/^\//, '')}`;

export const STAGE_TITLES: Record<number, string> = {
  1: 'THE BRIDGE AT MIDNIGHT',
  2: "THE CURATOR'S RECORDING",
  3: 'WHAT THE CURATOR WROTE',
  4: 'THE SPEAKER WHO NEVER SPOKE',
  5: "THE CURATOR'S CONFESSION",
};

/** One line of context per stage, safe to show before the stage is solved. */
export const STAGE_BRIEFS: Record<number, string> = {
  1: 'Four speakers, one lantern, and a bridge that collects its toll in minutes.',
  2: 'Two minutes recovered from the Curator’s laptop. Nothing on that screen is an accident, and nothing on it is complete.',
  3: 'Four records in the speaker archive are wrong, and they are wrong in the same way.',
  4: 'Our lineup has a seat nobody filled. The recording already showed you how to reach it.',
  5: 'A word, and the exact moment it existed. Both are already in your hands.',
};

/**
 * THE CASE NOTES — the four short pages between the five stages.
 *
 * Each one exists to answer three questions and nothing else: what the player
 * just found, why it matters, and where to look next. None of them contains
 * an answer, a method, or a count of anything.
 */
export interface CaseNote {
  index: number;
  /** Which stage's light the page is lit in. */
  stage: number;
  kicker: string;
  title: string;
  body: string[];
  cta: string;
  to: string;
  aside?: string;
}

export const CASE_NOTES: Record<number, CaseNote> = {
  1: {
    index: 1,
    stage: 2,
    kicker: 'Recovered evidence',
    title: 'What they left on the bridge',
    body: [
      'The four speakers reached the venue. Whoever was waiting for them did not.',
      'A laptop was found on the far bank at 23:41, still awake, still recording its own screen. Our people pulled two minutes off it before the battery went. It is the only thing in this case that the Curator did not have time to tidy.',
      'Watch it the way you would watch a stranger work: not for what is written, but for what they do, and the order they do it in.',
    ],
    cta: 'Open the recording',
    to: '/hunt/recording',
    aside: 'Two minutes. Nothing in it is an accident.',
  },
  2: {
    index: 2,
    stage: 3,
    kicker: 'An incomplete archive',
    title: 'The programme has been edited',
    body: [
      'We checked the running order against the archive this morning. They do not match, and the archive is the one that has been changed.',
      'Four of the eight talks have a record that is wrong — not missing, not blank, wrong, and wrong in the same way as each other. Whoever did it did not delete anything. They replaced it, which is a far more confident thing to do.',
      'Open the archive and read the records, not the biographies. Then read them again in a different order.',
    ],
    cta: 'Open the speaker archive',
    to: '/speakers',
    aside: 'Every record opens from a card.',
  },
  3: {
    index: 3,
    stage: 4,
    kicker: 'The missing name',
    title: 'Somebody was taken off the list',
    body: [
      'So the archive was not vandalised. It was corrected — by someone who believed a name on it did not belong there, and who removed it cleanly enough that nobody noticed for a year.',
      'There is a seat in this year’s programme that was never filled and never explained. The recording already showed you how to reach it: the Curator went to this same archive, opened four cards, and closed them again. That was not browsing.',
      'Go back and do what they did, in the order they did it.',
    ],
    cta: 'Return to the archive',
    to: '/speakers',
    aside: 'Watch the recording again if you need the order.',
  },
  4: {
    index: 4,
    stage: 5,
    kicker: 'The Curator’s last note',
    title: 'One more thing is still on that laptop',
    body: [
      'You have a name now, and a shape, and the length of both. What you do not have is the idea itself, which was the only thing anybody actually lost.',
      'The Curator says it never left the recording. Four frames, they say — placed where nobody looks, at a moment you can work out rather than find.',
      'Read the confession first. Everything you need to put a time on it is already on your evidence board.',
    ],
    cta: 'Read the confession',
    to: '/hunt/confession',
    aside: 'The recording is still open under Evidence.',
  },
};

/** Where each stage lives on the site. */
export const STAGE_ROUTES: Record<number, string> = {
  1: '/hunt',
  2: '/hunt/recording',
  3: '/hunt/recording',
  4: '/speakers',
  5: '/hunt/confession',
};
