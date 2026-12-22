import { describe, expect, it } from 'vitest';
import { gameConfig } from '../../src/data';
import { createRng, nextInt, nextU32 } from '../../src/domain';
import { candiesBetween, emptyProfile, migrateProfile, type Profile } from '../../src/meta';
import {
  GUEST_CAPS,
  gachaWorld,
  hasGuestProgress,
  importGuest,
  mergeGuest,
} from '../../src/online';

const world = gachaWorld(gameConfig);
const known = (id: string): boolean => gameConfig.species[id] !== undefined;
const pool = world.pool;

/** A guest save with random numbers (some absurd): what anyone could write into localStorage. */
function randomSave(seed: number): unknown {
  const rng = createRng(seed);
  const owned: Record<string, unknown> = {};
  const candies: Record<string, number> = {};
  for (let i = 0; i < nextInt(rng, 12); i++) {
    const id = pool[nextInt(rng, pool.length)] ?? 'dratini';
    owned[id] = { level: 1 + nextInt(rng, 10) };
    candies[id] = nextInt(rng, 2) === 0 ? nextInt(rng, 50) : nextU32(rng);
  }
  const runs = nextInt(rng, 3) === 0 ? nextU32(rng) : nextInt(rng, 40);
  return {
    version: 3,
    coins: nextInt(rng, 2) === 0 ? nextInt(rng, 5000) : 1e12,
    owned,
    candies,
    stats: { runs, wins: nextInt(rng, 100), bossesDefeated: nextInt(rng, 500) },
    legend: { fragments: nextInt(rng, 1000), draws: nextInt(rng, 5), pity: nextInt(rng, 50) },
    gacha: {
      seed: 5,
      draws: nextInt(rng, 30),
      pity5: nextInt(rng, 90),
      pity4: nextInt(rng, 20),
      banners: {},
      history: [],
    },
    caught: { [pool[0] ?? 'dratini']: nextInt(rng, 100) },
  };
}

describe('guest import (6A, decision 2)', () => {
  it('property: never more than the runs could earn, everything new marked, a new seed', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const raw = randomSave(seed);
      const read = migrateProfile(raw, known, 9, world.classics) as Profile;
      const out = importGuest(raw, known, world.classics, 777);
      expect(out).not.toBeNull();
      if (out === null) continue;
      const p = out.profile;
      const runs = Math.min(read.stats.runs, GUEST_CAPS.runsMax);
      expect(p.coins).toBeLessThanOrEqual(
        Math.min(runs * GUEST_CAPS.coinsPerRun, GUEST_CAPS.coinsMax),
      );
      const spent = Object.values(p.owned).reduce((a, o) => a + candiesBetween(1, o.level), 0);
      const kept = Object.values(p.candies).reduce((a, n) => a + n, 0);
      expect(spent + kept).toBeLessThanOrEqual(
        Math.min(runs * GUEST_CAPS.candiesPerRun, GUEST_CAPS.candiesMax),
      );
      expect(p.legend.fragments).toBeLessThanOrEqual(p.stats.wins);
      expect(p.stats.wins).toBeLessThanOrEqual(p.stats.runs);
      expect(p.gacha.pity5).toBeLessThanOrEqual(p.gacha.draws);
      expect(p.gacha.seed).toBe(777);
      // Nothing is lost from the collection: every Pokémon comes up (perhaps at a lower level).
      expect(Object.keys(p.owned).sort()).toEqual(Object.keys(read.owned).sort());
      for (const [id, o] of Object.entries(p.owned)) {
        expect(o.origin).toBe(world.classics.includes(id) ? undefined : 'guest');
        expect(o.level).toBeLessThanOrEqual(read.owned[id]?.level ?? 1);
      }
      expect(out.report.coins.kept).toBe(p.coins);
    }
  });

  it('an honest save comes up whole', () => {
    const honest: Profile = {
      ...emptyProfile(3, world.classics),
      coins: 350,
      owned: { ...emptyProfile(3, world.classics).owned, dratini: { level: 2 } },
      candies: { dratini: 4 },
      stats: { runs: 2, wins: 0, bossesDefeated: 1 },
    };
    const out = importGuest(honest, known, world.classics, 1);
    expect(out?.profile.coins).toBe(350);
    expect(out?.profile.owned.dratini).toEqual({ level: 2, origin: 'guest' });
    expect(out?.profile.candies).toEqual({ dratini: 4 });
    expect(out?.report.levelsCut).toBe(0);
  });

  it('a save of a newer version is not read', () => {
    expect(importGuest({ version: 99 }, known, world.classics, 1)).toBeNull();
  });

  it('merge: adds up, the union at the higher level, the cloud seed and the cloud origin win', () => {
    const cloud: Profile = {
      ...emptyProfile(42, world.classics),
      coins: 100,
      owned: { ...emptyProfile(42, world.classics).owned, dratini: { level: 3 } },
      gacha: { ...emptyProfile(42).gacha, draws: 4, pity5: 4 },
    };
    const guest: Profile = {
      ...emptyProfile(5, world.classics),
      coins: 50,
      owned: {
        ...emptyProfile(5, world.classics).owned,
        dratini: { level: 5, origin: 'guest' },
        larvitar: { level: 1, origin: 'guest' },
      },
      gacha: { ...emptyProfile(5).gacha, draws: 9, pity5: 9 },
      stats: { runs: 2, wins: 1, bossesDefeated: 2 },
    };
    const merged = mergeGuest(cloud, guest);
    expect(merged.coins).toBe(150);
    expect(merged.owned.dratini).toEqual({ level: 5 });
    expect(merged.owned.larvitar).toEqual({ level: 1, origin: 'guest' });
    expect(merged.gacha.seed).toBe(42);
    expect(merged.gacha.pity5).toBe(4);
    expect(mergeGuest({ ...cloud, gacha: { ...cloud.gacha, draws: 0 } }, guest).gacha).toEqual({
      ...guest.gacha,
      seed: 42,
    });
    expect(merged.stats.runs).toBe(2);
  });

  it('a fresh save has nothing to upload', () => {
    expect(hasGuestProgress(emptyProfile(1, world.classics), world.classics)).toBe(false);
    expect(hasGuestProgress({ ...emptyProfile(1, world.classics), coins: 5 }, world.classics)).toBe(
      true,
    );
  });
});
