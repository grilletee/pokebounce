import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { gameConfig } from '../../src/data';
import { type Command, createRun, hashRun, tick } from '../../src/domain';
import { activePolicy, commandFor } from './bots';

/**
 * Sprint 6A, block 0 (ADR-061): how long the SERVER takes to replay a complete run from its seed and
 * its commands, with no bot deciding anything (the bot only records the commands first). This is the
 * number that decides where the verification can run: a function with a CPU limit per request, or a
 * process of our own. It also measures how big the recorded commands are, raw and run-length encoded.
 * Run: pnpm bench:replay
 */
const SEEDS = 8;
const STARTERS = ['charmander', 'squirtle', 'bulbasaur', 'pikachu'];
const MAX_TICKS = 60_000;

const same = (a: Command, b: Command): boolean => JSON.stringify(a) === JSON.stringify(b);

describe('replaying complete runs', () => {
  it('measures the cost of a replay', () => {
    const lines: string[] = [];
    let worst = 0;
    for (let i = 0; i < SEEDS; i++) {
      const starter = STARTERS[i % STARTERS.length] ?? 'charmander';
      const seed = 900 + i;
      const live = createRun(gameConfig, seed, starter);
      const commands: Command[] = [];
      while (live.phase !== 'lost' && live.phase !== 'won' && live.tickCount < MAX_TICKS) {
        const cmd = commandFor(activePolicy, live, gameConfig);
        commands.push(cmd);
        tick(live, cmd, gameConfig);
      }
      // Run-length: consecutive equal commands become one entry with a count.
      let runs = 0;
      for (let t = 0; t < commands.length; t++) {
        const prev = commands[t - 1];
        const cmd = commands[t];
        if (t === 0 || prev === undefined || cmd === undefined || !same(prev, cmd)) runs += 1;
      }
      const rawBytes = JSON.stringify(commands).length;

      const t0 = performance.now();
      const replay = createRun(gameConfig, seed, starter);
      for (const cmd of commands) tick(replay, cmd, gameConfig);
      const ms = performance.now() - t0;
      worst = Math.max(worst, ms);
      expect(hashRun(replay)).toBe(hashRun(live));
      lines.push(
        `${starter.padEnd(10)} seed ${seed}  ${live.phase.padEnd(4)}  ${String(commands.length).padStart(6)} ticks ` +
          `(${(commands.length / 3600).toFixed(1)} min)  replay ${ms.toFixed(0).padStart(5)} ms ` +
          `(${((ms / commands.length) * 1000).toFixed(1)} µs/tick)  commands ${(rawBytes / 1024).toFixed(0)} KiB raw, ` +
          `${runs} runs of equal commands`,
      );
    }
    console.log(
      [
        '',
        `REPLAY  ${SEEDS} complete runs with the active bot, replayed without it`,
        `node ${process.version}, ${process.platform}/${process.arch}`,
        ...lines,
        `worst replay ${worst.toFixed(0)} ms`,
        '',
      ].join('\n'),
    );
  }, 600_000);
});
