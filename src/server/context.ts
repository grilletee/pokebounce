import type { GameConfig } from '../domain';
import type { Profile } from '../meta';
import type { GachaWorld, PlayerView } from '../online';
import type { IdentityAdmin, TokenVerifier } from './auth';
import { HttpError } from './http';
import type { PlayerRow, Store } from './store';

/**
 * What the server is built from (sprint 6A, ADR-061 §1). Nothing here is Supabase's: production
 * passes the Supabase store and verifier, the tests and the local server the in-memory ones, and
 * the clock and the randomness come from outside too, so a test can fix them.
 */
export interface ServerDeps {
  readonly store: Store;
  readonly verifier: TokenVerifier;
  readonly identity: IdentityAdmin;
  /** Milliseconds since 1970-01-01 (UTC). */
  readonly now: () => number;
  /** 32 random bits, as an unsigned integer (`crypto.getRandomValues` in production). */
  readonly random: () => number;
  /** The origins of the game's pages that may call the server ('*': any, only for development). */
  readonly allowedOrigins: readonly string[] | '*';
  /** The shipped config of the game (the one the runs are replayed with). */
  readonly config: GameConfig;
  /** The rules version this server verifies (the same build as the game). */
  readonly rulesVersion: string;
  /** Structured logs (`replayMs` of every verification, rejections). */
  readonly log?: (event: string, fields: Readonly<Record<string, unknown>>) => void;
}

/** A route: the request's context, its JSON body (`{}` for a GET) and its URL. */
export type Route = (ctx: Context, body: unknown, url: URL) => Promise<unknown>;

/** One request: who calls and what the server knows. */
export interface Context {
  readonly deps: ServerDeps;
  readonly world: GachaWorld;
  readonly known: (species: string) => boolean;
  readonly now: number;
  /** The caller's account id (null: no valid token). */
  readonly userId: string | null;
}

export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const MINUTE = 60_000;

/** The account id, or 401. */
export function requireUser(ctx: Context): string {
  if (ctx.userId === null) {
    throw new HttpError(401, 'unauthorized', 'Inicia sesión para hacer esto.');
  }
  return ctx.userId;
}

/** The registered player, or 403 (the account exists but never accepted the terms). */
export async function requirePlayer(ctx: Context): Promise<PlayerRow> {
  const player = await ctx.deps.store.getPlayer(requireUser(ctx));
  if (player === null) {
    throw new HttpError(403, 'not_registered', 'Completa el registro de tu cuenta primero.');
  }
  return player;
}

/** At most `max` of these actions per window of `windowMs` (`windowMs` 0: ever), or 429. */
export async function limit(
  ctx: Context,
  bucket: string,
  windowMs: number,
  max: number,
  message = 'Demasiadas peticiones seguidas. Espera un poco.',
): Promise<void> {
  const userId = requireUser(ctx);
  const windowStart = windowMs > 0 ? Math.floor(ctx.now / windowMs) * windowMs : 0;
  if (!(await ctx.deps.store.hitRate(userId, bucket, windowStart, max))) {
    throw new HttpError(429, 'rate_limited', message);
  }
}

const ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/** A random id of `length` characters (5 bits each) from the server's randomness. */
export function randomId(deps: ServerDeps, length: number): string {
  let out = '';
  let bits = 0;
  let pool = 0;
  while (out.length < length) {
    if (bits < 5) {
      pool = deps.random() >>> 0;
      bits = 32;
    }
    out += ID_ALPHABET[pool & 31];
    pool >>>= 5;
    bits -= 5;
  }
  return out;
}

/**
 * Changes the player's profile with `change` and writes it if nobody wrote in between (the revision
 * is the one read); otherwise reads it again and retries, three times at most. `change` may throw an
 * HttpError (not enough coins...) and then nothing is written. Returns the profile written (or the
 * same one, when `change` gave it back untouched) and what `change` returned.
 */
export async function mutateProfile<T>(
  ctx: Context,
  userId: string,
  change: (profile: Profile) => { readonly profile: Profile; readonly result: T },
): Promise<{ readonly profile: Profile; readonly result: T }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await ctx.deps.store.getProfile(userId);
    if (row === null) {
      throw new HttpError(403, 'not_registered', 'Completa el registro de tu cuenta primero.');
    }
    const next = change(row.data);
    if (next.profile === row.data) return next;
    if (await ctx.deps.store.saveProfile(userId, row.rev, next.profile)) return next;
  }
  throw new HttpError(
    409,
    'conflict',
    'Tu perfil cambió a la vez en otro sitio. Inténtalo otra vez.',
  );
}

/** The player as they see themselves. */
export function playerView(player: PlayerRow): PlayerView {
  return {
    publicId: player.publicId,
    nickname: player.nickname,
    nicknameHidden: player.nicknameHidden,
    nicknameFreeAt:
      player.nicknameHidden || player.nicknameChangedAt === 0 ? 0 : player.nicknameChangedAt + DAY,
    migrated: player.migratedAt > 0,
    createdAt: player.createdAt,
  };
}
