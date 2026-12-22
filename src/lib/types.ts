export type HuntState = 'scheduled' | 'live' | 'paused' | 'ended';
export type HuntMode = 'AUTO' | 'LIVE' | 'PAUSED' | 'ENDED';

export interface HuntStatus {
  ok: true;
  state: HuntState;
  mode: HuntMode;
  launchAt: string;
  openedAt: string;
  eventName?: string;
  serverTime?: string;
}

export interface Fragment {
  stage: number;
  label: string;
  value: string;
}

export interface Finish {
  at: string;
  rank: number | null;
  teamName: string;
  /** The recovered idea. Only sent to teams that have solved the final stage. */
  word: string;
  lines: string[];
}

export interface TeamState {
  teamId: string;
  teamName: string;
  solved: Record<'1' | '3' | '4' | '5', string | null>;
  unlocked: number[];
  fragments: Fragment[];
  finalTriesLeft: number;
  /** Local testing build: the five-attempt limit on the final answer is off. */
  unlimitedTries?: boolean;
  finish: Finish | null;
}

/** Local testing options, surfaced in the organiser panel. */
export interface TestOptions {
  unlimitedTries: boolean;
  allHints: boolean;
}

export interface TestStateResult {
  state: TeamState;
  status: HuntStatus;
  options: TestOptions;
  speakerPath?: string[];
  attempts?: number;
  log?: LogRow[];
}

export interface ApiError {
  ok: false;
  error: string;
  message: string;
  launchAt?: string;
  state?: TeamState;
  serverTime?: string;
}

export type ApiResult<T> = (T & { ok: true; serverTime?: string }) | ApiError;

export interface LoginResult { token: string; state: TeamState; status: HuntStatus }
export interface MeResult { state: TeamState; status: HuntStatus }

export type PuzzleBlock =
  | { t: 'p'; text: string }
  | { t: 'rule'; text: string }
  | { t: 'speed'; name: string; text: string }
  | { t: 'key'; text: string }
  | { t: 'sig'; text: string };

export interface CuratorCard {
  name: string;
  talk: string;
  duration: string;
  riddle: string[];
  instruction: string;
}

export interface StageContent {
  1: { title: string; blocks: PuzzleBlock[] };
  2: { title: string; videoUrl: string; caption: string; prompt: string };
  3: { title: string; videoUrl: string; caption: string; prompt: string };
  4: { pathLength: number; pathSalt: string; pathHash: string; card: CuratorCard | null };
  5: { title: string; lines: string[]; signature: string };
}

export interface StageResult<S extends keyof StageContent> {
  stage: S;
  content: StageContent[S];
  state: TeamState;
  status: HuntStatus;
}

export interface SubmitResult {
  correct: boolean;
  repeat?: boolean;
  message: string[];
  next?: string;
  solvedAt?: string;
  finish?: Finish | null;
  state?: TeamState;
}

export interface HintsResult {
  hints: { level: number; text: string }[];
  nextAt: string | null;
}

export interface LeaderboardRow {
  rank: number;
  team: string;
  stage: number;
  solved: number;
  finished: boolean;
  finishedAt: string | null;
  lastSolveAt: string | null;
}

export interface LeaderboardResult {
  updatedAt: string;
  totalTeams: number;
  finishedTeams: number;
  rows: LeaderboardRow[];
  status: HuntStatus;
}

export interface LogRow {
  time: string;
  teamId: string;
  teamName?: string;
  stage: number | string;
  answer: string;
  timestamp: string;
  correct: string;
}

export interface AdminHint {
  id: string;
  stage: number;
  level: number;
  minutes: number;
  text: string;
  mode: 'auto' | 'released' | 'hidden';
  releaseAt: string | null;
  released: boolean;
}

export interface AdminOverview {
  status: HuntStatus;
  totals: { registered: number; active: number; started: number; submissions: number; correct: number; incorrect: number; other: number };
  stageSolves: Record<'1' | '3' | '4' | '5', number>;
  perStage: Record<string, { correct: number; incorrect: number }>;
  finishers: { rank: number; teamId: string; teamName: string; at: string }[];
  recent: LogRow[];
  hints: AdminHint[];
  settings: { videoUrlSet: boolean; speakerPath: string[]; finalMaxTries: number };
}

export interface AdminTeam {
  teamId: string;
  teamName: string;
  s1: string;
  s3: string;
  s4: string;
  s5: string;
  finalTries: number;
  rank: number | null;
}
