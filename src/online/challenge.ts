import { imul32 } from '../domain';

/**
 * The daily and weekly challenges (sprint 6A, block 4; ADR-061 §5): one seed for everyone, a fixed
 * starter at level 1 (the collection gives no edge) and the standard field. Pure: the day is given
 * (days since 1970-01-01, UTC), never read from a clock, so the client and the server agree.
 */
export type ChallengeMode = 'free' | 'daily' | 'weekly';

export const DAY_MS = 86_400_000;

export interface Challenge {
  /** `d-2026-12-21` (that day) or `w-2026-12-21` (the week that starts that Monday). */
  readonly id: string;
  readonly mode: Exclude<ChallengeMode, 'free'>;
  readonly seed: number;
  readonly starter: string;
  /** The first day it is open and the first day it is not (days since 1970-01-01). */
  readonly fromDay: number;
  readonly toDay: number;
}

/** The day (since 1970-01-01, UTC) a moment in milliseconds falls on. */
export function dayOf(ms: number): number {
  return Math.floor(ms / DAY_MS);
}

/** The Monday of the week of `day` (1970-01-01 was a Thursday). */
export function weekStart(day: number): number {
  return day - ((((day + 3) % 7) + 7) % 7);
}

/** `YYYY-MM-DD` of a day number, without a clock (H. Hinnant's civil-from-days). */
export function isoDate(day: number): string {
  const z = day + 719_468;
  const era = Math.floor(z / 146_097);
  const doe = z - era * 146_097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  const pad = (n: number, w: number): string => String(n).padStart(w, '0');
  return `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
}

/** The day number of a `YYYY-MM-DD`, or null if it is not a real date. */
export function dayOfIso(text: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match === null) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  const day = era * 146_097 + doe - 719_468;
  // 2026-02-31 would land on March: only a date that reads back the same is real.
  return isoDate(day) === text ? day : null;
}

/** FNV-1a (32 bits) of a text, over its UTF-16 units: the same number in every engine. */
export function fnv1a32(text: string, basis = 0x811c9dc5): number {
  let h = basis | 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = imul32(h, 0x01000193);
  }
  return h >>> 0;
}

/** Salt of the challenge seeds (not the title of the game, which lives in one constant only). */
const SEED_SALT = 'bounce-challenge:';

/**
 * The challenge of a mode on a day. `classics` are the four starters everyone owns, in their order:
 * the daily one takes turns through them by day, the weekly one by week (two places apart, so the
 * daily and the weekly of the same day are not the same Pokémon).
 */
export function challengeFor(
  mode: Exclude<ChallengeMode, 'free'>,
  day: number,
  classics: readonly string[],
): Challenge {
  const fromDay = mode === 'daily' ? day : weekStart(day);
  const toDay = fromDay + (mode === 'daily' ? 1 : 7);
  const id = `${mode === 'daily' ? 'd' : 'w'}-${isoDate(fromDay)}`;
  const turn = mode === 'daily' ? fromDay : Math.floor(fromDay / 7) + 2;
  const n = Math.max(1, classics.length);
  return {
    id,
    mode,
    seed: fnv1a32(SEED_SALT + id) || 1,
    starter: classics[((turn % n) + n) % n] ?? '',
    fromDay,
    toDay,
  };
}

/** Reads a challenge id back (null if it is not one): its mode and its first day. */
export function parseChallengeId(
  id: string,
): { readonly mode: Exclude<ChallengeMode, 'free'>; readonly day: number } | null {
  const match = /^([dw])-(\d{4}-\d{2}-\d{2})$/.exec(id);
  if (match === null) return null;
  const day = dayOfIso(match[2] ?? '');
  if (day === null) return null;
  const mode = match[1] === 'd' ? 'daily' : 'weekly';
  if (mode === 'weekly' && weekStart(day) !== day) return null;
  return { mode, day };
}
