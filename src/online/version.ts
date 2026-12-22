import type { GameConfig } from '../domain';
import { fnv1a32 } from './challenge';

/**
 * Which rules a run was played with (sprint 6A, ADR-061 §4).
 *
 * `RULES_VERSION` is a hash of the code and data that decide a run (`src/domain`, `src/data`,
 * `src/meta`, `src/online`), worked out when the game is built (`vite.config.ts` writes it into
 * `__RULES_VERSION__`) and the same in the client and in the server built from the same sources. A
 * change to the interface only does not change it, so it never voids the runs being played.
 *
 * `configHash` is a hash of the config itself, which tells a run of a changed config (`?tune`) from
 * a run of the shipped one before replaying anything.
 */
declare const __RULES_VERSION__: string | undefined;

export const RULES_VERSION: string =
  typeof __RULES_VERSION__ === 'string' && __RULES_VERSION__ !== '' ? __RULES_VERSION__ : 'dev';

/** The value as JSON with its keys in order (so the hash does not depend on how it was built). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    const text = JSON.stringify(value);
    return text === undefined ? 'null' : text;
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined && typeof record[k] !== 'function')
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(',')}}`;
}

const hashes = new WeakMap<object, string>();

/** 64 bits (two FNV-1a of different bases) of the canonical config, as 16 hex digits; cached. */
export function configHash(config: GameConfig): string {
  const cached = hashes.get(config);
  if (cached !== undefined) return cached;
  const text = canonicalJson(config);
  const hex = (n: number): string => n.toString(16).padStart(8, '0');
  const hash = hex(fnv1a32(text)) + hex(fnv1a32(text, 0x01234567));
  hashes.set(config, hash);
  return hash;
}
