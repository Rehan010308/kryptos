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
  /** The competition length in seconds. 3600 in production. */
  durationSeconds?: number;
  /** Hints allowed per participant for the whole competition. */
  hintAllowance?: number;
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
  /** Seconds from the start of the attempt to the accepted final answer. */
  totalSeconds?: number;
  /** Whether that happened inside the time limit the participant was given. */
  withinLimit?: boolean;
  hintsUsed?: number;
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
  /**
   * The competition attempt. Null before the participant has pressed Begin,
   * and absent entirely in the no-backend testing build.
   */
  competition?: Competition | null;
  /** The three-hint allowance and every request made against it. */
  hints?: HintAllowance;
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
  /**
   * The click path is never sent. The hash-and-salt pair exists only in the
   * no-backend testing build, where there is no server to ask; against a real
   * backend the website posts its four clicks and is told yes or no.
   */
  4: { pathLength: number; pathSalt?: string; pathHash?: string; card: CuratorCard | null };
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
  rank: number | null;
  team: string;
  stage: number;
  /** Stages solved. The testing build counts them; the competition ranks on time. */
  solved?: number;
  finished: boolean;
  finishedAt: string | null;
  lastSolveAt?: string | null;
  /** Total competition time, in seconds. Null until the participant finishes. */
  totalSeconds?: number | null;
  hintsUsed?: number;
  /** False when the participant finished only after an organiser's grant. */
  withinLimit?: boolean;
  status?: SessionStatus;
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

/* ------------------------------------------------------------------------
 * THE COMPETITION
 *
 * Everything below is written by the backend from the database's own clock.
 * Nothing here is ever computed from the participant's local time, which is
 * why the countdown survives a refresh, a new device and a tampered clock.
 * ---------------------------------------------------------------------- */

export type SessionStatus = 'active' | 'completed' | 'expired' | 'abandoned';

export interface Competition {
  sessionId: string;
  /** Server timestamp of the moment the participant pressed Begin. */
  startedAt: string;
  /** startedAt + the event's length, plus any audited organiser grant. */
  deadlineAt: string;
  /** The deadline before any grant, used to judge "finished inside the hour". */
  baseDeadlineAt: string;
  completedAt: string | null;
  expiredAt: string | null;
  status: SessionStatus;
  currentStage: number;
  durationSeconds: number;
  extraSeconds: number;
}

export type HintStatus = 'pending' | 'sent' | 'rejected' | 'cancelled';

export interface HintRecord {
  id: string;
  stage: number;
  requestedAt: string;
  status: HintStatus;
  respondedAt: string | null;
  /** Present only once an organiser has actually sent it. */
  content: string | null;
}

export interface HintAllowance {
  allowance: number;
  used: number;
  pending: number;
  remaining: number;
  history: HintRecord[];
}

/* ------------------------------------------------- organiser dashboard */

export interface OrganiserIdentity {
  id: string;
  email: string | null;
  role: string;
}

export interface EventSettings {
  event_code: string;
  mode: HuntMode;
  duration_seconds: number;
  hint_allowance: number;
  final_max_tries: number;
  opened_at: string;
}

export interface ParticipantRow {
  sessionId: string;
  playerId: string;
  name: string;
  status: SessionStatus;
  currentStage: number;
  startedAt: string;
  deadlineAt: string;
  completedAt: string | null;
  totalSeconds: number | null;
  withinLimit: boolean;
  hintsUsed: number;
  hintsPending: number;
  extraSeconds: number;
  lastActivityAt: string;
  elapsedSeconds: number;
  remainingSeconds: number;
  rank: number | null;
}

export interface LiveOverview {
  settings: EventSettings;
  status: { state: HuntState; mode: HuntMode; eventName: string };
  totals: {
    registered: number;
    started: number;
    active: number;
    recentlyActive: number;
    completed: number;
    expired: number;
    hintRequests: number;
    hintsPending: number;
  };
  byStage: Record<string, number>;
  recent: {
    id: string;
    session_id: string;
    stage_number: number;
    submitted_at: string;
    is_correct: boolean;
    answer_text: string | null;
    outcome: string;
    name: string;
  }[];
}

export interface HintQueueItem {
  id: string;
  sessionId: string;
  name: string;
  stage: number;
  currentStage: number | null;
  sessionStatus: SessionStatus | null;
  deadlineAt: string | null;
  requestedAt: string;
  status: HintStatus;
  content: string | null;
  respondedAt: string | null;
  hintsUsed: number;
  hintsRemaining: number;
}

export interface StageProgressRow {
  stage_number: number;
  unlocked_at: string;
  completed_at: string | null;
  completion_duration: number | null;
  attempts_count: number;
  status: string;
}

export interface SubmissionRow {
  id: string;
  stage_number: number;
  submitted_at: string;
  is_correct: boolean;
  answer_text: string | null;
  answer_time: number | null;
  outcome: string;
}

export interface ParticipantDetail {
  participant: {
    session_id: string;
    player_id: string;
    display_name: string;
    status: SessionStatus;
    started_at: string;
    deadline_at: string;
    base_deadline_at: string;
    completed_at: string | null;
    current_stage: number;
    total_hints_used: number;
    total_seconds: number | null;
    within_limit: boolean;
    extra_seconds: number;
    last_activity_at: string;
  };
  stages: StageProgressRow[];
  submissions: SubmissionRow[];
  hints: {
    id: string;
    stage_number: number;
    requested_at: string;
    status: HintStatus;
    hint_content: string | null;
    responded_at: string | null;
  }[];
  hintSummary: { allowance: number; used: number; pending: number; rejected: number };
}

export interface AuditRow {
  id: string;
  actor_id: string | null;
  action: string;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

/** What a full reset deleted, as reported by admin_reset_event. */
export interface ResetCounts {
  sessions: number;
  stages: number;
  answers: number;
  hints: number;
  players: number;
  playersDeleted: boolean;
}
