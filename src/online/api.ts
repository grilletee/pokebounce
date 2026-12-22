import type { RunSummary } from '../domain';
import type { LegendPull, Profile, Pull, RunRewards } from '../meta';
import type { ChallengeMode } from './challenge';
import type { GuestImportReport } from './guestImport';
import type { RunSetup } from './runSetup';

/**
 * The contract between the game and its server (sprint 6A, ADR-061): every request and response
 * body, as plain JSON. Both sides import these types, so a change here breaks the build of both.
 * Times are milliseconds since 1970-01-01 (UTC); the clock is always the server's.
 */

/** The terms and privacy policy the player accepts when creating an account (bump when they change). */
export const TERMS_VERSION = '2026-12-21';

/** The minimum age to create an account (decision 3 of the 6A): guests play at any age. */
export const MIN_ACCOUNT_AGE = 16;

/** The most a request body may weigh, in bytes. */
export const MAX_BODY_BYTES = 1_048_576;

export type ErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'not_registered'
  | 'already_registered'
  | 'age_required'
  | 'not_found'
  | 'rate_limited'
  | 'conflict'
  | 'too_large'
  | 'already_migrated'
  | 'nickname_invalid'
  | 'nickname_too_soon'
  | 'not_owned'
  | 'coins'
  | 'candies'
  | 'keys'
  | 'banner_expired'
  | 'version_mismatch'
  | 'config_mismatch'
  | 'challenge_closed'
  | 'already_finished'
  | 'too_fast'
  | 'expired'
  | 'mismatch'
  | 'server_error';

/** Every error: a code for the program and a sentence in Spanish for the screen. */
export interface ApiErrorBody {
  readonly error: ErrorCode;
  readonly message: string;
}

/** The player as they see themselves (never their email or their name at the provider). */
export interface PlayerView {
  /** The id other players see (in the ranking); not the account id. */
  readonly publicId: string;
  readonly nickname: string;
  /** A moderator hid the nickname: others see "Entrenador oculto" until it changes. */
  readonly nicknameHidden: boolean;
  /** When the nickname may change again (0: now). */
  readonly nicknameFreeAt: number;
  /** The guest save was uploaded already (only once per account). */
  readonly migrated: boolean;
  readonly createdAt: number;
}

export type MeResponse =
  | { readonly registered: false }
  | { readonly registered: true; readonly player: PlayerView; readonly profile: Profile };

export interface RegisterRequest {
  /** "Tengo 16 años o más". */
  readonly ageConfirmed: boolean;
  /** The terms the player read and accepted (TERMS_VERSION). */
  readonly termsVersion: string;
}

export interface NicknameRequest {
  readonly nickname: string;
}

export interface MigrateRequest {
  /** The guest profile as stored in the browser (`profile.v1`), any version. */
  readonly profile: unknown;
}

export interface MigrateResponse {
  readonly profile: Profile;
  readonly report: GuestImportReport;
}

export interface StartRunRequest {
  readonly mode: ChallengeMode;
  readonly starter: string;
  /** The phone layout (B plays on a wider field); null on a tablet or a desktop. */
  readonly layout: 'a' | 'b' | null;
  readonly rulesVersion: string;
  readonly configHash: string;
}

export interface StartRunResponse {
  readonly runId: string;
  /** Everything the run is created from: the client plays it with `startVerifiedRun(setup)`. */
  readonly setup: RunSetup;
  readonly challengeId: string | null;
}

export interface FinishRunRequest {
  readonly runId: string;
  /** The normalised commands, one per tick, encoded (`commandCodec`, base64). */
  readonly commands: string;
  /** What the client says happened: the server compares it with its own replay. */
  readonly claimed: {
    readonly ticks: number;
    readonly hash: string;
    readonly score: number;
    readonly result: RunSummary['result'];
  };
  /** Species met in the run, for the Pokédex ("vistos"); unknown ones are dropped. */
  readonly seen: readonly string[];
}

export interface FinishRunResponse {
  readonly summary: RunSummary;
  readonly rewards: RunRewards;
  readonly profile: Profile;
  /** In a challenge: your best score in it and your place (1 = first). */
  readonly ranking: {
    readonly challengeId: string;
    readonly best: number;
    readonly rank: number;
    readonly improved: boolean;
  } | null;
}

export interface DrawRequest {
  /** The key of the banner (`Banner.key`, e.g. `pseudo@3`); the server checks it is open today. */
  readonly banner: string;
  /** 1 or GACHA_RULES.multi. */
  readonly count: number;
}

export interface DrawResponse {
  readonly pulls: readonly Pull[];
  readonly profile: Profile;
}

export interface LegendResponse {
  readonly pull: LegendPull;
  readonly profile: Profile;
}

export interface LevelUpRequest {
  readonly species: string;
}

export interface ProfileResponse {
  readonly profile: Profile;
}

export interface ChallengeView {
  readonly id: string;
  readonly mode: Exclude<ChallengeMode, 'free'>;
  readonly seed: number;
  readonly starter: string;
  /** When it closes (the next one opens). */
  readonly endsAt: number;
}

export interface ChallengesResponse {
  readonly daily: ChallengeView;
  readonly weekly: ChallengeView;
  readonly now: number;
}

export interface LeaderboardEntry {
  readonly rank: number;
  readonly publicId: string;
  readonly nickname: string;
  readonly score: number;
  readonly wavesCleared: number;
  readonly result: RunSummary['result'];
  readonly ticks: number;
}

export interface LeaderboardResponse {
  readonly challenge: ChallengeView;
  readonly entries: readonly LeaderboardEntry[];
  /** Your own line, wherever you are (null without a score or without a session). */
  readonly me: LeaderboardEntry | null;
  readonly total: number;
}

export interface ReportRequest {
  readonly publicId: string;
}

/** Everything the server keeps about the player (`GET /me/export`), minus the gacha's secret seed. */
export interface ExportResponse {
  readonly exportedAt: number;
  readonly player: PlayerView & { readonly ageConfirmedAt: number; readonly termsVersion: string };
  readonly profile: Profile;
  readonly runs: readonly unknown[];
  readonly scores: readonly unknown[];
  readonly reports: readonly unknown[];
}
