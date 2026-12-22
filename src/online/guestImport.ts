import {
  type BannerProgress,
  candiesBetween,
  FRAGMENTS_PER_LEGEND,
  migrateProfile,
  type OwnedPokemon,
  type Profile,
} from '../meta';

/**
 * The guest save uploaded to a new account, once (sprint 6A, decision 2: "todo, marcado y con
 * topes"). A guest save lives in the browser, where anyone can edit it, so:
 *  - everything comes up (the collection, its levels, the Pokédex, the history), and every Pokémon
 *    that is not one of the classic starters is marked `origin: 'guest'` (a future trade refuses it);
 *  - coins, candies (those kept and those spent on levels) and key fragments are cut to what the runs
 *    played could have earned, with an absolute ceiling for a save that lies about its runs too;
 *  - the pity cannot be more than the draws made, and the gacha gets a NEW seed from the server.
 * Pure: the client runs it to show what will come up before the player confirms, and the server
 * runs it again on what arrives.
 */
export const GUEST_CAPS = {
  /** A won run pays ~400 coins with today's numbers (`rewards.ts`). */
  coinsPerRun: 400,
  coinsMax: 20_000,
  /** Candies a run can give: the starter's, plus the bosses captured that you own. */
  candiesPerRun: 25,
  candiesMax: 2_000,
  runsMax: 10_000,
  /** Bosses in a run (three intermediate ones and the final legendary). */
  bossesPerRun: 4,
} as const;

export interface GuestImportReport {
  /** Pokémon of the collection that came up (the classic starters not counted). */
  readonly pokemon: number;
  readonly coins: { readonly had: number; readonly kept: number };
  /** Candies kept, all species together. */
  readonly candies: { readonly had: number; readonly kept: number };
  readonly fragments: { readonly had: number; readonly kept: number };
  /** Pokémon whose permanent level was lowered (more levels than the runs could pay for). */
  readonly levelsCut: number;
  readonly runs: number;
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

/**
 * The profile a guest save becomes in the cloud, and what was cut. Null: the save is of a newer
 * version of the game than this one (it is not read, so nothing is lost).
 */
export function importGuest(
  raw: unknown,
  known: (species: string) => boolean,
  classics: readonly string[],
  freshSeed: number,
): { readonly profile: Profile; readonly report: GuestImportReport } | null {
  const read = migrateProfile(raw, known, freshSeed, classics);
  if (read === null) return null;
  const runs = Math.min(read.stats.runs, GUEST_CAPS.runsMax);
  const wins = Math.min(read.stats.wins, runs);
  const bosses = Math.min(read.stats.bossesDefeated, runs * GUEST_CAPS.bossesPerRun);
  const coins = Math.min(read.coins, runs * GUEST_CAPS.coinsPerRun, GUEST_CAPS.coinsMax);
  const fragments = Math.min(read.legend.fragments, wins * FRAGMENTS_PER_LEGEND);

  // The candy budget pays for the levels first (in the order of the ids, so it is the same every
  // time), then for the candies kept.
  let budget = Math.min(runs * GUEST_CAPS.candiesPerRun, GUEST_CAPS.candiesMax);
  const owned: Record<string, OwnedPokemon> = {};
  let levelsCut = 0;
  for (const id of Object.keys(read.owned).sort()) {
    const had = read.owned[id]?.level ?? 1;
    let level = had;
    while (level > 1 && candiesBetween(1, level) > budget) level -= 1;
    budget -= candiesBetween(1, level);
    if (level < had) levelsCut += 1;
    owned[id] = classics.includes(id) ? { level } : { level, origin: 'guest' };
  }
  const candies: Record<string, number> = {};
  for (const id of Object.keys(read.candies).sort()) {
    const n = Math.min(read.candies[id] ?? 0, budget);
    budget -= n;
    if (n > 0) candies[id] = n;
  }

  let caughtLeft = bosses;
  const caught: Record<string, number> = {};
  for (const id of Object.keys(read.caught).sort()) {
    const n = Math.min(read.caught[id] ?? 0, caughtLeft);
    caughtLeft -= n;
    if (n > 0) caught[id] = n;
  }

  const g = read.gacha;
  const banners: Record<string, BannerProgress> = {};
  for (const [key, progress] of Object.entries(g.banners)) {
    banners[key] = { ...progress, draws: Math.min(progress.draws, g.draws) };
  }
  const profile: Profile = {
    ...read,
    coins,
    candies,
    owned,
    caught,
    legend: {
      fragments,
      draws: read.legend.draws,
      pity: Math.min(read.legend.pity, read.legend.draws),
    },
    gacha: {
      ...g,
      seed: freshSeed >>> 0 || 1,
      pity5: Math.min(g.pity5, g.draws),
      pity4: Math.min(g.pity4, g.draws),
      banners,
    },
    stats: { runs, wins, bossesDefeated: bosses },
  };
  return {
    profile,
    report: {
      pokemon: Object.keys(owned).filter((id) => !classics.includes(id)).length,
      coins: { had: read.coins, kept: coins },
      candies: { had: sum(Object.values(read.candies)), kept: sum(Object.values(candies)) },
      fragments: { had: read.legend.fragments, kept: fragments },
      levelsCut,
      runs,
    },
  };
}

const addCounts = (
  a: Readonly<Record<string, number>>,
  b: Readonly<Record<string, number>>,
): Record<string, number> => {
  const out: Record<string, number> = { ...a };
  for (const [id, n] of Object.entries(b)) out[id] = (out[id] ?? 0) + n;
  return out;
};

/**
 * The cloud profile with an imported guest save added to it (the account may have progress already:
 * a player who played online on the phone and then logs in on a computer with a guest save). Coins,
 * candies, captures, fragments and numbers add up; the collection is the union, at the higher level
 * (a Pokémon the cloud already had keeps its cloud origin). The gacha keeps the cloud's secret seed,
 * and its pity and history too once the cloud has drawn; before that, the guest's (already capped).
 */
export function mergeGuest(cloud: Profile, guest: Profile): Profile {
  const owned: Record<string, OwnedPokemon> = { ...guest.owned };
  for (const [id, mine] of Object.entries(cloud.owned)) {
    const theirs = guest.owned[id];
    owned[id] =
      theirs === undefined ? mine : { ...mine, level: Math.max(mine.level, theirs.level) };
  }
  const cloudDrew = cloud.gacha.draws > 0;
  return {
    ...cloud,
    coins: cloud.coins + guest.coins,
    candies: addCounts(cloud.candies, guest.candies),
    owned,
    seen: [...new Set([...cloud.seen, ...guest.seen, ...Object.keys(owned)])].sort(),
    firstStarterChosen: cloud.firstStarterChosen || guest.firstStarterChosen,
    caught: addCounts(cloud.caught, guest.caught),
    legend: {
      ...(cloud.legend.draws > 0 ? cloud.legend : guest.legend),
      fragments: cloud.legend.fragments + guest.legend.fragments,
    },
    gacha: cloudDrew ? cloud.gacha : { ...guest.gacha, seed: cloud.gacha.seed },
    stats: {
      runs: cloud.stats.runs + guest.stats.runs,
      wins: cloud.stats.wins + guest.stats.wins,
      bossesDefeated: cloud.stats.bossesDefeated + guest.stats.bossesDefeated,
    },
  };
}

/** A guest save has something worth uploading: more than a new profile has. */
export function hasGuestProgress(profile: Profile, classics: readonly string[]): boolean {
  return (
    profile.stats.runs > 0 ||
    profile.coins > 0 ||
    Object.keys(profile.owned).some((id) => !classics.includes(id))
  );
}
