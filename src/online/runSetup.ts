import {
  type Command,
  createRun,
  type GameConfig,
  hashRun,
  type Run,
  type RunSummary,
  summarizeRun,
  tick,
} from '../domain';
import { startLevelOf } from '../meta';

/**
 * How a verifiable run is created and replayed (sprint 6A, ADR-061 §4). The client plays it with
 * `startVerifiedRun` and the server replays it with `replayRun`, which uses the very same function:
 * there is one way to turn a setup into a run, so the two cannot drift apart.
 */

/** The width of the field of the phone layout B (4G-J); the standard field is the config's (480). */
export const WIDE_ARENA = 576;

/** Everything a verifiable run is created from; the server decides it and the client receives it. */
export interface RunSetup {
  readonly seed: number;
  readonly starter: string;
  /** The starter's permanent level in the collection (1 in a challenge): it sets where it starts. */
  readonly permanentLevel: number;
  /** The wider field of the phone layout B (never in a challenge). */
  readonly wide: boolean;
}

/** The config the run is played with: the shipped one, with the wider field of the layout B. */
export function fieldConfig(base: GameConfig, wide: boolean): GameConfig {
  return wide ? { ...base, arena: { ...base.arena, width: WIDE_ARENA } } : base;
}

/**
 * A new run from its setup: the run, and the config every tick of it uses. The starter's level
 * comes in only through the config the run is created with ("aplicarMejoras", ADR-025).
 */
export function startVerifiedRun(
  base: GameConfig,
  setup: RunSetup,
): { readonly run: Run; readonly config: GameConfig } {
  const config = fieldConfig(base, setup.wide);
  const level = startLevelOf(config, setup.starter, setup.permanentLevel);
  const created = { ...config, team: { ...config.team, starterLevel: level } };
  return { run: createRun(created, setup.seed >>> 0, setup.starter), config };
}

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** A setup read from a request or a response (null if anything is off). */
export function readSetup(raw: unknown, known: (species: string) => boolean): RunSetup | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!isInt(r.seed, 0, 0xffffffff) || !isInt(r.permanentLevel, 1, 100)) return null;
  if (typeof r.starter !== 'string' || !known(r.starter) || typeof r.wide !== 'boolean')
    return null;
  return { seed: r.seed, starter: r.starter, permanentLevel: r.permanentLevel, wide: r.wide };
}

export interface Replay {
  readonly run: Run;
  readonly config: GameConfig;
  readonly summary: RunSummary;
  readonly hash: string;
}

/**
 * Plays a run again from its setup and its commands, one per tick, exactly as the client did. The
 * client stops sending commands when the run ends; any command after that changes nothing (a
 * finished run does not advance).
 */
export function replayRun(base: GameConfig, setup: RunSetup, commands: readonly Command[]): Replay {
  const { run, config } = startVerifiedRun(base, setup);
  for (const cmd of commands) {
    if (run.phase === 'won' || run.phase === 'lost') break;
    tick(run, cmd, config);
  }
  return { run, config, summary: summarizeRun(run, config), hash: hashRun(run) };
}
