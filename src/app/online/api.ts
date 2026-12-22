import type {
  ApiErrorBody,
  ChallengesResponse,
  DrawResponse,
  ErrorCode,
  ExportResponse,
  FinishRunRequest,
  FinishRunResponse,
  LeaderboardResponse,
  LegendResponse,
  MeResponse,
  MigrateResponse,
  PlayerView,
  ProfileResponse,
  StartRunRequest,
  StartRunResponse,
} from '../../online';
import { TERMS_VERSION } from '../../online';
import type { AuthClient } from './auth';

/**
 * The game's side of the API (sprint 6A, ADR-061): one method per route of the contract in
 * `online/api.ts`. Errors arrive as `ApiError` with the server's code and its sentence for the
 * screen; a server that cannot be reached (offline, paused, asleep) is the code `offline`.
 */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'offline',
    message: string,
  ) {
    super(message);
  }
}

export class ApiClient {
  constructor(
    private readonly base: string,
    private readonly auth: AuthClient,
    private readonly timeoutMs = 15_000,
  ) {}

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    const token = await this.auth.token();
    if (token !== null) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const init: RequestInit = { method, headers, signal: AbortSignal.timeout(this.timeoutMs) };
    if (body !== undefined) init.body = JSON.stringify(body);
    let res: Response;
    try {
      res = await fetch(`${this.base.replace(/\/+$/, '')}${path}`, init);
    } catch {
      throw new ApiError(
        0,
        'offline',
        'No hay conexión con el servidor. Puedes seguir jugando como invitado.',
      );
    }
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text === '' ? null : JSON.parse(text);
    } catch {
      data = null;
    }
    if (!res.ok) {
      const error = data as Partial<ApiErrorBody> | null;
      // A paused Supabase project, a gateway error: the server is not there.
      if (error?.error === undefined) {
        throw new ApiError(
          res.status,
          'offline',
          'El servidor no responde ahora mismo. Inténtalo más tarde.',
        );
      }
      throw new ApiError(res.status, error.error, error.message ?? 'Algo falló.');
    }
    return data as T;
  }

  health = (): Promise<{ ok: boolean; rulesVersion: string; now: number }> =>
    this.request('GET', '/health');
  me = (): Promise<MeResponse> => this.request('GET', '/me');
  register = (ageConfirmed: boolean): Promise<MeResponse> =>
    this.request('POST', '/me/register', { ageConfirmed, termsVersion: TERMS_VERSION });
  setNickname = (nickname: string): Promise<PlayerView> =>
    this.request('POST', '/me/nickname', { nickname });
  tutorialSeen = (): Promise<ProfileResponse> => this.request('POST', '/me/tutorial', {});
  migrate = (profile: unknown): Promise<MigrateResponse> =>
    this.request('POST', '/me/migrate', { profile });
  exportData = (): Promise<ExportResponse> => this.request('GET', '/me/export');
  deleteAccount = (): Promise<{ deleted: true }> => this.request('DELETE', '/me');
  report = (publicId: string): Promise<{ reported: true }> =>
    this.request('POST', '/reports', { publicId });
  draw = (banner: string, count: number): Promise<DrawResponse> =>
    this.request('POST', '/gacha/draw', { banner, count });
  drawLegend = (): Promise<LegendResponse> => this.request('POST', '/gacha/legend', {});
  levelUp = (species: string): Promise<ProfileResponse> =>
    this.request('POST', '/collection/level-up', { species });
  startRun = (request: StartRunRequest): Promise<StartRunResponse> =>
    this.request('POST', '/runs/start', request);
  finishRun = (request: FinishRunRequest): Promise<FinishRunResponse> =>
    this.request('POST', '/runs/finish', request);
  challenges = (): Promise<ChallengesResponse> => this.request('GET', '/challenges');
  leaderboard = (challengeId: string): Promise<LeaderboardResponse> =>
    this.request('GET', `/leaderboard?challenge=${encodeURIComponent(challengeId)}`);
}
