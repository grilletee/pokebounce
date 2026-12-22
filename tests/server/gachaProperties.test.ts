import { describe, expect, it } from 'vitest';
import { BANNER_ROTATION, GACHA_RULES, gameConfig } from '../../src/data';
import { createRng, nextInt } from '../../src/domain';
import {
  activeBanners,
  type Banner,
  drawGacha,
  emptyProfile,
  type Profile,
  type Pull,
} from '../../src/meta';
import { gachaWorld } from '../../src/online';
import { DAY, MINUTE } from '../../src/server/context';
import { type TestServer, testServer } from './harness';

/**
 * Sprint 6A, block 2: the property tests of the gacha (tests/meta/gacha.test.ts, ADR-057/060) run
 * twice, against the pure `meta` and against the SERVER over HTTP (in memory). The suite is written
 * once against `Drawer`, so both pass exactly the same checks. The server runs fewer sequences (each
 * draw is a request); an equivalence test then shows, for thousands of random states, that the
 * server gives exactly what `meta` gives, so every other property of `meta` holds for it too.
 */
const rules = GACHA_RULES;
const world = gachaWorld(gameConfig);
const today = BANNER_ROTATION.epochDay + 3;
const bannersOn = (day: number): readonly Banner[] =>
  activeBanners(world.catalog, world.bannerInput, day);
const legendaries = new Set(world.legends.map((e) => e.species));

type Outcome = { ok: true; pulls: readonly Pull[] } | { ok: false; reason: string };

interface Sequence {
  draw(banner: Banner, day: number, count?: number): Promise<Outcome>;
  profile(): Promise<Profile>;
}

interface Drawer {
  readonly name: string;
  /** Fraction of the sequences of the meta tests this one runs. */
  readonly scale: number;
  begin(start: Profile): Promise<Sequence>;
}

const metaDrawer: Drawer = {
  name: 'meta',
  scale: 1,
  begin: async (start) => {
    let p = start;
    return {
      draw: async (banner, _day, count = 1) => {
        const out = drawGacha(p, banner, rules, count);
        if (!out.ok) return { ok: false, reason: out.reason };
        p = out.profile;
        return { ok: true, pulls: out.pulls };
      },
      profile: async () => p,
    };
  },
};

function serverDrawer(): Drawer {
  let server: TestServer | null = null;
  let n = 0;
  return {
    name: 'server',
    scale: 0.25,
    begin: async (start) => {
      server ??= testServer();
      const s = server;
      const user = `u${n++}`;
      await s.register(user);
      const row = await s.store.getProfile(`dev-${user}`);
      await s.store.saveProfile(`dev-${user}`, row?.rev ?? 1, start);
      let calls = 0;
      return {
        draw: async (banner, day, count = 1) => {
          // A minute per draw, within the same day: the limit is 60 draws a minute.
          s.setNow(day * DAY + (calls++ % 1200) * MINUTE + 1);
          const res = await s.call('POST', '/gacha/draw', {
            user,
            body: { banner: banner.key, count },
          });
          if (res.status !== 200) return { ok: false, reason: String(res.body.error) };
          return { ok: true, pulls: res.body.pulls as Pull[] };
        },
        profile: async () => (await s.store.getProfile(`dev-${user}`))?.data as Profile,
      };
    },
  };
}

const rich = (seed: number, coins = 1e9): Profile => ({ ...emptyProfile(seed), coins });
const standard = bannersOn(today)[0] as Banner;
const limited = bannersOn(today).filter((b) => b.featured5.length > 0);

function suite(drawer: Drawer): void {
  const seqs = (n: number): number => Math.max(4, Math.round(n * drawer.scale));

  describe(`the gacha's guarantees against ${drawer.name}`, { timeout: 120_000 }, () => {
    it('never more than `hardAt` draws without a ★5, nor `fourEvery` without a ★4 or better', async () => {
      let longest5 = 0;
      for (let seed = 1; seed <= seqs(60); seed++) {
        const banner = seed % 2 === 0 ? standard : (limited[seed % limited.length] as Banner);
        const seq = await drawer.begin(rich(seed * 7919));
        let since5 = 0;
        let since4 = 0;
        for (let i = 0; i < 400; i++) {
          const out = await seq.draw(banner, today);
          if (!out.ok) throw new Error(out.reason);
          for (const pull of out.pulls) {
            since5 = pull.stars === 5 ? 0 : since5 + 1;
            since4 = pull.stars >= 4 ? 0 : since4 + 1;
            longest5 = Math.max(longest5, since5);
            expect(since5).toBeLessThan(rules.hardAt);
            expect(since4).toBeLessThan(rules.fourEvery);
            expect(legendaries.has(pull.species)).toBe(false);
          }
        }
      }
      expect(longest5).toBeGreaterThan(rules.softFrom);
    });

    it('the featured ★5 comes within two hard pities, even when the weeks change', async () => {
      for (let seed = 1; seed <= seqs(300); seed++) {
        const seq = await drawer.begin(rich(seed * 104729));
        let got = -1;
        for (let i = 0; i < 2 * rules.hardAt && got < 0; i++) {
          const day = today + Math.floor(i / 20) * BANNER_ROTATION.periodDays;
          const banner = bannersOn(day).find(
            (b) => b.kind === (seed % 2 === 0 ? 'pseudo' : 'starter'),
          );
          if (banner === undefined) throw new Error('weekly banner');
          const out = await seq.draw(banner, day);
          if (!out.ok) throw new Error(out.reason);
          const pull = out.pulls[0];
          if (pull?.stars === 5 && pull.featured) {
            got = i;
            expect(banner.featured5).toContain(pull.species);
          }
        }
        expect(got).toBeGreaterThanOrEqual(0);
      }
    });

    it('a x10 is exactly ten draws of one and costs ten; without coins nothing is drawn', async () => {
      const start = rich(77, rules.cost * rules.multi);
      const ten = await drawer.begin(start);
      const tenOut = await ten.draw(limited[1] as Banner, today, rules.multi);
      if (!tenOut.ok) throw new Error(tenOut.reason);
      const ones = await drawer.begin(start);
      const singles: string[] = [];
      for (let i = 0; i < rules.multi; i++) {
        const out = await ones.draw(limited[1] as Banner, today);
        if (!out.ok) throw new Error(out.reason);
        singles.push(...out.pulls.map((p) => p.species));
      }
      expect(tenOut.pulls.map((p) => p.species)).toEqual(singles);
      expect(await ten.profile()).toEqual(await ones.profile());
      expect((await ten.profile()).coins).toBe(0);
      const poor = await drawer.begin(rich(1, rules.cost * rules.multi - 1));
      expect(await poor.draw(standard, today, rules.multi)).toEqual({ ok: false, reason: 'coins' });
      expect((await poor.profile()).coins).toBe(rules.cost * rules.multi - 1);
    });

    it('a ★5 is the featured one about half the time on a limited banner (the 50/50)', async () => {
      let fives = 0;
      let featured = 0;
      for (let seed = 1; seed <= seqs(80); seed++) {
        const seq = await drawer.begin(rich(seed * 31337));
        let owedBefore = false;
        for (let i = 0; i < 160; i++) {
          const out = await seq.draw(limited[0] as Banner, today);
          if (!out.ok) throw new Error(out.reason);
          const pull = out.pulls[0];
          if (pull?.stars !== 5) continue;
          // Only the ★5 that were a real 50/50 (not paid by a debt) count.
          if (!owedBefore) {
            fives += 1;
            if (pull.featured) featured += 1;
          }
          owedBefore = !pull.featured;
        }
      }
      expect(fives).toBeGreaterThan(20);
      expect(featured / fives).toBeGreaterThan(0.3);
      expect(featured / fives).toBeLessThan(0.8);
    });
  });
}

suite(metaDrawer);
suite(serverDrawer());

describe('the server draws exactly what meta draws (equivalence, random states)', () => {
  it('pulls and profile, for random seeds, coins, pity, banners, counts and days', async () => {
    const s = testServer();
    const rng = createRng(2026);
    await s.register('eq');
    for (let k = 0; k < 400; k++) {
      const day = today + nextInt(rng, 60);
      const list = bannersOn(day);
      const banner = list[nextInt(rng, list.length)] as Banner;
      const base = emptyProfile(1 + nextInt(rng, 1_000_000), world.classics);
      const start: Profile = {
        ...base,
        coins: nextInt(rng, 3) === 0 ? nextInt(rng, 1000) : 100_000,
        gacha: {
          ...base.gacha,
          draws: nextInt(rng, 500),
          pity5: nextInt(rng, rules.hardAt),
          pity4: nextInt(rng, rules.fourEvery),
        },
      };
      const count = nextInt(rng, 2) === 0 ? 1 : rules.multi;
      const row = await s.store.getProfile('dev-eq');
      await s.store.saveProfile('dev-eq', row?.rev ?? 1, start);
      s.setNow(day * DAY + 1000);
      const res = await s.call('POST', '/gacha/draw', {
        user: 'eq',
        body: { banner: banner.key, count },
      });
      const expected = drawGacha(start, banner, rules, count);
      if (!expected.ok) {
        expect(res.status).toBe(400);
        expect((await s.store.getProfile('dev-eq'))?.data).toEqual(start);
        continue;
      }
      expect(res.status).toBe(200);
      expect(res.body.pulls).toEqual(expected.pulls);
      expect((await s.store.getProfile('dev-eq'))?.data).toEqual(expected.profile);
      // The copy the player receives has everything but the seed.
      expect(res.body.profile).toEqual({
        ...expected.profile,
        gacha: { ...expected.profile.gacha, seed: 0 },
      });
      s.advance(60_000);
    }
  }, 120_000);
});
