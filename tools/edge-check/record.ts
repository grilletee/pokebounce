import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gameConfig } from '../../src/data';
import { type Command, hashRun, tick } from '../../src/domain';
import { encodeRecording, normalizeCommand, startVerifiedRun } from '../../src/online';
import { activePolicy, commandFor } from '../../tests/bench/bots';

/**
 * Sprint 6A, block 5 (ADR-061): the first half of the CI's check of the server on Deno. Records a
 * few complete runs of the bot here, on Node, as the game does (normalised commands); `check.deno.ts`
 * replays them with the production bundle on Deno and checks the hashes. Writes only its output
 * file (default `.edge-check/runs.json`, ignored by git).
 */
const out = process.argv[2] ?? '.edge-check/runs.json';
const starters = ['charmander', 'squirtle', 'bulbasaur', 'pikachu'];
const runs = starters.map((starter, i) => {
  const setup = { seed: 900 + i, starter, permanentLevel: 1, wide: i === 3 };
  const { run, config } = startVerifiedRun(gameConfig, setup);
  const commands: Command[] = [];
  while (run.phase !== 'won' && run.phase !== 'lost' && commands.length < 60_000) {
    const cmd = normalizeCommand(commandFor(activePolicy, run, config));
    commands.push(cmd);
    tick(run, cmd, config);
  }
  return { setup, commands: encodeRecording(commands), ticks: commands.length, hash: hashRun(run) };
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(runs));
console.log(
  `recorded ${runs.length} runs (${runs.map((r) => r.ticks).join(', ')} ticks) in ${out}`,
);
