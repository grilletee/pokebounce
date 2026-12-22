import { describe, expect, it } from 'vitest';
import { BANNER_ROTATION, GACHA_RULES, gameConfig } from '../../src/data';
import { activeBanners, type Profile } from '../../src/meta';
import { gachaWorld } from '../../src/online';
import { DAY } from '../../src/server/context';
import { testServer } from './harness';

const rules = GACHA_RULES;
const world = gachaWorld(gameConfig);
const day = BANNER_ROTATION.epochDay + 10;
const banners = activeBanners(world.catalog, world.bannerInput, day);
const standard = banners[0]?.key ?? 'standard';

async function withProfile(change: (p: Profile) => Profile) {
  const s = testServer();
  s.setNow(day * DAY + 3_600_000);
  await s.register('ana');
  const row = await s.store.getProfile('dev-ana');
  if (row === null) throw new Error('no profile');
  await s.store.saveProfile('dev-ana', row.rev, change(row.data));
  return s;
}

describe('the economy on the server (6A, block 2)', () => {
  it('two draws at the same time with coins for one: one is drawn, never both', async () => {
    const s = await withProfile((p) => ({ ...p, coins: rules.cost }));
    const both = await Promise.all([
      s.call('POST', '/gacha/draw', { user: 'ana', body: { banner: standard, count: 1 } }),
      s.call('POST', '/gacha/draw', { user: 'ana', body: { banner: standard, count: 1 } }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(both.find((r) => r.status === 400)?.body.error).toBe('coins');
    const stored = (await s.store.getProfile('dev-ana'))?.data;
    expect(stored?.coins).toBe(0);
    expect(stored?.gacha.draws).toBe(1);
  });

  it('only 1 or x10; only the banners open today on the server; 60 draws a minute', async () => {
    const s = await withProfile((p) => ({ ...p, coins: 1e9 }));
    const draw = (banner: string, count: number) =>
      s.call('POST', '/gacha/draw', { user: 'ana', body: { banner, count } });
    expect((await draw(standard, 3)).status).toBe(400);
    expect((await draw('pseudo@-5', 1)).body.error).toBe('banner_expired');
    // The limit counts attempts: the refused banner above was the first of the 60.
    for (let i = 0; i < 59; i++) expect((await draw(standard, 1)).status).toBe(200);
    expect((await draw(standard, 1)).status).toBe(429);
    s.advance(60_000);
    expect((await draw(standard, 1)).status).toBe(200);
  });

  it('a banner of last week is refused once the week changed', async () => {
    const s = await withProfile((p) => ({ ...p, coins: 1e9 }));
    const weekly = banners.find((b) => b.kind === 'pseudo');
    if (weekly === undefined) throw new Error('no weekly banner');
    s.advance(BANNER_ROTATION.periodDays * DAY);
    const res = await s.call('POST', '/gacha/draw', {
      user: 'ana',
      body: { banner: weekly.key, count: 1 },
    });
    expect(res.body.error).toBe('banner_expired');
  });

  it('levels with candies on the server; not owned or not enough is refused', async () => {
    const id = world.classics[0] ?? 'bulbasaur';
    const s = await withProfile((p) => ({ ...p, candies: { [id]: 3 } }));
    const up = await s.call('POST', '/collection/level-up', { user: 'ana', body: { species: id } });
    expect(up.status).toBe(200);
    expect((up.body.profile as Profile).owned[id]?.level).toBe(2);
    const again = await s.call('POST', '/collection/level-up', {
      user: 'ana',
      body: { species: id },
    });
    expect(again.body.error).toBe('candies');
    const notMine = await s.call('POST', '/collection/level-up', {
      user: 'ana',
      body: { species: 'dratini' },
    });
    expect(notMine.body.error).toBe('not_owned');
  });

  it('the legendary banner takes a whole key on the server', async () => {
    const s = await withProfile((p) => ({
      ...p,
      legend: { ...p.legend, fragments: rules.legend.keyFragments },
    }));
    const opened = await s.call('POST', '/gacha/legend', { user: 'ana' });
    expect(opened.status).toBe(200);
    expect((opened.body.profile as Profile).legend.fragments).toBe(0);
    expect((await s.call('POST', '/gacha/legend', { user: 'ana' })).body.error).toBe('keys');
  });

  it('nothing for a guest or an account that did not register', async () => {
    const s = testServer();
    expect(
      (await s.call('POST', '/gacha/draw', { body: { banner: standard, count: 1 } })).status,
    ).toBe(401);
    expect(
      (await s.call('POST', '/gacha/draw', { user: 'bea', body: { banner: standard, count: 1 } }))
        .body.error,
    ).toBe('not_registered');
  });
});
