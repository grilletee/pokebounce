import { describe, expect, it } from 'vitest';
import { gameConfig } from '../../src/data';
import {
  type Command,
  createRng,
  createRun,
  hashRun,
  nextFloat,
  nextInt,
  type RngState,
  tick,
} from '../../src/domain';
import {
  CodecError,
  decodeCommands,
  decodeRecording,
  encodeCommands,
  encodeRecording,
  fromBase64,
  normalizeCommand,
  toBase64,
} from '../../src/online';
import { activePolicy, commandFor } from '../bench/bots';

/** A command with everything a client could send, decimals and odd values included. */
function randomCommand(rng: RngState): Command {
  const pick = <T>(list: readonly T[]): T => list[nextInt(rng, list.length)] as T;
  const maybe = (p: number): boolean => nextFloat(rng) < p;
  const cmd: { -readonly [K in keyof Command]: Command[K] } = { moveX: pick([-1, 0, 1] as const) };
  if (maybe(0.7)) cmd.aimX = nextFloat(rng) * 700 - 100;
  if (maybe(0.7)) cmd.aimY = nextFloat(rng) * 900 - 100;
  if (maybe(0.1)) cmd.moveTo = nextFloat(rng) * 600;
  if (maybe(0.05)) cmd.autoAim = maybe(0.5);
  if (maybe(0.05)) cmd.aimMode = pick(['manual', 'smart', 'motion', 'sling'] as const);
  if (maybe(0.05)) cmd.lock = nextInt(rng, 5000);
  if (maybe(0.1)) cmd.fire = maybe(0.5);
  if (maybe(0.05)) cmd.cast = nextInt(rng, 6);
  if (maybe(0.05)) {
    cmd.action = pick([
      { type: 'pick', index: nextInt(rng, 4) - 1 },
      { type: 'replace', slot: nextInt(rng, 6) },
      { type: 'release' },
    ] as const);
  }
  if (maybe(0.05)) cmd.throw = maybe(0.5);
  return cmd;
}

describe('the command codec (6A, ADR-061 §4)', () => {
  it('property: decode(encode(c)) is c for normalised commands, with long equal stretches', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = createRng(seed);
      const commands: Command[] = [];
      for (let i = 0; i < 300; i++) {
        const cmd = normalizeCommand(randomCommand(rng));
        const times = nextInt(rng, 4) === 0 ? 1 + nextInt(rng, 50) : 1;
        for (let t = 0; t < times; t++) commands.push(cmd);
      }
      expect(decodeCommands(encodeCommands(commands), 1e6)).toEqual(commands);
      expect(decodeRecording(encodeRecording(commands), 1e6)).toEqual(commands);
    }
  });

  it('normalising is idempotent and keeps only what the domain acts on', () => {
    const rng = createRng(3);
    for (let i = 0; i < 2000; i++) {
      const once = normalizeCommand(randomCommand(rng));
      expect(normalizeCommand(once)).toEqual(once);
      expect(once.fire === undefined || once.fire === true).toBe(true);
      for (const v of [once.aimX, once.aimY, once.moveTo, once.lock, once.cast]) {
        if (v !== undefined) expect(Number.isInteger(v)).toBe(true);
      }
    }
    expect(normalizeCommand({ moveX: 0, aimX: Number.NaN })).toEqual({ moveX: 0 });
  });

  it('ticking the normalised command plays exactly the same run as the raw one', () => {
    for (const [seed, starter] of [
      [11, 'charmander'],
      [12, 'squirtle'],
      [13, 'pikachu'],
    ] as const) {
      const raw = createRun(gameConfig, seed, starter);
      const norm = createRun(gameConfig, seed, starter);
      const jitter = createRng(seed);
      for (let t = 0; t < 6000 && raw.phase !== 'won' && raw.phase !== 'lost'; t++) {
        const base = commandFor(activePolicy, raw, gameConfig);
        // A mouse gives decimals: the same aim with a fraction added.
        const cmd: Command = {
          ...base,
          ...(base.aimX === undefined ? {} : { aimX: base.aimX + nextFloat(jitter) - 0.5 }),
          ...(base.aimY === undefined ? {} : { aimY: base.aimY + nextFloat(jitter) - 0.5 }),
          ...(t % 97 === 0 ? { fire: false } : {}),
        };
        tick(raw, cmd, gameConfig);
        tick(norm, normalizeCommand(cmd), gameConfig);
      }
      expect(hashRun(norm)).toBe(hashRun(raw));
    }
  }, 60_000);

  it('refuses whatever is not a valid recording', () => {
    const good = encodeCommands([
      { moveX: 1, aimX: 3 },
      { moveX: 1, aimX: 3 },
    ]);
    expect(() => decodeCommands(good, 1)).toThrow(CodecError);
    expect(() => decodeCommands(Uint8Array.from([9, 0]), 10)).toThrow(CodecError);
    expect(() => decodeCommands(Uint8Array.from([...good, 0]), 10)).toThrow(CodecError);
    expect(() => decodeCommands(good.slice(0, good.length - 1), 10)).toThrow(CodecError);
    expect(() => decodeCommands(Uint8Array.from([1, 1, 3]), 10)).toThrow(CodecError);
    expect(() => fromBase64('abc')).toThrow(CodecError);
    expect(() => fromBase64('ab$=')).toThrow(CodecError);
    const rng = createRng(5);
    for (let k = 0; k < 3000; k++) {
      const bytes = Uint8Array.from({ length: 1 + nextInt(rng, 40) }, () => nextInt(rng, 256));
      bytes[0] = 1;
      try {
        const out = decodeCommands(bytes, 500);
        expect(out.length).toBeLessThanOrEqual(500);
      } catch (error) {
        expect(error).toBeInstanceOf(CodecError);
      }
    }
  });

  it('base64 round trip of any bytes', () => {
    const rng = createRng(8);
    for (let n = 0; n < 50; n++) {
      const bytes = Uint8Array.from({ length: n }, () => nextInt(rng, 256));
      expect(fromBase64(toBase64(bytes))).toEqual(bytes);
      expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
    }
  });
});
