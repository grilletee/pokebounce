import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MIN_ACCOUNT_AGE, TERMS_VERSION } from '../../src/online';

/**
 * Sprint 6A, block 6: the privacy policy and the terms, in Spanish and English. They must exist,
 * link each other and the game, and say what matters: free, a fan game not affiliated, the data kept
 * and how to export and delete it, the minimum age, and the version the game asks to accept.
 */
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const page = (name: string): string => readFileSync(`${ROOT}public/legal/${name}`, 'utf8');
const PAGES = ['privacidad.html', 'terminos.html', 'privacy.html', 'terms.html'];
const [year, month, day] = TERMS_VERSION.split('-').map(Number);

describe('the legal pages (6A, block 6)', () => {
  it('exist, link each other and go back to the game', () => {
    for (const name of PAGES) {
      const html = page(name);
      expect(html, name).toMatch(/<html lang="(es|en)">/);
      expect(html, name).toContain('href="../"');
      expect(html, name).toContain('legal.css');
      for (const href of html.matchAll(/href="\.\/([a-z]+\.html)"/g)) {
        expect(PAGES, `${name} → ${href[1]}`).toContain(href[1]);
      }
    }
  });

  it('carry the version the game asks to accept', () => {
    for (const name of PAGES) expect(page(name), name).toContain(String(year));
    expect(page('privacidad.html')).toContain(`${day} de diciembre de ${year}`);
    expect(month).toBe(12);
  });

  it('say what matters: free, not affiliated, the data, export, delete, the minimum age', () => {
    const es = page('privacidad.html') + page('terminos.html');
    const en = page('privacy.html') + page('terms.html');
    for (const text of [
      'gratuito',
      'No está afiliado',
      'Exportar mis datos',
      'Borrar mi cuenta',
      `${MIN_ACCOUNT_AGE} años`,
      'sin cookies',
      'Supabase',
    ]) {
      expect(es.toLowerCase(), text).toContain(text.toLowerCase());
    }
    for (const text of [
      'free',
      'not affiliated',
      'export',
      'delete',
      `${MIN_ACCOUNT_AGE} or older`,
      'no tracking cookies',
      'Supabase',
    ]) {
      expect(en.toLowerCase(), text).toContain(text.toLowerCase());
    }
  });

  it('the menu and the login link them', () => {
    const game = readFileSync(`${ROOT}src/app/game.ts`, 'utf8');
    expect(game).toContain("privacyUrl: './legal/privacidad.html'");
    expect(game).toContain("termsUrl: './legal/terminos.html'");
    expect(game).toContain('legal: LEGAL');
    expect(readFileSync(`${ROOT}src/ui/accountScreen.ts`, 'utf8')).toContain('legalLine(actions)');
  });
});
