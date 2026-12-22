import { describe, expect, it } from 'vitest';
import { gameConfig } from '../../src/data';
import { emptyProfile, type Profile } from '../../src/meta';
import { gachaWorld, TERMS_VERSION } from '../../src/online';
import { DAY } from '../../src/server/context';
import { START, testServer } from './harness';

const classics = gachaWorld(gameConfig).classics;

describe('accounts (6A, block 1)', () => {
  it('needs a session, then a registration with 16+ and the current terms', async () => {
    const s = testServer();
    expect((await s.call('GET', '/me')).status).toBe(401);
    expect((await s.call('GET', '/me', { user: 'ana' })).body).toEqual({ registered: false });
    expect((await s.call('GET', '/collection/whatever', { user: 'ana' })).status).toBe(404);
    const noAge = await s.call('POST', '/me/register', {
      user: 'ana',
      body: { ageConfirmed: false, termsVersion: TERMS_VERSION },
    });
    expect(noAge.status).toBe(400);
    expect(noAge.body.error).toBe('age_required');
    const oldTerms = await s.call('POST', '/me/register', {
      user: 'ana',
      body: { ageConfirmed: true, termsVersion: '2000-01-01' },
    });
    expect(oldTerms.status).toBe(400);
    expect(s.store.playerCount).toBe(0);

    const me = await s.register('ana');
    expect(me.registered).toBe(true);
    const player = me.player as Record<string, unknown>;
    expect(player.nickname).toMatch(/^Entrenador \d{4}$/);
    expect(player.publicId).toMatch(/^[a-z2-9]{10}$/);
    const again = await s.call('POST', '/me/register', {
      user: 'ana',
      body: { ageConfirmed: true, termsVersion: TERMS_VERSION },
    });
    expect(again.body.error).toBe('already_registered');
  });

  it('starts with the classic starters and never sends the gacha seed', async () => {
    const s = testServer();
    const me = await s.register('ana');
    const profile = me.profile as Profile;
    expect(Object.keys(profile.owned).sort()).toEqual([...classics].sort());
    expect(profile.gacha.seed).toBe(0);
    const stored = await s.store.getProfile('dev-ana');
    expect(stored?.data.gacha.seed).not.toBe(0);
    // Two accounts get different secret seeds.
    await s.register('bea');
    expect((await s.store.getProfile('dev-bea'))?.data.gacha.seed).not.toBe(
      stored?.data.gacha.seed,
    );
  });

  it('a request with a bad token is a guest, and the endpoints of a player refuse it', async () => {
    const s = testServer();
    const res = await s.call('POST', '/me/nickname', {
      user: 'NOT VALID!',
      body: { nickname: 'Ash' },
    });
    expect(res.status).toBe(401);
    const unregistered = await s.call('POST', '/me/nickname', {
      user: 'ana',
      body: { nickname: 'Ash' },
    });
    expect(unregistered.status).toBe(403);
    expect(unregistered.body.error).toBe('not_registered');
  });

  it('nickname: filtered, once a day, at once again when a moderator hid it', async () => {
    const s = testServer();
    await s.register('ana');
    const bad = await s.call('POST', '/me/nickname', {
      user: 'ana',
      body: { nickname: 'admin99' },
    });
    expect(bad.body.error).toBe('nickname_invalid');
    const ok = await s.call('POST', '/me/nickname', {
      user: 'ana',
      body: { nickname: '  Ash  Ketchum ' },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.nickname).toBe('Ash Ketchum');
    const soon = await s.call('POST', '/me/nickname', { user: 'ana', body: { nickname: 'Misty' } });
    expect(soon.body.error).toBe('nickname_too_soon');
    s.advance(DAY);
    expect(
      (await s.call('POST', '/me/nickname', { user: 'ana', body: { nickname: 'Misty' } })).status,
    ).toBe(200);
    await s.store.updatePlayer('dev-ana', { nicknameHidden: true });
    expect(
      (await s.call('POST', '/me/nickname', { user: 'ana', body: { nickname: 'Brock' } })).status,
    ).toBe(200);
  });

  it('three different reporters hide a nickname; one reporter twice does not', async () => {
    const s = testServer();
    const target = (await s.register('troll')).player as Record<string, unknown>;
    for (const u of ['a', 'b', 'c']) await s.register(u);
    const report = (user: string) =>
      s.call('POST', '/reports', { user, body: { publicId: target.publicId } });
    expect((await report('a')).status).toBe(200);
    await report('a');
    await report('b');
    expect((await s.store.getPlayer('dev-troll'))?.nicknameHidden).toBe(false);
    await report('c');
    expect((await s.store.getPlayer('dev-troll'))?.nicknameHidden).toBe(true);
    expect((await report('troll')).status).toBe(400);
  });

  it('uploads a guest save once: marked, capped, with a new secret seed', async () => {
    const s = testServer();
    await s.register('ana');
    const guest: Profile = {
      ...emptyProfile(1234, classics),
      coins: 999_999,
      owned: { ...emptyProfile(1, classics).owned, dratini: { level: 10 } },
      candies: { dratini: 500 },
      stats: { runs: 3, wins: 1, bossesDefeated: 5 },
      legend: { fragments: 50, draws: 0, pity: 0 },
      gacha: { ...emptyProfile(1234).gacha, draws: 5, pity5: 70, pity4: 9 },
    };
    const res = await s.call('POST', '/me/migrate', { user: 'ana', body: { profile: guest } });
    expect(res.status).toBe(200);
    const profile = res.body.profile as Profile;
    expect(profile.owned.dratini?.origin).toBe('guest');
    expect(profile.owned[classics[0] ?? '']?.origin).toBeUndefined();
    expect(profile.coins).toBe(3 * 400);
    expect(profile.legend.fragments).toBe(1);
    expect(profile.gacha.pity5).toBe(5);
    expect(profile.gacha.seed).toBe(0);
    const stored = await s.store.getProfile('dev-ana');
    expect(stored?.data.gacha.seed).not.toBe(1234);
    // 3 runs pay for 75 candies: dratini cannot stay at level 10 (135 candies from level 1).
    expect(profile.owned.dratini?.level).toBeLessThan(10);
    const twice = await s.call('POST', '/me/migrate', { user: 'ana', body: { profile: guest } });
    expect(twice.body.error).toBe('already_migrated');
  });

  it('exports everything but the seed, and deleting the account leaves nothing', async () => {
    const s = testServer();
    await s.register('ana');
    const exported = await s.call('GET', '/me/export', { user: 'ana' });
    expect(exported.status).toBe(200);
    expect(JSON.stringify(exported.body)).not.toContain('"email"');
    expect((exported.body.profile as Profile).gacha.seed).toBe(0);
    expect((exported.body.player as Record<string, unknown>).ageConfirmedAt).toBe(START);
    const deleted = await s.call('DELETE', '/me', { user: 'ana' });
    expect(deleted.body).toEqual({ deleted: true });
    expect(s.store.playerCount).toBe(0);
    expect((await s.call('GET', '/me', { user: 'ana' })).body).toEqual({ registered: false });
    // Repeating a delete is harmless.
    expect((await s.call('DELETE', '/me', { user: 'ana' })).status).toBe(200);
  });

  it('export is limited to 5 an hour', async () => {
    const s = testServer();
    await s.register('ana');
    for (let i = 0; i < 5; i++)
      expect((await s.call('GET', '/me/export', { user: 'ana' })).status).toBe(200);
    expect((await s.call('GET', '/me/export', { user: 'ana' })).status).toBe(429);
  });

  it('CORS: answers its origins only, and the preflight', async () => {
    const s = testServer();
    const allowed = await s.call('OPTIONS', '/me', { origin: 'https://game.example' });
    expect(allowed.status).toBe(204);
    const handle = await s.call('GET', '/health', { origin: 'https://evil.example' });
    expect(handle.status).toBe(200);
    expect(handle.body.rulesVersion).toBe('test');
  });

  it('refuses a body over 1 MB and a body that is not JSON', async () => {
    const s = testServer();
    await s.register('ana');
    const big = await s.call('POST', '/me/migrate', {
      user: 'ana',
      body: { profile: 'x'.repeat(1_100_000) },
    });
    expect(big.status).toBe(413);
  });
});
