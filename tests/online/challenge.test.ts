import { describe, expect, it } from 'vitest';
import {
  challengeFor,
  dayOf,
  dayOfIso,
  fnv1a32,
  isoDate,
  parseChallengeId,
  weekStart,
} from '../../src/online';

const classics = ['bulbasaur', 'charmander', 'squirtle', 'pikachu'];

describe('the challenges (6A, block 4): pure, the same for everyone', () => {
  it('dates without a clock: the same as Date, both ways, for decades', () => {
    for (let day = -800; day < 40_000; day += 37) {
      const iso = new Date(day * 86_400_000).toISOString().slice(0, 10);
      expect(isoDate(day)).toBe(iso);
      expect(dayOfIso(iso)).toBe(day);
    }
    expect(dayOfIso('2026-02-31')).toBeNull();
    expect(dayOfIso('2026-13-01')).toBeNull();
    expect(dayOfIso('hoy')).toBeNull();
  });

  it('a week starts on Monday', () => {
    const monday = dayOfIso('2026-12-21') ?? 0;
    expect(new Date(monday * 86_400_000).getUTCDay()).toBe(1);
    for (let d = monday; d < monday + 7; d++) expect(weekStart(d)).toBe(monday);
    expect(weekStart(monday + 7)).toBe(monday + 7);
    expect(weekStart(monday - 1)).toBe(monday - 7);
  });

  it('ids, seeds and starters: fixed by the day, readable back', () => {
    const day = dayOf(Date.UTC(2026, 11, 23, 22, 0));
    const daily = challengeFor('daily', day, classics);
    const weekly = challengeFor('weekly', day, classics);
    expect(daily.id).toBe('d-2026-12-23');
    expect(weekly.id).toBe('w-2026-12-21');
    expect(daily.toDay - daily.fromDay).toBe(1);
    expect(weekly.toDay - weekly.fromDay).toBe(7);
    expect(challengeFor('daily', day, classics)).toEqual(daily);
    expect(parseChallengeId(daily.id)).toEqual({ mode: 'daily', day });
    expect(parseChallengeId(weekly.id)).toEqual({ mode: 'weekly', day: weekly.fromDay });
    // A weekly id must be a Monday.
    expect(parseChallengeId('w-2026-12-23')).toBeNull();
    expect(parseChallengeId('x-2026-12-23')).toBeNull();
    // Every day another seed; the starters take turns through the four classics.
    const days = Array.from({ length: 28 }, (_, i) => challengeFor('daily', day + i, classics));
    expect(new Set(days.map((c) => c.seed)).size).toBe(28);
    expect(new Set(days.map((c) => c.starter))).toEqual(new Set(classics));
    for (const c of days) expect(classics).toContain(c.starter);
  });

  it('FNV-1a matches its reference values', () => {
    expect(fnv1a32('')).toBe(0x811c9dc5);
    expect(fnv1a32('a')).toBe(0xe40c292c);
    expect(fnv1a32('foobar')).toBe(0xbf9cf968);
  });
});
