import { GACHA_RULES } from '../data';
import { activeBanners, drawGacha, drawLegend, legendBanner, levelUp } from '../meta';
import {
  type DrawResponse,
  dayOf,
  type LegendResponse,
  type ProfileResponse,
  redactProfile,
} from '../online';
import { type Context, limit, MINUTE, mutateProfile, type Route, requirePlayer } from './context';
import { asRecord, badRequest, HttpError } from './http';

/**
 * The economy on the server (sprint 6A, block 2; ADR-061 §3): the gacha, its pity and the weekly
 * banners, the legendary keys and the candies, all with the pure functions of `meta` on the stored
 * profile, whose gacha seed only the server knows. The day of the banners is the server's.
 */
export function economyRoutes(): Record<string, Route> {
  return {
    'POST /gacha/draw': (ctx, body) => draw(ctx, body),
    'POST /gacha/legend': (ctx) => legend(ctx),
    'POST /collection/level-up': (ctx, body) => raise(ctx, body),
  };
}

export async function draw(ctx: Context, body: unknown): Promise<DrawResponse> {
  const player = await requirePlayer(ctx);
  const b = asRecord(body);
  const count = b.count;
  if (count !== 1 && count !== GACHA_RULES.multi) {
    throw badRequest(`Se tira de 1 en 1 o de ${GACHA_RULES.multi} en ${GACHA_RULES.multi}.`);
  }
  if (typeof b.banner !== 'string') throw badRequest('Falta el cartel.');
  await limit(ctx, 'draw', MINUTE, 60);
  const banner = activeBanners(ctx.world.catalog, ctx.world.bannerInput, dayOf(ctx.now)).find(
    (candidate) => candidate.key === b.banner,
  );
  if (banner === undefined) {
    throw new HttpError(409, 'banner_expired', 'Ese cartel ya no está: los carteles han cambiado.');
  }
  const { profile, result } = await mutateProfile(ctx, player.userId, (p) => {
    const out = drawGacha(p, banner, GACHA_RULES, count);
    if (!out.ok) {
      throw out.reason === 'coins'
        ? new HttpError(400, 'coins', 'No tienes monedas suficientes.')
        : new HttpError(409, 'conflict', 'Ese cartel no tiene nada que dar.');
    }
    return { profile: out.profile, result: out.pulls };
  });
  ctx.deps.log?.('draw', { userId: player.userId, banner: banner.key, count });
  return { pulls: result, profile: redactProfile(profile) };
}

export async function legend(ctx: Context): Promise<LegendResponse> {
  const player = await requirePlayer(ctx);
  await limit(ctx, 'draw', MINUTE, 60);
  const banner = legendBanner(ctx.world.catalog, ctx.world.bannerInput, dayOf(ctx.now));
  if (banner === null)
    throw new HttpError(409, 'banner_expired', 'El Santuario está cerrado ahora.');
  const { profile, result } = await mutateProfile(ctx, player.userId, (p) => {
    const out = drawLegend(p, banner, GACHA_RULES);
    if (!out.ok) {
      throw out.reason === 'keys'
        ? new HttpError(400, 'keys', 'Te falta una llave entera (sus fragmentos).')
        : new HttpError(409, 'conflict', 'El Santuario no tiene nada que dar.');
    }
    return { profile: out.profile, result: out.pull };
  });
  ctx.deps.log?.('legend', { userId: player.userId, legendary: result.legendary });
  return { pull: result, profile: redactProfile(profile) };
}

export async function raise(ctx: Context, body: unknown): Promise<ProfileResponse> {
  const player = await requirePlayer(ctx);
  const species = asRecord(body).species;
  if (typeof species !== 'string') throw badRequest('Falta el Pokémon.');
  await limit(ctx, 'level', MINUTE, 120);
  const { profile } = await mutateProfile(ctx, player.userId, (p) => {
    if (p.owned[species] === undefined) {
      throw new HttpError(400, 'not_owned', 'Ese Pokémon no está en tu colección.');
    }
    const next = levelUp(p, species);
    if (next === p)
      throw new HttpError(400, 'candies', 'No tienes caramelos suficientes (o ya está al máximo).');
    return { profile: next, result: null };
  });
  return { profile: redactProfile(profile) };
}
