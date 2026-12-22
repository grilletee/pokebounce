import { describe, expect, it } from 'vitest';
import { gameConfig } from '../../src/data';
import { type Command, createRng, hashRun, nextInt, summarizeRun, tick } from '../../src/domain';
import { recordRun } from '../../src/meta';
import {
  configHash,
  decodeRecording,
  encodeRecording,
  normalizeCommand,
  type RunSetup,
  startVerifiedRun,
} from '../../src/online';
import { MIN_REAL_TIME } from '../../src/server/runs';
import { activePolicy, commandFor, type Policy, standStillPolicy } from '../bench/bots';
import { type TestServer, testServer } from './harness';

/**
 * Sprint 6A, block 3 (ADR-061 §4): the server replays every run before paying it. An honest run is
 * verified and paid exactly what `meta` pays; a run with altered commands, an invented result, a
 * fake version, sent twice, too fast or too late is refused and pays nothing.
 */
const HASH = configHash(gameConfig);

/** Plays a run as the client does: every command normalised, recorded, then ticked. */
function play(setup: RunSetup, policy: Policy = standStillPolicy, maxTicks = 40_000) {
  const { run, config } = startVerifiedRun(gameConfig, setup);
  const commands: Command[] = [];
  while (run.phase !== 'won' && run.phase !== 'lost' && commands.length < maxTicks) {
    const cmd = normalizeCommand(commandFor(policy, run, config));
    commands.push(cmd);
    tick(run, cmd, config);
  }
  const summary = summarizeRun(run, config);
  return {
    commands,
    summary,
    claimed: {
      ticks: commands.length,
      hash: hashRun(run),
      score: summary.score,
      result: summary.result,
    },
  };
}

async function started(s: TestServer, user = 'ana', starter = 'charmander') {
  const res = await s.call('POST', '/runs/start', {
    user,
    body: { mode: 'free', starter, layout: null, rulesVersion: 'test', configHash: HASH },
  });
  if (res.status !== 200) throw new Error(JSON.stringify(res.body));
  return res.body as { runId: string; setup: RunSetup };
}

const finish = (s: TestServer, runId: string, commands: string, claimed: unknown, user = 'ana') =>
  s.call('POST', '/runs/finish', { user, body: { runId, commands, claimed, seen: ['rattata'] } });

/** One honest run, shared by the tests (its setup comes from a server with the same seed). */
async function honest() {
  const s = testServer();
  await s.register('ana');
  const ticket = await started(s);
  const played = play(ticket.setup);
  // As long as it takes to play it at 60 Hz.
  s.advance((played.commands.length / 60) * 1000);
  return { s, ticket, played, text: encodeRecording(played.commands) };
}

describe('verified runs (6A, block 3)', () => {
  it('an honest run is replayed, verified and paid exactly what meta pays', async () => {
    const { s, ticket, played, text } = await honest();
    expect(played.summary.result).toBe('lost');
    const before = (await s.store.getProfile('dev-ana'))?.data;
    if (before === undefined) throw new Error('profile');
    const res = await finish(s, ticket.runId, text, played.claimed);
    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual(played.summary);
    const expected = recordRun(
      { ...before, seen: [...new Set([...before.seen, 'rattata'])].sort() },
      played.summary,
      'charmander',
    );
    expect((await s.store.getProfile('dev-ana'))?.data).toEqual(expected);
    expect((await s.store.getRun(ticket.runId))?.status).toBe('verified');
    expect(s.logs.find((l) => l.event === 'replay')?.fields.replayMs).toBeTypeOf('number');
  }, 60_000);

  it('the server chooses the seed: two free runs get different ones', async () => {
    const s = testServer();
    await s.register('ana');
    const a = await started(s);
    const b = await started(s);
    expect(a.setup.seed).not.toBe(b.setup.seed);
    expect(a.setup.permanentLevel).toBe(1);
  });

  it('an invented result is refused and pays nothing', async () => {
    const { s, ticket, played, text } = await honest();
    const coins = (await s.store.getProfile('dev-ana'))?.data.coins;
    for (const lie of [
      { ...played.claimed, score: played.claimed.score + 100_000 },
      { ...played.claimed, result: 'won' },
    ]) {
      const t = await started(s);
      s.advance((played.commands.length / 60) * 1000);
      const res = await finish(s, t.runId, text, lie);
      expect(res.body.error).toBe('mismatch');
    }
    const res = await finish(s, ticket.runId, text, { ...played.claimed, hash: 'deadbeef' });
    expect(res.status).toBe(400);
    expect((await s.store.getRun(ticket.runId))?.status).toBe('rejected');
    expect((await s.store.getProfile('dev-ana'))?.data.coins).toBe(coins);
  }, 60_000);

  it('altered commands do not replay into the claimed run', async () => {
    const { s, ticket, played } = await honest();
    // Moving right on a stretch where the bot stood still changes the run.
    const altered = played.commands.map((cmd, i) =>
      i > 200 && i < 1400 ? { ...cmd, moveX: 1 as const } : cmd,
    );
    const res = await finish(s, ticket.runId, encodeRecording(altered), played.claimed);
    expect(res.body.error).toBe('mismatch');
    expect((await s.store.getProfile('dev-ana'))?.data.stats.runs).toBe(0);
  }, 60_000);

  it('the same ticket is paid once; a ticket of another player is not found', async () => {
    const { s, ticket, played, text } = await honest();
    expect((await finish(s, ticket.runId, text, played.claimed)).status).toBe(200);
    const again = await finish(s, ticket.runId, text, played.claimed);
    expect(again.body.error).toBe('already_finished');
    expect((await s.store.getProfile('dev-ana'))?.data.stats.runs).toBe(1);
    await s.register('bea');
    const t = await started(s);
    expect((await finish(s, t.runId, text, played.claimed, 'bea')).status).toBe(404);
  }, 60_000);

  it('two finishes of one ticket at the same time: only one is replayed and paid', async () => {
    const { s, ticket, played, text } = await honest();
    const both = await Promise.all([
      finish(s, ticket.runId, text, played.claimed),
      finish(s, ticket.runId, text, played.claimed),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await s.store.getProfile('dev-ana'))?.data.stats.runs).toBe(1);
  }, 60_000);

  it('a fake version or a changed config is refused at the start', async () => {
    const s = testServer();
    await s.register('ana');
    const base = { mode: 'free', starter: 'charmander', layout: null };
    const fake = await s.call('POST', '/runs/start', {
      user: 'ana',
      body: { ...base, rulesVersion: 'abc123', configHash: HASH },
    });
    expect(fake.status).toBe(409);
    expect(fake.body.error).toBe('version_mismatch');
    expect(String(fake.body.message)).toContain('recarga la página');
    const tuned = await s.call('POST', '/runs/start', {
      user: 'ana',
      body: { ...base, rulesVersion: 'test', configHash: '0000000000000000' },
    });
    expect(tuned.body.error).toBe('config_mismatch');
  });

  it('a run started before the server was updated is refused with a clear message', async () => {
    const { s, ticket, played, text } = await honest();
    // The same store, a server of another version (a deploy in the middle of the run).
    const updated = testServer({
      deps: { store: s.store, rulesVersion: 'v2', now: () => s.deps.now() },
    });
    const res = await updated.call('POST', '/runs/finish', {
      user: 'ana',
      body: { runId: ticket.runId, commands: text, claimed: played.claimed, seen: [] },
    });
    expect(res.body.error).toBe('version_mismatch');
    expect((await s.store.getRun(ticket.runId))?.status).toBe('rejected');
  }, 60_000);

  it('faster than real time, or more than a day later, is refused', async () => {
    const s = testServer();
    await s.register('ana');
    const fast = await started(s);
    const played = play(fast.setup);
    s.advance(MIN_REAL_TIME(played.commands.length) - 1000);
    const tooFast = await finish(s, fast.runId, encodeRecording(played.commands), played.claimed);
    expect(tooFast.body.error).toBe('too_fast');
    const late = await started(s);
    const lateRun = play(late.setup);
    s.advance(25 * 3_600_000);
    const tooLate = await finish(s, late.runId, encodeRecording(lateRun.commands), lateRun.claimed);
    expect(tooLate.body.error).toBe('expired');
  }, 60_000);

  it('a starter not in the collection cannot start a free run; 30 starts an hour', async () => {
    const s = testServer();
    await s.register('ana');
    const res = await s.call('POST', '/runs/start', {
      user: 'ana',
      body: {
        mode: 'free',
        starter: 'dratini',
        layout: null,
        rulesVersion: 'test',
        configHash: HASH,
      },
    });
    expect(res.body.error).toBe('not_owned');
    for (let i = 1; i < 30; i++) await started(s);
    const more = await s.call('POST', '/runs/start', {
      user: 'ana',
      body: {
        mode: 'free',
        starter: 'charmander',
        layout: null,
        rulesVersion: 'test',
        configHash: HASH,
      },
    });
    expect(more.status).toBe(429);
  });

  it('garbage recordings never break the server: refused, never a 500', async () => {
    const s = testServer();
    await s.register('ana');
    const rng = createRng(99);
    for (let k = 0; k < 40; k++) {
      const t = await started(s);
      s.advance(3_600_000 / 2);
      const bytes = Array.from({ length: 1 + nextInt(rng, 300) }, () => nextInt(rng, 256));
      const text = k % 3 === 0 ? 'not base64!!' : Buffer.from([1, ...bytes]).toString('base64');
      const res = await finish(s, t.runId, text, {
        ticks: 10,
        hash: 'x',
        score: 0,
        result: 'lost',
      });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      s.advance(3_600_000 / 2);
    }
  }, 60_000);

  it('the recording is lossless and small: a full run of the bot that aims every tick', () => {
    const played = play(
      { seed: 905, starter: 'squirtle', permanentLevel: 1, wide: false },
      activePolicy,
      60_000,
    );
    const text = encodeRecording(played.commands);
    expect(decodeRecording(text, 216_000)).toEqual(played.commands);
    const json = JSON.stringify(played.commands).length;
    // Recorded on the 6A: ~12 % of the JSON (the aim changes nearly every tick).
    expect(text.length).toBeLessThan(json / 5);
    console.log(
      `recording: ${played.commands.length} ticks, ${(json / 1024).toFixed(0)} KiB as JSON, ${(text.length / 1024).toFixed(0)} KiB encoded`,
    );
  }, 120_000);
});
