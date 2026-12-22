import { describe, expect, it } from 'vitest';
import { checkNickname, defaultNickname, HIDDEN_NICKNAME } from '../../src/online';

const ok = (text: string): boolean => checkNickname(text).ok;

describe('nicknames (6A, decision 4)', () => {
  it('accepts names in any alphabet, with accents, ñ, digits, spaces, _ and -', () => {
    for (const name of [
      'Ash',
      'Íñigo',
      'Pola',
      'Mew_2',
      'Red-Blue',
      'Zoë 99',
      'サトシ',
      'computadora',
      'Disputa',
    ]) {
      expect(ok(name), name).toBe(true);
    }
  });

  it('normalises: trims, one space, look-alike letters become plain ones', () => {
    expect(checkNickname('  Ash   Ketchum ')).toEqual({ ok: true, nickname: 'Ash Ketchum' });
    // Mathematical bold letters (U+1D400…) are letters for a regexp but become "Ash" with NFKC.
    expect(checkNickname('\u{1D400}\u{1D42C}\u{1D421}')).toEqual({ ok: true, nickname: 'Ash' });
  });

  it('length and characters', () => {
    expect(ok('ab')).toBe(false);
    expect(ok('a'.repeat(17))).toBe(false);
    expect(ok('a'.repeat(16))).toBe(true);
    for (const name of ['<b>hi</b>', 'a.b.c', '_start', 'zero​width', 'emoji😀x'])
      expect(ok(name), name).toBe(false);
  });

  it('blocks insults however they are written, short words only as whole words', () => {
    const blocked = [
      'puta',
      'PUTA',
      'Puuuta',
      'mierda',
      'M1erda',
      'gilipollas',
      'hijo de puta',
      'Fuck',
      'f u c k',
      'h1tler',
      'Admin',
      'Moderador X',
      'nazi x',
    ];
    for (const name of blocked) expect(ok(name), name).toBe(false);
    // A short word inside another one passes on purpose (Scunthorpe): reports catch the rest.
    for (const name of ['xNazi', 'computadora', 'Pola']) expect(ok(name), name).toBe(true);
  });

  it('the hidden name and the default ones', () => {
    expect(ok(HIDDEN_NICKNAME)).toBe(false);
    expect(defaultNickname('abcdefghij')).toMatch(/^Entrenador \d{4}$/);
    expect(ok(defaultNickname('abcdefghij'))).toBe(true);
    expect(defaultNickname('abcdefghij')).toBe(defaultNickname('abcdefghij'));
  });
});
