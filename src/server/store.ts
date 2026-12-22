import type { RunSummary } from '../domain';
import type { Profile } from '../meta';
import type { ChallengeMode, RunSetup } from '../online';

/**
 * Where the server keeps its state (sprint 6A, ADR-061 §6). The server only talks to this
 * interface: `MemoryStore` keeps it in memory (tests, local development) and `PostgrestStore` in the
 * Supabase Postgres. Every operation that two requests could race on is atomic HERE (a profile
 * written only if its revision is still the one read, a run moved from one status to the next only
 * if it is still in the first, a score that only improves, a rate counter), so the server never
 * needs a lock.
 */

export interface PlayerRow {
  /** The account id of the auth provider (Supabase Auth). Never shown to other players. */
  readonly userId: string;
  /** The id other players see. */
  readonly publicId: string;
  readonly nickname: string;
  readonly nicknameHidden: boolean;
  /** When the nickname last changed (0: never). */
  readonly nicknameChangedAt: number;
  readonly ageConfirmedAt: number;
  readonly termsVersion: string;
  /** When the guest save was uploaded (0: not yet). */
  readonly migratedAt: number;
  readonly createdAt: number;
}

export interface ProfileRow {
  /** Goes up by one with every write. */
  readonly rev: number;
  /** The profile of `meta`, with the gacha's secret seed (it never leaves the server). */
  readonly data: Profile;
}

export type RunStatus = 'open' | 'verifying' | 'verified' | 'rejected';

export interface RunRow {
  readonly id: string;
  readonly userId: string;
  readonly mode: ChallengeMode;
  readonly challengeId: string | null;
  readonly setup: RunSetup;
  readonly rulesVersion: string;
  readonly configHash: string;
  readonly status: RunStatus;
  /** Why it was rejected (an error code). */
  readonly reason: string | null;
  /** The summary of the server's replay, once verified. */
  readonly summary: RunSummary | null;
  readonly startedAt: number;
  readonly finishedAt: number;
}

export interface ScoreRow {
  readonly challengeId: string;
  readonly userId: string;
  readonly runId: string;
  readonly score: number;
  readonly ticks: number;
  readonly wavesCleared: number;
  readonly result: RunSummary['result'];
  readonly achievedAt: number;
}

/** A line of the ranking: the score and what the others may see of its player. */
export interface RankedScore extends ScoreRow {
  readonly rank: number;
  readonly publicId: string;
  readonly nickname: string;
  readonly nicknameHidden: boolean;
}

export interface ReportRow {
  readonly reporter: string;
  readonly target: string;
  readonly createdAt: number;
}

/** Better first: more score, then fewer ticks, then the earlier one. */
export function compareScores(a: ScoreRow, b: ScoreRow): number {
  return b.score - a.score || a.ticks - b.ticks || a.achievedAt - b.achievedAt;
}

export interface Store {
  getPlayer(userId: string): Promise<PlayerRow | null>;
  getPlayerByPublicId(publicId: string): Promise<PlayerRow | null>;
  /** Creates the player and their profile (revision 1) together; false if the player exists. */
  createPlayer(player: PlayerRow, profile: Profile): Promise<boolean>;
  updatePlayer(
    userId: string,
    patch: Partial<Omit<PlayerRow, 'userId' | 'publicId'>>,
  ): Promise<void>;

  getProfile(userId: string): Promise<ProfileRow | null>;
  /** Writes the profile if its revision is still `rev` (and makes it `rev + 1`); false otherwise. */
  saveProfile(userId: string, rev: number, data: Profile): Promise<boolean>;

  insertRun(run: RunRow): Promise<void>;
  getRun(id: string): Promise<RunRow | null>;
  /** Applies `patch` to the run only if its status is still `from`; false otherwise. */
  transitionRun(
    id: string,
    from: RunStatus,
    patch: Partial<Omit<RunRow, 'id' | 'userId'>>,
  ): Promise<boolean>;

  /** Keeps the better of the stored score of that player and challenge and this one. */
  submitScore(score: ScoreRow): Promise<{ readonly best: ScoreRow; readonly improved: boolean }>;
  /** The first `limit` of a challenge, the line of `userId` and how many scores there are. */
  leaderboard(
    challengeId: string,
    limit: number,
    userId: string | null,
  ): Promise<{
    readonly entries: readonly RankedScore[];
    readonly me: RankedScore | null;
    readonly total: number;
  }>;
  /** Keeps the commands of a ranked run while it is in the first `keep` of its challenge. */
  saveReplay(challengeId: string, runId: string, commands: string, keep: number): Promise<void>;

  /**
   * Records a report of a nickname and returns how many different players reported it since
   * `since` (the last time it changed).
   */
  addReport(report: ReportRow, since: number): Promise<number>;

  /**
   * Counts one more `bucket` action of the player in the window that starts at `windowStart`;
   * true if it is still within `max`.
   */
  hitRate(userId: string, bucket: string, windowStart: number, max: number): Promise<boolean>;

  /** Everything stored about the player, for the export (the profile comes apart). */
  exportUser(userId: string): Promise<{
    readonly runs: readonly RunRow[];
    readonly scores: readonly ScoreRow[];
    readonly reports: readonly ReportRow[];
  }>;
  /** Deletes the player and everything of theirs (their reports of others go too). */
  deleteUser(userId: string): Promise<void>;
}
