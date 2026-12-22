import type { Profile } from '../meta';
import {
  compareScores,
  type PlayerRow,
  type ProfileRow,
  type RankedScore,
  type ReportRow,
  type RunRow,
  type RunStatus,
  type ScoreRow,
  type Store,
} from './store';

/**
 * The store in memory (sprint 6A): the server's tests and the local development server use it, so
 * nothing needs an account anywhere. It copies what goes in and what comes out, like a database
 * would, so a caller can never change the stored state by keeping a reference.
 */
export class MemoryStore implements Store {
  private readonly players = new Map<string, PlayerRow>();
  private readonly profiles = new Map<string, ProfileRow>();
  private readonly runs = new Map<string, RunRow>();
  private readonly scores = new Map<string, ScoreRow>();
  private readonly replays = new Map<
    string,
    { challengeId: string; runId: string; commands: string }
  >();
  private readonly reports: ReportRow[] = [];
  private readonly rates = new Map<string, number>();

  async getPlayer(userId: string): Promise<PlayerRow | null> {
    return copy(this.players.get(userId) ?? null);
  }

  async getPlayerByPublicId(publicId: string): Promise<PlayerRow | null> {
    for (const player of this.players.values())
      if (player.publicId === publicId) return copy(player);
    return null;
  }

  async createPlayer(player: PlayerRow, profile: Profile): Promise<boolean> {
    if (this.players.has(player.userId)) return false;
    for (const other of this.players.values()) if (other.publicId === player.publicId) return false;
    this.players.set(player.userId, copy(player));
    this.profiles.set(player.userId, { rev: 1, data: copy(profile) });
    return true;
  }

  async updatePlayer(
    userId: string,
    patch: Partial<Omit<PlayerRow, 'userId' | 'publicId'>>,
  ): Promise<void> {
    const player = this.players.get(userId);
    if (player !== undefined) this.players.set(userId, { ...player, ...copy(patch) });
  }

  async getProfile(userId: string): Promise<ProfileRow | null> {
    return copy(this.profiles.get(userId) ?? null);
  }

  async saveProfile(userId: string, rev: number, data: Profile): Promise<boolean> {
    const row = this.profiles.get(userId);
    if (row === undefined || row.rev !== rev) return false;
    this.profiles.set(userId, { rev: rev + 1, data: copy(data) });
    return true;
  }

  async insertRun(run: RunRow): Promise<void> {
    this.runs.set(run.id, copy(run));
  }

  async getRun(id: string): Promise<RunRow | null> {
    return copy(this.runs.get(id) ?? null);
  }

  async transitionRun(
    id: string,
    from: RunStatus,
    patch: Partial<Omit<RunRow, 'id' | 'userId'>>,
  ): Promise<boolean> {
    const run = this.runs.get(id);
    if (run === undefined || run.status !== from) return false;
    this.runs.set(id, { ...run, ...copy(patch) });
    return true;
  }

  async submitScore(score: ScoreRow): Promise<{ best: ScoreRow; improved: boolean }> {
    const key = `${score.challengeId}|${score.userId}`;
    const stored = this.scores.get(key);
    if (stored !== undefined && compareScores(stored, score) <= 0) {
      return { best: copy(stored), improved: false };
    }
    this.scores.set(key, copy(score));
    return { best: copy(score), improved: true };
  }

  async leaderboard(
    challengeId: string,
    limit: number,
    userId: string | null,
  ): Promise<{ entries: RankedScore[]; me: RankedScore | null; total: number }> {
    const rows = [...this.scores.values()]
      .filter((s) => s.challengeId === challengeId)
      .sort(compareScores);
    const ranked = rows.map((row, i): RankedScore => {
      const player = this.players.get(row.userId);
      return {
        ...row,
        rank: i + 1,
        publicId: player?.publicId ?? '',
        nickname: player?.nickname ?? '',
        nicknameHidden: player?.nicknameHidden ?? false,
      };
    });
    return {
      entries: copy(ranked.slice(0, limit)),
      me: copy(ranked.find((r) => r.userId === userId) ?? null),
      total: ranked.length,
    };
  }

  async saveReplay(
    challengeId: string,
    runId: string,
    commands: string,
    keep: number,
  ): Promise<void> {
    const top = new Set(
      [...this.scores.values()]
        .filter((s) => s.challengeId === challengeId)
        .sort(compareScores)
        .slice(0, keep)
        .map((s) => s.runId),
    );
    if (top.has(runId)) this.replays.set(runId, { challengeId, runId, commands });
    for (const [id, replay] of this.replays) {
      if (replay.challengeId === challengeId && !top.has(id)) this.replays.delete(id);
    }
  }

  /** The stored commands of a ranked run (tests, audits). */
  replayOf(runId: string): string | null {
    return this.replays.get(runId)?.commands ?? null;
  }

  async addReport(report: ReportRow, since: number): Promise<number> {
    this.reports.push(copy(report));
    return new Set(
      this.reports
        .filter((r) => r.target === report.target && r.createdAt >= since)
        .map((r) => r.reporter),
    ).size;
  }

  async hitRate(
    userId: string,
    bucket: string,
    windowStart: number,
    max: number,
  ): Promise<boolean> {
    const key = `${userId}|${bucket}|${windowStart}`;
    const count = (this.rates.get(key) ?? 0) + 1;
    this.rates.set(key, count);
    return count <= max;
  }

  async exportUser(userId: string): Promise<{
    runs: RunRow[];
    scores: ScoreRow[];
    reports: ReportRow[];
  }> {
    return copy({
      runs: [...this.runs.values()].filter((r) => r.userId === userId),
      scores: [...this.scores.values()].filter((s) => s.userId === userId),
      reports: this.reports.filter((r) => r.reporter === userId),
    });
  }

  async deleteUser(userId: string): Promise<void> {
    this.players.delete(userId);
    this.profiles.delete(userId);
    for (const [id, run] of this.runs) {
      if (run.userId === userId) {
        this.runs.delete(id);
        this.replays.delete(id);
      }
    }
    for (const [key, score] of this.scores) if (score.userId === userId) this.scores.delete(key);
    for (let i = this.reports.length - 1; i >= 0; i--) {
      const r = this.reports[i];
      if (r !== undefined && (r.reporter === userId || r.target === userId))
        this.reports.splice(i, 1);
    }
    for (const key of [...this.rates.keys()])
      if (key.startsWith(`${userId}|`)) this.rates.delete(key);
  }

  /** How many players there are (tests). */
  get playerCount(): number {
    return this.players.size;
  }
}

function copy<T>(value: T): T {
  return value === null || value === undefined ? value : structuredClone(value);
}
