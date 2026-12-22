import {
  type Challenge,
  type ChallengesResponse,
  type ChallengeView,
  challengeFor,
  DAY_MS,
  dayOf,
  HIDDEN_NICKNAME,
  type LeaderboardEntry,
  type LeaderboardResponse,
  parseChallengeId,
} from '../online';
import type { Context, Route } from './context';
import { badRequest } from './http';
import type { RankedScore } from './store';

/**
 * The daily and weekly challenges and their ranking (sprint 6A, block 4; ADR-061 §5). Both are
 * public: anyone may look at the ranking; your own line comes with a session. Only what others may
 * see leaves: the public id, the nickname (or "Entrenador oculto"), the score and how far you got.
 */
export const LEADERBOARD_SIZE = 50;

export function challengeRoutes(): Record<string, Route> {
  return {
    'GET /challenges': async (ctx) => challenges(ctx),
    'GET /leaderboard': (ctx, _body, url) => leaderboard(ctx, url),
  };
}

function view(challenge: Challenge): ChallengeView {
  return {
    id: challenge.id,
    mode: challenge.mode,
    seed: challenge.seed,
    starter: challenge.starter,
    endsAt: challenge.toDay * DAY_MS,
  };
}

export function challenges(ctx: Context): ChallengesResponse {
  const day = dayOf(ctx.now);
  return {
    daily: view(challengeFor('daily', day, ctx.world.classics)),
    weekly: view(challengeFor('weekly', day, ctx.world.classics)),
    now: ctx.now,
  };
}

function entry(row: RankedScore): LeaderboardEntry {
  return {
    rank: row.rank,
    publicId: row.publicId,
    nickname: row.nicknameHidden ? HIDDEN_NICKNAME : row.nickname,
    score: row.score,
    wavesCleared: row.wavesCleared,
    result: row.result,
    ticks: row.ticks,
  };
}

export async function leaderboard(ctx: Context, url: URL): Promise<LeaderboardResponse> {
  const id = url.searchParams.get('challenge') ?? '';
  const parsed = parseChallengeId(id);
  if (parsed === null) throw badRequest('Ese reto no existe.');
  // A challenge of the future has no ranking yet (and nobody can have played it).
  if (parsed.day > dayOf(ctx.now)) throw badRequest('Ese reto aún no ha empezado.');
  const board = await ctx.deps.store.leaderboard(id, LEADERBOARD_SIZE, ctx.userId);
  return {
    challenge: view(challengeFor(parsed.mode, parsed.day, ctx.world.classics)),
    entries: board.entries.map(entry),
    me: board.me === null ? null : entry(board.me),
    total: board.total,
  };
}
