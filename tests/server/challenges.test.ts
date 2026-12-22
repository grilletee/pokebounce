import { describe, expect, it } from 'vitest';
import { gameConfig } from '../../src/data';
import { type Command, hashRun, summarizeRun, tick } from '../../src/domain';
import {
  configHash,
  encodeRecording,
  HIDDEN_NICKNAME,
  isoDate,
  type LeaderboardResponse,
  normalizeCommand,
  type RunSetup,
  startVerifiedRun,
} from '../../src/online';
import { DAY } from '../../src/server/context';
import { activePolicy, commandFor, type Policy, standStillPolicy } from '../bench/bots';
import { type TestServer, testServer } from './harness';

/** Sprint 6A, block 4: one seed for everyone, one score per player and challenge, a verified ranking. */
const HASH = configHash(gameConfig);

function play(setup: RunSetup, policy: Policy) {
  const { run, config } = startVerifiedRun(gameConfig, setup);
  const commands: Command[] = [];
  while (run.phase !== 'won' && run.phase !== 'lost' && commands.length < 60_000) {
    const cmd = normalizeCommand(commandFor(policy, run, config));
    commands.push(cmd);
    tick(run, cmd, config);
  }
  const summary = summarizeRun(run, config);
  return {
    text: encodeRecording(commands),
    ticks: commands.length,
    claimed: {
      ticks: commands.length,
      hash: hashRun(run),
      score: summary.score,
      result: summary.result,
    },
  };
}

async function challengeRun(s: TestServer, user: string, policy: Policy, mode = 'daily') {
  const list = (await s.call('GET', '/challenges')).body as Record<
    string,
    { starter: string; id: string }
  >;
  const challenge = list[mode];
  if (challenge === undefined) throw new Error('no challenge');
  const start = await s.call('POST', '/runs/start', {
    user,
    body: {
      mode,
      starter: challenge.starter,
      layout: null,
      rulesVersion: 'test',
      configHash: HASH,
    },
  });
  if (start.status !== 200) throw new Error(JSON.stringify(start.body));
  const { runId, setup } = start.body as { runId: string; setup: RunSetup };
  const played = play(setup, policy);
  s.advance((played.ticks / 60) * 1000);
  const done = await s.call('POST', '/runs/finish', {
    user,
    body: { runId, commands: played.text, claimed: played.claimed, seen: [] },
  });
  if (done.status !== 200) throw new Error(JSON.stringify(done.body));
  return { challengeId: challenge.id, setup, done: done.body, score: played.claimed.score };
}

const board = async (s: TestServer, id: string, user?: string) =>
  (await s.call('GET', `/leaderboard?challenge=${id}`, user === undefined ? {} : { user }))
    .body as unknown as LeaderboardResponse;

describe('challenges and ranking (6A, block 4)', () => {
  it('everyone gets the same setup: its seed, its starter at level 1, the standard field', async () => {
    const s = testServer();
    await s.register('ana');
    await s.register('bea');
    const list = (await s.call('GET', '/challenges')).body as Record<string, { starter: string }>;
    const starter = list.daily?.starter ?? '';
    const start = (user: string) =>
      s.call('POST', '/runs/start', {
        user,
        body: { mode: 'daily', starter, layout: 'a', rulesVersion: 'test', configHash: HASH },
      });
    const a = (await start('ana')).body.setup;
    const b = (await start('bea')).body.setup;
    expect(a).toEqual(b);
    expect(a).toMatchObject({ starter, permanentLevel: 1, wide: false });
  });

  it('the layout B, or another starter, cannot play a challenge', async () => {
    const s = testServer();
    await s.register('ana');
    const list = (await s.call('GET', '/challenges')).body as Record<string, { starter: string }>;
    const starter = list.daily?.starter ?? '';
    const wide = await s.call('POST', '/runs/start', {
      user: 'ana',
      body: { mode: 'daily', starter, layout: 'b', rulesVersion: 'test', configHash: HASH },
    });
    expect(wide.status).toBe(400);
    const other = ['bulbasaur', 'charmander', 'squirtle', 'pikachu'].find((id) => id !== starter);
    const wrong = await s.call('POST', '/runs/start', {
      user: 'ana',
      body: { mode: 'daily', starter: other, layout: null, rulesVersion: 'test', configHash: HASH },
    });
    expect(wrong.body.error).toBe('challenge_closed');
  });

  it('one score per player: the best stays; the ranking is in order with your place', async () => {
    const s = testServer();
    for (const u of ['ana', 'bea', 'cris']) await s.register(u);
    const weak = await challengeRun(s, 'ana', standStillPolicy);
    const strong = await challengeRun(s, 'bea', activePolicy);
    expect(strong.score).toBeGreaterThan(weak.score);
    expect(weak.done.ranking).toMatchObject({ rank: 1, improved: true });
    expect(strong.done.ranking).toMatchObject({ rank: 1, improved: true });
    // bea plays again, worse: her best stays.
    const worse = await challengeRun(s, 'bea', standStillPolicy);
    expect(worse.done.ranking).toMatchObject({ best: strong.score, improved: false, rank: 1 });
    // cris plays ana's very run (same seed, same bot): a tie goes to fewer ticks, then the earlier.
    await challengeRun(s, 'cris', standStillPolicy);
    const view = await board(s, weak.challengeId, 'cris');
    expect(view.total).toBe(3);
    expect(view.entries.map((e) => e.rank)).toEqual([1, 2, 3]);
    expect(view.entries[0]?.score).toBe(strong.score);
    expect(view.entries.map((e) => e.score)).toEqual(
      [...view.entries.map((e) => e.score)].sort((a, b) => b - a),
    );
    // ana and cris played the same commands on the same seed: the earlier one is ahead.
    expect(view.entries[1]?.nickname).not.toBe(view.entries[2]?.nickname);
    expect(view.me?.rank).toBe(3);
    // The ranking keeps the replays of its first runs, to audit them.
    expect(
      s.store.replayOf((await s.store.exportUser('dev-bea')).scores[0]?.runId ?? ''),
    ).not.toBeNull();
  }, 120_000);

  it('is public, without a session; shows a hidden nickname as hidden; never an account id', async () => {
    const s = testServer();
    await s.register('ana');
    const run = await challengeRun(s, 'ana', standStillPolicy);
    await s.store.updatePlayer('dev-ana', { nicknameHidden: true });
    const view = await board(s, run.challengeId);
    expect(view.me).toBeNull();
    expect(view.entries[0]?.nickname).toBe(HIDDEN_NICKNAME);
    expect(JSON.stringify(view)).not.toContain('dev-ana');
    expect((await s.call('GET', '/leaderboard?challenge=nope')).status).toBe(400);
    expect((await s.call('GET', '/leaderboard?challenge=d-2099-01-01')).status).toBe(400);
  }, 60_000);

  it('a run started before midnight counts for the challenge it started in', async () => {
    const s = testServer();
    await s.register('ana');
    const startDay = Math.floor(s.deps.now() / DAY);
    s.setNow(startDay * DAY + DAY - 30_000);
    const run = await challengeRun(s, 'ana', standStillPolicy);
    // The run lasts more than 30 s: it finished on the next day, and counts for the day it began.
    expect(Math.floor(s.deps.now() / DAY)).toBe(startDay + 1);
    expect(run.challengeId).toBe(`d-${isoDate(startDay)}`);
    expect((await board(s, run.challengeId)).total).toBe(1);
    expect((await s.call('GET', '/challenges')).body.daily).not.toMatchObject({
      id: run.challengeId,
    });
  }, 60_000);

  it('the weekly challenge has its own ranking', async () => {
    const s = testServer();
    await s.register('ana');
    const daily = await challengeRun(s, 'ana', standStillPolicy, 'daily');
    const weekly = await challengeRun(s, 'ana', standStillPolicy, 'weekly');
    expect(weekly.challengeId).not.toBe(daily.challengeId);
    expect((await board(s, weekly.challengeId)).total).toBe(1);
    expect((await board(s, daily.challengeId)).total).toBe(1);
  }, 60_000);
});
