import { emptyProfile } from '../meta';
import {
  checkNickname,
  defaultNickname,
  type ExportResponse,
  importGuest,
  type MeResponse,
  type MigrateResponse,
  mergeGuest,
  type PlayerView,
  type ProfileResponse,
  redactProfile,
  TERMS_VERSION,
} from '../online';
import {
  type Context,
  DAY,
  HOUR,
  limit,
  mutateProfile,
  playerView,
  type Route,
  randomId,
  requirePlayer,
  requireUser,
} from './context';
import { asRecord, badRequest, HttpError } from './http';
import type { PlayerRow } from './store';

/**
 * The account (sprint 6A, block 1; ADR-061 §8-9): who you are, registering (16 or older, terms
 * accepted), the nickname, uploading the guest save once, exporting everything and deleting it all.
 */

/** Distinct players whose report hides a nickname until it changes (decision 18 of the 6A). */
export const REPORTS_TO_HIDE = 3;

export function accountRoutes(): Record<string, Route> {
  return {
    'GET /health': async (ctx) => ({ ok: true, rulesVersion: ctx.deps.rulesVersion, now: ctx.now }),
    'GET /me': (ctx) => getMe(ctx),
    'POST /me/register': (ctx, body) => register(ctx, body),
    'POST /me/nickname': (ctx, body) => setNickname(ctx, body),
    'POST /me/migrate': (ctx, body) => migrate(ctx, body),
    'POST /me/tutorial': (ctx) => tutorialSeen(ctx),
    'GET /me/export': (ctx) => exportData(ctx),
    'DELETE /me': (ctx) => deleteAccount(ctx),
    'POST /reports': (ctx, body) => report(ctx, body),
  };
}

export async function getMe(ctx: Context): Promise<MeResponse> {
  const userId = requireUser(ctx);
  const player = await ctx.deps.store.getPlayer(userId);
  if (player === null) return { registered: false };
  const row = await ctx.deps.store.getProfile(userId);
  if (row === null) return { registered: false };
  return { registered: true, player: playerView(player), profile: redactProfile(row.data) };
}

export async function register(ctx: Context, body: unknown): Promise<MeResponse> {
  const userId = requireUser(ctx);
  const b = asRecord(body);
  if (b.ageConfirmed !== true) {
    throw new HttpError(
      400,
      'age_required',
      'Para crear una cuenta tienes que tener 16 años o más. Sin cuenta puedes jugar como invitado.',
    );
  }
  if (b.termsVersion !== TERMS_VERSION) {
    throw badRequest('Acepta la versión actual de la privacidad y los términos.');
  }
  if ((await ctx.deps.store.getPlayer(userId)) !== null) {
    throw new HttpError(409, 'already_registered', 'Esta cuenta ya está registrada.');
  }
  // A public id is 10 characters (50 bits); a clash is retried with a new one.
  for (let attempt = 0; attempt < 3; attempt++) {
    const publicId = randomId(ctx.deps, 10);
    const player: PlayerRow = {
      userId,
      publicId,
      nickname: defaultNickname(publicId),
      nicknameHidden: false,
      nicknameChangedAt: 0,
      ageConfirmedAt: ctx.now,
      termsVersion: TERMS_VERSION,
      migratedAt: 0,
      createdAt: ctx.now,
    };
    // The gacha's seed: secret, from the server's randomness, never sent anywhere.
    const profile = emptyProfile(ctx.deps.random(), ctx.world.classics);
    if (await ctx.deps.store.createPlayer(player, profile)) return getMe(ctx);
    if ((await ctx.deps.store.getPlayer(userId)) !== null) {
      throw new HttpError(409, 'already_registered', 'Esta cuenta ya está registrada.');
    }
  }
  throw new HttpError(500, 'server_error', 'No se pudo crear la cuenta. Inténtalo otra vez.');
}

export async function setNickname(ctx: Context, body: unknown): Promise<PlayerView> {
  const player = await requirePlayer(ctx);
  const raw = asRecord(body).nickname;
  if (typeof raw !== 'string') throw badRequest('Falta el apodo.');
  const checked = checkNickname(raw);
  if (!checked.ok) throw new HttpError(400, 'nickname_invalid', checked.reason);
  // Once a day; a nickname a moderator hid may change at once.
  const freeAt = playerView(player).nicknameFreeAt;
  if (freeAt > ctx.now) {
    throw new HttpError(429, 'nickname_too_soon', 'Solo puedes cambiar el apodo una vez al día.');
  }
  await ctx.deps.store.updatePlayer(player.userId, {
    nickname: checked.nickname,
    nicknameHidden: false,
    nicknameChangedAt: ctx.now,
  });
  return playerView({
    ...player,
    nickname: checked.nickname,
    nicknameHidden: false,
    nicknameChangedAt: ctx.now,
  });
}

export async function migrate(ctx: Context, body: unknown): Promise<MigrateResponse> {
  const player = await requirePlayer(ctx);
  if (player.migratedAt > 0) {
    throw new HttpError(
      409,
      'already_migrated',
      'Ya subiste un guardado de invitado a esta cuenta.',
    );
  }
  // Atomic: of two uploads at the same time, only one passes.
  await limit(ctx, 'migrate', 0, 1, 'Ya subiste un guardado de invitado a esta cuenta.');
  const imported = importGuest(
    asRecord(body).profile,
    ctx.known,
    ctx.world.classics,
    ctx.deps.random(),
  );
  if (imported === null) {
    throw badRequest('Ese guardado es de una versión más nueva del juego: actualiza la página.');
  }
  const { profile } = await mutateProfile(ctx, player.userId, (cloud) => ({
    profile: mergeGuest(cloud, imported.profile),
    result: null,
  }));
  await ctx.deps.store.updatePlayer(player.userId, { migratedAt: ctx.now });
  ctx.deps.log?.('migrate', { userId: player.userId, ...imported.report });
  return { profile: redactProfile(profile), report: imported.report };
}

/** The professor's tutorial was seen (4G-I): the first choice of a starter shows it only once. */
export async function tutorialSeen(ctx: Context): Promise<ProfileResponse> {
  const player = await requirePlayer(ctx);
  const { profile } = await mutateProfile(ctx, player.userId, (p) => ({
    profile: p.firstStarterChosen ? p : { ...p, firstStarterChosen: true },
    result: null,
  }));
  return { profile: redactProfile(profile) };
}

export async function exportData(ctx: Context): Promise<ExportResponse> {
  const player = await requirePlayer(ctx);
  await limit(ctx, 'export', HOUR, 5);
  const row = await ctx.deps.store.getProfile(player.userId);
  const rest = await ctx.deps.store.exportUser(player.userId);
  return {
    exportedAt: ctx.now,
    player: {
      ...playerView(player),
      ageConfirmedAt: player.ageConfirmedAt,
      termsVersion: player.termsVersion,
    },
    profile: redactProfile(row?.data ?? emptyProfile(1, ctx.world.classics)),
    runs: rest.runs,
    scores: rest.scores,
    reports: rest.reports,
  };
}

/**
 * Deletes the account: every row of the player, then the identity at the auth provider. It only
 * needs a valid token (not a registered player), so a delete cut half way can be repeated.
 */
export async function deleteAccount(ctx: Context): Promise<{ readonly deleted: true }> {
  const userId = requireUser(ctx);
  await ctx.deps.store.deleteUser(userId);
  await ctx.deps.identity.deleteUser(userId);
  ctx.deps.log?.('delete', { userId });
  return { deleted: true };
}

export async function report(ctx: Context, body: unknown): Promise<{ readonly reported: true }> {
  const player = await requirePlayer(ctx);
  const publicId = asRecord(body).publicId;
  if (typeof publicId !== 'string') throw badRequest('Falta a quién denuncias.');
  const target = await ctx.deps.store.getPlayerByPublicId(publicId);
  if (target === null) throw new HttpError(404, 'not_found', 'Ese jugador no existe.');
  if (target.userId === player.userId) throw badRequest('No puedes denunciarte a ti mismo.');
  await limit(ctx, 'report', DAY, 20, 'Has enviado muchas denuncias hoy.');
  const reporters = await ctx.deps.store.addReport(
    { reporter: player.userId, target: target.userId, createdAt: ctx.now },
    target.nicknameChangedAt,
  );
  if (reporters >= REPORTS_TO_HIDE && !target.nicknameHidden) {
    await ctx.deps.store.updatePlayer(target.userId, { nicknameHidden: true });
    ctx.deps.log?.('nickname_hidden', { target: target.publicId, reporters });
  }
  return { reported: true };
}
