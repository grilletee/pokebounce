import type { RunSummary } from '../domain';
import type { Profile } from '../meta';
import type { ChallengeMode, RunSetup } from '../online';
import type { IdentityAdmin, TokenVerifier } from './auth';
import type {
  PlayerRow,
  ProfileRow,
  RankedScore,
  ReportRow,
  RunRow,
  RunStatus,
  ScoreRow,
  Store,
} from './store';

/**
 * Supabase in production (sprint 6A, ADR-061 §1, §6): the store over PostgREST and the token check
 * over Supabase Auth, both with plain `fetch` (no package). Every atomic operation of `Store` is a
 * single PostgREST request: a conditional PATCH (`status=eq.open`) or one of the SQL functions of
 * `supabase/migrations` (`save_profile`, `submit_score`, `hit_rate`...). The key is the service_role
 * one, which only the Edge Function has (it skips RLS; the game's anon key can write nothing).
 */
export interface SupabaseOptions {
  /** `https://<project>.supabase.co`. */
  readonly url: string;
  /** The service_role key (SUPABASE_SERVICE_ROLE_KEY, set by Supabase in every Edge Function). */
  readonly serviceKey: string;
  readonly fetch?: typeof fetch;
}

type Row = Record<string, unknown>;

const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v ?? 0));
const str = (v: unknown): string => (typeof v === 'string' ? v : String(v ?? ''));

function toPlayer(r: Row): PlayerRow {
  return {
    userId: str(r.user_id),
    publicId: str(r.public_id),
    nickname: str(r.nickname),
    nicknameHidden: r.nickname_hidden === true,
    nicknameChangedAt: num(r.nickname_changed_at),
    ageConfirmedAt: num(r.age_confirmed_at),
    termsVersion: str(r.terms_version),
    migratedAt: num(r.migrated_at),
    createdAt: num(r.created_at),
  };
}

const PLAYER_COLUMNS: Readonly<Record<string, string>> = {
  nickname: 'nickname',
  nicknameHidden: 'nickname_hidden',
  nicknameChangedAt: 'nickname_changed_at',
  ageConfirmedAt: 'age_confirmed_at',
  termsVersion: 'terms_version',
  migratedAt: 'migrated_at',
  createdAt: 'created_at',
};

function toRun(r: Row): RunRow {
  return {
    id: str(r.id),
    userId: str(r.user_id),
    mode: str(r.mode) as ChallengeMode,
    challengeId: r.challenge_id === null ? null : str(r.challenge_id),
    setup: r.setup as RunSetup,
    rulesVersion: str(r.rules_version),
    configHash: str(r.config_hash),
    status: str(r.status) as RunStatus,
    reason: r.reason === null || r.reason === undefined ? null : str(r.reason),
    summary: (r.summary ?? null) as RunSummary | null,
    startedAt: num(r.started_at),
    finishedAt: num(r.finished_at),
  };
}

const RUN_COLUMNS: Readonly<Record<string, string>> = {
  mode: 'mode',
  challengeId: 'challenge_id',
  setup: 'setup',
  rulesVersion: 'rules_version',
  configHash: 'config_hash',
  status: 'status',
  reason: 'reason',
  summary: 'summary',
  startedAt: 'started_at',
  finishedAt: 'finished_at',
};

/** The fields of `patch` that have a column, under its column name (`undefined` ones left out). */
function columns(patch: object, names: Readonly<Record<string, string>>): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(patch)) {
    const column = names[key];
    if (column !== undefined && value !== undefined) out[column] = value;
  }
  return out;
}

function toScore(r: Row, challengeId: string, userId: string): ScoreRow {
  return {
    challengeId,
    userId,
    runId: str(r.run_id),
    score: num(r.score),
    ticks: num(r.ticks),
    wavesCleared: num(r.waves_cleared),
    result: str(r.result) as RunSummary['result'],
    achievedAt: num(r.achieved_at),
  };
}

const eq = (value: string): string => `eq.${encodeURIComponent(value)}`;

export class PostgrestStore implements Store {
  private readonly base: string;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: SupabaseOptions) {
    this.base = `${options.url.replace(/\/+$/, '')}/rest/v1`;
    this.fetchFn = options.fetch ?? fetch;
  }

  private async request(
    method: string,
    path: string,
    body?: unknown,
    prefer?: string,
  ): Promise<{ readonly status: number; readonly data: unknown }> {
    const headers: Record<string, string> = {
      apikey: this.options.serviceKey,
      authorization: `Bearer ${this.options.serviceKey}`,
      'content-type': 'application/json',
    };
    if (prefer !== undefined) headers.prefer = prefer;
    const init: RequestInit = { method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);
    const res = await this.fetchFn(`${this.base}${path}`, init);
    const text = await res.text();
    const data: unknown = text === '' ? null : JSON.parse(text);
    if (!res.ok && res.status !== 409) {
      throw new Error(
        `PostgREST ${method} ${path.split('?')[0]}: ${res.status} ${text.slice(0, 200)}`,
      );
    }
    return { status: res.status, data };
  }

  private async rows(path: string): Promise<Row[]> {
    const { data } = await this.request('GET', path);
    return Array.isArray(data) ? (data as Row[]) : [];
  }

  private async rpc(name: string, args: Row): Promise<unknown> {
    return (await this.request('POST', `/rpc/${name}`, args)).data;
  }

  async getPlayer(userId: string): Promise<PlayerRow | null> {
    const [row] = await this.rows(`/players?user_id=${eq(userId)}&select=*`);
    return row === undefined ? null : toPlayer(row);
  }

  async getPlayerByPublicId(publicId: string): Promise<PlayerRow | null> {
    const [row] = await this.rows(`/players?public_id=${eq(publicId)}&select=*`);
    return row === undefined ? null : toPlayer(row);
  }

  async createPlayer(player: PlayerRow, profile: Profile): Promise<boolean> {
    const row = {
      user_id: player.userId,
      public_id: player.publicId,
      ...columns(player, PLAYER_COLUMNS),
    };
    return (await this.rpc('create_player', { p_player: row, p_profile: profile })) === true;
  }

  async updatePlayer(
    userId: string,
    patch: Partial<Omit<PlayerRow, 'userId' | 'publicId'>>,
  ): Promise<void> {
    await this.request(
      'PATCH',
      `/players?user_id=${eq(userId)}`,
      columns(patch, PLAYER_COLUMNS),
      'return=minimal',
    );
  }

  async getProfile(userId: string): Promise<ProfileRow | null> {
    const [row] = await this.rows(`/profiles?user_id=${eq(userId)}&select=rev,data`);
    return row === undefined ? null : { rev: num(row.rev), data: row.data as Profile };
  }

  async saveProfile(userId: string, rev: number, data: Profile): Promise<boolean> {
    return (await this.rpc('save_profile', { p_user: userId, p_rev: rev, p_data: data })) === true;
  }

  async insertRun(run: RunRow): Promise<void> {
    await this.request(
      'POST',
      '/runs',
      { id: run.id, user_id: run.userId, ...columns(run, RUN_COLUMNS) },
      'return=minimal',
    );
  }

  async getRun(id: string): Promise<RunRow | null> {
    const [row] = await this.rows(`/runs?id=${eq(id)}&select=*`);
    return row === undefined ? null : toRun(row);
  }

  async transitionRun(
    id: string,
    from: RunStatus,
    patch: Partial<Omit<RunRow, 'id' | 'userId'>>,
  ): Promise<boolean> {
    const { data } = await this.request(
      'PATCH',
      `/runs?id=${eq(id)}&status=${eq(from)}`,
      columns(patch, RUN_COLUMNS),
      'return=representation',
    );
    return Array.isArray(data) && data.length > 0;
  }

  async submitScore(score: ScoreRow): Promise<{ best: ScoreRow; improved: boolean }> {
    const data = await this.rpc('submit_score', {
      p_challenge: score.challengeId,
      p_user: score.userId,
      p_run: score.runId,
      p_score: score.score,
      p_ticks: score.ticks,
      p_waves: score.wavesCleared,
      p_result: score.result,
      p_at: score.achievedAt,
    });
    const row = (Array.isArray(data) ? data[0] : data) as Row | undefined;
    if (row === undefined) return { best: score, improved: true };
    return { best: toScore(row, score.challengeId, score.userId), improved: row.improved === true };
  }

  async leaderboard(
    challengeId: string,
    limit: number,
    userId: string | null,
  ): Promise<{ entries: RankedScore[]; me: RankedScore | null; total: number }> {
    const data = await this.rpc('leaderboard', {
      p_challenge: challengeId,
      p_limit: limit,
      p_user: userId,
    });
    const rows = Array.isArray(data) ? (data as Row[]) : [];
    const ranked = rows.map(
      (r): RankedScore => ({
        ...toScore(r, challengeId, str(r.user_id)),
        rank: num(r.rank),
        publicId: str(r.public_id),
        nickname: str(r.nickname),
        nicknameHidden: r.nickname_hidden === true,
      }),
    );
    return {
      entries: ranked.filter((r) => r.rank <= limit),
      me: ranked.find((r) => r.userId === userId) ?? null,
      total: num(rows[0]?.total),
    };
  }

  async saveReplay(
    challengeId: string,
    runId: string,
    commands: string,
    keep: number,
  ): Promise<void> {
    await this.rpc('save_replay', {
      p_challenge: challengeId,
      p_run: runId,
      p_commands: commands,
      p_keep: keep,
    });
  }

  async addReport(report: ReportRow, since: number): Promise<number> {
    return num(
      await this.rpc('add_report', {
        p_reporter: report.reporter,
        p_target: report.target,
        p_at: report.createdAt,
        p_since: since,
      }),
    );
  }

  async hitRate(
    userId: string,
    bucket: string,
    windowStart: number,
    max: number,
  ): Promise<boolean> {
    return (
      (await this.rpc('hit_rate', {
        p_user: userId,
        p_bucket: bucket,
        p_window: windowStart,
        p_max: max,
      })) === true
    );
  }

  async exportUser(
    userId: string,
  ): Promise<{ runs: RunRow[]; scores: ScoreRow[]; reports: ReportRow[] }> {
    const runs = (await this.rows(`/runs?user_id=${eq(userId)}&select=*`)).map(toRun);
    const scores = (await this.rows(`/scores?user_id=${eq(userId)}&select=*`)).map((r) =>
      toScore(r, str(r.challenge_id), userId),
    );
    const reports = (await this.rows(`/reports?reporter=${eq(userId)}&select=*`)).map(
      (r): ReportRow => ({ reporter: userId, target: str(r.target), createdAt: num(r.created_at) }),
    );
    return { runs, scores, reports };
  }

  async deleteUser(userId: string): Promise<void> {
    await this.rpc('delete_player', { p_user: userId });
  }
}

/**
 * Checks a token with Supabase Auth (`GET /auth/v1/user`): Supabase itself says whether it is valid
 * and whose it is, whatever the signing keys of the project. A valid answer is remembered for a
 * minute, so a burst of requests of the same player asks once.
 */
export function supabaseVerifier(
  options: SupabaseOptions & { readonly now: () => number },
): TokenVerifier {
  const fetchFn = options.fetch ?? fetch;
  const base = options.url.replace(/\/+$/, '');
  const cache = new Map<string, { readonly userId: string; readonly until: number }>();
  return {
    async verify(token) {
      const now = options.now();
      const hit = cache.get(token);
      if (hit !== undefined && hit.until > now) return hit.userId;
      const res = await fetchFn(`${base}/auth/v1/user`, {
        headers: { apikey: options.serviceKey, authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      const user = (await res.json()) as { id?: unknown };
      if (typeof user.id !== 'string') return null;
      if (cache.size > 1000) cache.clear();
      cache.set(token, { userId: user.id, until: now + 60_000 });
      return user.id;
    },
  };
}

/** Deletes the account at Supabase Auth (its admin API, with the service_role key). */
export function supabaseIdentity(options: SupabaseOptions): IdentityAdmin {
  const fetchFn = options.fetch ?? fetch;
  const base = options.url.replace(/\/+$/, '');
  return {
    async deleteUser(userId) {
      const res = await fetchFn(`${base}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: { apikey: options.serviceKey, authorization: `Bearer ${options.serviceKey}` },
      });
      // Already gone is fine (a delete repeated after a cut).
      if (!res.ok && res.status !== 404) throw new Error(`auth admin delete: ${res.status}`);
    },
  };
}
