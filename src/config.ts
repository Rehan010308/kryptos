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
   * The archive's accession code for this talk. Seven of them were filed by
   * the events team and read like accession codes. One was filed by the
   * Curator, who does not file things in English. Nothing marks which.
   */
  ref: string;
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
      ref: 'TX-09-0114',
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
      ref: 'TX-10-0231',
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
      ref: 'TD-06-0007',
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
      ref: 'TG-12-0486',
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
      ref: 'TI-09-0092',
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
      ref: 'TD-08-0051',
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
      ref: 'TD-16-0620',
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
      ref: 'KHGCW',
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
  3: 'Nothing on that laptop is named in English. The Curator says that is not carelessness.',
  4: 'Our lineup has a seat nobody filled, and the recording already showed you how to reach it.',
  5: 'A word, and the exact moment it existed. Both are already in your hands.',
};

/** Where each stage lives on the site. */
export const STAGE_ROUTES: Record<number, string> = {
  1: '/hunt',
  2: '/hunt/recording',
  3: '/hunt/recording',
  4: '/speakers',
  5: '/hunt/confession',
};
