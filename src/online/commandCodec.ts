import type { AimMode, Command } from '../domain';

/**
 * The commands of a run, one per tick, as compact bytes (sprint 6A, ADR-061 §4). A complete run is
 * 10-40 thousand commands and the aim changes on most ticks: as JSON that was up to 2.4 MB. Here a
 * tick is a byte of flags plus the CHANGES of the aim as small zigzag varints, and a stretch of equal
 * ticks is one record with a count.
 *
 * Lossless on normalised commands: `decodeCommands(encodeCommands(c))` gives `c` back field by field.
 * The live game normalises every command before it ticks (`normalizeCommand`), so the run that was
 * played and the run the server replays receive exactly the same commands. The decoder trusts
 * nothing: any malformed byte, an unknown flag or more commands than allowed is an error.
 */

/** Same rounding as the domain (`Math.floor(x + 0.5)`): on a whole number it changes nothing. */
const whole = (v: number): number => Math.floor(v + 0.5);

const AIM_MODES: readonly AimMode[] = ['manual', 'smart', 'motion', 'sling'];

/**
 * The command the domain would act on, written plainly: coordinates and ids as whole numbers (the
 * domain rounds them the same way), `fire` and `throw` only when true (the domain only looks at
 * `=== true`), and nothing that is not a finite number. Ticking the normalised command does exactly
 * what ticking the original does.
 */
export function normalizeCommand(cmd: Command): Command {
  const out: {
    -readonly [K in keyof Command]: Command[K];
  } = { moveX: cmd.moveX === 1 || cmd.moveX === -1 ? cmd.moveX : 0 };
  if (cmd.moveTo !== undefined && Number.isFinite(cmd.moveTo)) out.moveTo = whole(cmd.moveTo);
  if (cmd.aimX !== undefined && Number.isFinite(cmd.aimX)) out.aimX = whole(cmd.aimX);
  if (cmd.aimY !== undefined && Number.isFinite(cmd.aimY)) out.aimY = whole(cmd.aimY);
  if (cmd.autoAim !== undefined) out.autoAim = cmd.autoAim === true;
  if (cmd.aimMode !== undefined && AIM_MODES.includes(cmd.aimMode)) out.aimMode = cmd.aimMode;
  if (cmd.lock !== undefined && Number.isFinite(cmd.lock)) out.lock = whole(cmd.lock);
  if (cmd.fire === true) out.fire = true;
  if (cmd.cast !== undefined && Number.isFinite(cmd.cast)) out.cast = whole(cmd.cast);
  const action = cmd.action;
  if (action !== undefined) {
    if (action.type === 'pick' && Number.isFinite(action.index)) {
      out.action = { type: 'pick', index: whole(action.index) };
    } else if (action.type === 'replace' && Number.isFinite(action.slot)) {
      out.action = { type: 'replace', slot: whole(action.slot) };
    } else if (action.type === 'release') {
      out.action = { type: 'release' };
    }
  }
  if (cmd.throw === true) out.throw = true;
  return out;
}

/** Thrown by `decodeCommands` on anything that is not a valid recording. */
export class CodecError extends Error {
  override readonly name = 'CodecError';
}

const FORMAT = 1;
/** Values are kept within ±2^30, so the zigzag of every one fits in 31 bits. */
const LIMIT = 1_073_741_824;

// Flag bits, the common ones first so that a usual tick fits in one byte.
const MOVE_RIGHT = 1;
const MOVE_LEFT = 2;
const AIM_X = 4;
const AIM_Y = 8;
const REPEAT = 16;
const MOVE_TO = 32;
const FIRE = 64;
const THROW = 128;
const AUTO_AIM = 256;
const AUTO_AIM_ON = 512;
const AIM_MODE = 1024;
const LOCK = 2048;
const CAST = 4096;
const ACTION = 8192;
const ALL_FLAGS = 16383;

const zigzag = (v: number): number => (v >= 0 ? v * 2 : -v * 2 - 1);
const unzigzag = (z: number): number => (z % 2 === 0 ? z / 2 : -(z + 1) / 2);

function sameCommand(a: Command, b: Command): boolean {
  return (
    a.moveX === b.moveX &&
    a.moveTo === b.moveTo &&
    a.aimX === b.aimX &&
    a.aimY === b.aimY &&
    a.autoAim === b.autoAim &&
    a.aimMode === b.aimMode &&
    a.lock === b.lock &&
    a.fire === b.fire &&
    a.cast === b.cast &&
    a.throw === b.throw &&
    a.action?.type === b.action?.type &&
    (a.action?.type !== 'pick' || b.action?.type !== 'pick' || a.action.index === b.action.index) &&
    (a.action?.type !== 'replace' ||
      b.action?.type !== 'replace' ||
      a.action.slot === b.action.slot)
  );
}

function checkValue(v: number): number {
  if (!Number.isInteger(v) || v <= -LIMIT || v >= LIMIT) {
    throw new CodecError(`value out of range: ${v}`);
  }
  return v;
}

/** The bytes of a list of normalised commands (normalise them first: other values throw). */
export function encodeCommands(commands: readonly Command[]): Uint8Array {
  const out: number[] = [FORMAT];
  const varint = (value: number): void => {
    let v = value;
    while (v >= 128) {
      out.push((v % 128) + 128);
      v = Math.floor(v / 128);
    }
    out.push(v);
  };
  const signed = (v: number): void => varint(zigzag(checkValue(v)));
  varint(commands.length);
  let lastMoveTo = 0;
  let lastAimX = 0;
  let lastAimY = 0;
  let i = 0;
  while (i < commands.length) {
    const cmd = commands[i] as Command;
    let repeat = 0;
    while (
      i + repeat + 1 < commands.length &&
      sameCommand(commands[i + repeat + 1] as Command, cmd)
    ) {
      repeat += 1;
    }
    let flags = cmd.moveX === 1 ? MOVE_RIGHT : cmd.moveX === -1 ? MOVE_LEFT : 0;
    if (cmd.aimX !== undefined) flags |= AIM_X;
    if (cmd.aimY !== undefined) flags |= AIM_Y;
    if (repeat > 0) flags |= REPEAT;
    if (cmd.moveTo !== undefined) flags |= MOVE_TO;
    if (cmd.fire === true) flags |= FIRE;
    if (cmd.throw === true) flags |= THROW;
    if (cmd.autoAim !== undefined) flags |= AUTO_AIM | (cmd.autoAim ? AUTO_AIM_ON : 0);
    if (cmd.aimMode !== undefined) flags |= AIM_MODE;
    if (cmd.lock !== undefined) flags |= LOCK;
    if (cmd.cast !== undefined) flags |= CAST;
    if (cmd.action !== undefined) flags |= ACTION;
    varint(flags);
    if (cmd.moveTo !== undefined) {
      signed(cmd.moveTo - lastMoveTo);
      lastMoveTo = cmd.moveTo;
    }
    if (cmd.aimX !== undefined) {
      signed(cmd.aimX - lastAimX);
      lastAimX = cmd.aimX;
    }
    if (cmd.aimY !== undefined) {
      signed(cmd.aimY - lastAimY);
      lastAimY = cmd.aimY;
    }
    if (cmd.aimMode !== undefined) {
      const index = AIM_MODES.indexOf(cmd.aimMode);
      if (index < 0) throw new CodecError(`unknown aim mode: ${cmd.aimMode}`);
      varint(index);
    }
    if (cmd.lock !== undefined) signed(cmd.lock);
    if (cmd.cast !== undefined) signed(cmd.cast);
    if (cmd.action !== undefined) {
      const action = cmd.action;
      if (action.type === 'pick') {
        varint(0);
        signed(action.index);
      } else if (action.type === 'replace') {
        varint(1);
        signed(action.slot);
      } else {
        varint(2);
      }
    }
    if (repeat > 0) varint(repeat);
    i += repeat + 1;
  }
  return Uint8Array.from(out);
}

/** The commands of a recording; at most `maxCommands` (more is an error, not a cut). */
export function decodeCommands(bytes: Uint8Array, maxCommands: number): Command[] {
  let pos = 0;
  const varint = (): number => {
    let value = 0;
    let scale = 1;
    for (let n = 0; n < 5; n++) {
      if (pos >= bytes.length) throw new CodecError('unexpected end');
      const byte = bytes[pos++] as number;
      value += (byte % 128) * scale;
      if (byte < 128) {
        if (value >= LIMIT * 2) throw new CodecError('varint too big');
        return value;
      }
      scale *= 128;
    }
    throw new CodecError('varint too long');
  };
  const signed = (): number => unzigzag(varint());
  if (bytes.length === 0 || bytes[pos++] !== FORMAT) throw new CodecError('unknown format');
  const total = varint();
  if (total > maxCommands) throw new CodecError(`too many commands: ${total}`);
  const commands: Command[] = [];
  let lastMoveTo = 0;
  let lastAimX = 0;
  let lastAimY = 0;
  while (commands.length < total) {
    const flags = varint();
    if (flags > ALL_FLAGS || (flags & (MOVE_LEFT | MOVE_RIGHT)) === (MOVE_LEFT | MOVE_RIGHT)) {
      throw new CodecError(`bad flags: ${flags}`);
    }
    if ((flags & AUTO_AIM_ON) !== 0 && (flags & AUTO_AIM) === 0) throw new CodecError('bad flags');
    const cmd: { -readonly [K in keyof Command]: Command[K] } = {
      moveX: (flags & MOVE_RIGHT) !== 0 ? 1 : (flags & MOVE_LEFT) !== 0 ? -1 : 0,
    };
    if ((flags & MOVE_TO) !== 0) {
      lastMoveTo = checkValue(lastMoveTo + signed());
      cmd.moveTo = lastMoveTo;
    }
    if ((flags & AIM_X) !== 0) {
      lastAimX = checkValue(lastAimX + signed());
      cmd.aimX = lastAimX;
    }
    if ((flags & AIM_Y) !== 0) {
      lastAimY = checkValue(lastAimY + signed());
      cmd.aimY = lastAimY;
    }
    if ((flags & AUTO_AIM) !== 0) cmd.autoAim = (flags & AUTO_AIM_ON) !== 0;
    if ((flags & AIM_MODE) !== 0) {
      const mode = AIM_MODES[varint()];
      if (mode === undefined) throw new CodecError('unknown aim mode');
      cmd.aimMode = mode;
    }
    if ((flags & LOCK) !== 0) cmd.lock = signed();
    if ((flags & FIRE) !== 0) cmd.fire = true;
    if ((flags & CAST) !== 0) cmd.cast = signed();
    if ((flags & ACTION) !== 0) {
      const kind = varint();
      if (kind === 0) cmd.action = { type: 'pick', index: signed() };
      else if (kind === 1) cmd.action = { type: 'replace', slot: signed() };
      else if (kind === 2) cmd.action = { type: 'release' };
      else throw new CodecError(`unknown action: ${kind}`);
    }
    if ((flags & THROW) !== 0) cmd.throw = true;
    const repeat = (flags & REPEAT) !== 0 ? varint() : 0;
    if ((flags & REPEAT) !== 0 && repeat === 0) throw new CodecError('empty repeat');
    if (commands.length + 1 + repeat > total) throw new CodecError('more commands than declared');
    for (let r = 0; r <= repeat; r++) commands.push(r === 0 ? cmd : { ...cmd });
  }
  if (pos !== bytes.length) throw new CodecError('trailing bytes');
  return commands;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 (with padding), written here so the layer needs no global of the platform. */
export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += ALPHABET[a >> 2];
    out += ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? '=' : ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? '=' : ALPHABET[c & 63];
  }
  return out;
}

export function fromBase64(text: string): Uint8Array {
  if (text.length % 4 !== 0) throw new CodecError('bad base64 length');
  const pad = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    const v: number[] = [];
    for (let j = 0; j < 4; j++) {
      const ch = text[i + j] as string;
      if (ch === '=' && i + 4 === text.length && j >= 4 - pad) {
        v.push(0);
        continue;
      }
      const n = ALPHABET.indexOf(ch);
      if (n < 0) throw new CodecError('bad base64 character');
      v.push(n);
    }
    const [a, b, c, d] = v as [number, number, number, number];
    const triple = a * 262_144 + b * 4096 + c * 64 + d;
    if (o < out.length) out[o++] = Math.floor(triple / 65_536);
    if (o < out.length) out[o++] = Math.floor(triple / 256) % 256;
    if (o < out.length) out[o++] = triple % 256;
  }
  return out;
}

/** A recording as text for a request body. */
export function encodeRecording(commands: readonly Command[]): string {
  return toBase64(encodeCommands(commands));
}

export function decodeRecording(text: string, maxCommands: number): Command[] {
  return decodeCommands(fromBase64(text), maxCommands);
}
