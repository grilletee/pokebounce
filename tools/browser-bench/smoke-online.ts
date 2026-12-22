// Sprint 6A: the smoke test of the online game in a real browser (Edge), with the real server in
// memory (simulated logins), checking the screen AND the server's state after every step:
//   guest → simulated login → registration (16+) → upload of the guest save → a verified run →
//   a draw of the gacha on the server → a daily challenge and its ranking.
// Two complete runs are played (standing still and picking the first card: ~45 s each).
//
//   corepack pnpm smoke:online [-- --headed]

import { randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { chromium, type Page } from 'playwright-core';
import { build, preview } from 'vite';
import { gameConfig } from '../../src/data';
import { createServer, devVerifier, MemoryStore, NO_IDENTITY } from '../../src/server';
import { rulesVersion } from '../rules-version';

const headed = process.argv.includes('--headed');
const API_PORT = 8787; // the one in .env.online-dev
const WEB_PORT = 4175;
const executablePath = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
]
  .filter((p): p is string => typeof p === 'string')
  .find((p) => existsSync(p));
if (executablePath === undefined) throw new Error('Edge not found. Set BROWSER_PATH.');

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = ''): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
  if (!ok) failures.push(name);
};

// The real server, in this process: its store is here to check.
const store = new MemoryStore();
const handle = createServer({
  store,
  verifier: devVerifier(),
  identity: NO_IDENTITY,
  now: () => Date.now(),
  random: () => randomInt(0, 2 ** 32 - 1),
  allowedOrigins: '*',
  config: gameConfig,
  rulesVersion: rulesVersion(),
  log: (event, fields) => {
    if (event === 'replay' || event === 'run_rejected' || event === 'error') {
      console.log(`      server ${event} ${JSON.stringify(fields)}`);
    }
  },
});
const api = createHttpServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const init: RequestInit = { method: req.method ?? 'GET', headers };
  if (chunks.length > 0) init.body = Buffer.concat(chunks).toString('utf8');
  const out = await handle(new Request(`http://localhost:${API_PORT}${req.url ?? '/'}`, init));
  res.writeHead(out.status, Object.fromEntries(out.headers.entries()));
  res.end(Buffer.from(await out.arrayBuffer()));
});
await new Promise<void>((done) => api.listen(API_PORT, done));

await build({ mode: 'online-dev', logLevel: 'warn', build: { outDir: 'dist-online' } });
const web = await preview({
  build: { outDir: 'dist-online' },
  preview: { port: WEB_PORT, strictPort: true, host: '127.0.0.1' },
});
const browser = await chromium.launch({ executablePath, headless: !headed });

/** A guest save of someone who played three runs before logging in (as stored by the game). */
const guestSave = {
  version: 3,
  coins: 500,
  candies: { dratini: 4 },
  owned: {
    bulbasaur: { level: 1 },
    charmander: { level: 1 },
    squirtle: { level: 1 },
    pikachu: { level: 1 },
    dratini: { level: 2 },
  },
  seen: ['dratini'],
  firstStarterChosen: true,
  caught: {},
  legend: { fragments: 0, draws: 0, pity: 0 },
  gacha: { seed: 77, draws: 0, pity5: 0, pity4: 0, banners: {}, history: [] },
  stats: { runs: 3, wins: 0, bossesDefeated: 1 },
};

/** Plays the run on screen until the results: standing still, taking the first card offered. */
/** The text of the first element that matches (its DOM text, not its rendered one). */
async function text(page: Page, selector: string): Promise<string> {
  return (await page.locator(selector).first().textContent()) ?? '';
}

async function playToTheEnd(page: Page, label: string): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 240_000) {
    if (await page.locator('[data-verify]').isVisible()) break;
    await page.keyboard.press('Digit1');
    await page.waitForTimeout(400);
  }
  check(
    `${label}: the run ended on the results screen`,
    await page.locator('[data-verify]').isVisible(),
    `${Math.round((Date.now() - started) / 1000)} s`,
  );
}

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript((save) => {
    if (localStorage.getItem('profile.v1') === null) localStorage.setItem('profile.v1', save);
  }, JSON.stringify(guestSave));
  await page.goto(`http://127.0.0.1:${WEB_PORT}/`);

  // 1. Guest.
  await page.locator('[data-screen="start"] [data-action="account"]').waitFor();
  check(
    'guest: the menu offers Cuenta and Retos',
    (await page.locator('[data-screen="start"] [data-action="challenges"]').count()) === 1,
  );
  check(
    'guest: the guest save is on the trainer card',
    (await text(page, '[data-trainer-card]')).includes('500'),
  );
  check(
    'guest: the menu links the privacy and the terms',
    (await page.locator('[data-screen="start"] [data-legal] a').count()) === 2,
  );
  check('server: nobody is registered yet', store.playerCount === 0);

  // 2. Simulated login and registration (16+, terms).
  await page.locator('[data-screen="start"] [data-action="account"]').click();
  await page.locator('[data-dev-name]').fill('smoke');
  await page.locator('[data-action="sign-in-dev"]').click();
  await page.locator('[data-check="age"]').waitFor();
  check(
    'login: the account asks for 16+ and the terms first',
    (await page.locator('[data-action="register"]').isDisabled()) === true,
  );
  await page.locator('[data-check="age"]').check();
  await page.locator('[data-check="terms"]').check();
  await page.locator('[data-action="register"]').click();
  await page.locator('[data-guest-offer]').waitFor();
  check('server: the player is registered', (await store.getPlayer('dev-smoke')) !== null);
  await page.screenshot({ path: 'smoke-online-account.png' });

  // 3. Upload of the guest save, once, with a preview.
  const offer = await text(page, '[data-guest-offer]');
  check(
    'migration: the offer says what comes up',
    offer.includes('1 Pokémon') && offer.includes('500 monedas'),
    offer.slice(0, 120),
  );
  await page.locator('[data-action="migrate"]').click();
  await page.locator('[data-action="migrate-confirm"]').click();
  await page.locator('[data-info]').waitFor();
  const cloud = (await store.getProfile('dev-smoke'))?.data;
  check(
    'server: the guest save came up, marked and capped',
    cloud?.owned.dratini?.origin === 'guest' && cloud?.coins === 500,
    `coins ${cloud?.coins}`,
  );
  check(
    'migration: the offer is gone (only once)',
    (await page.locator('[data-guest-offer]').count()) === 0,
  );

  // 4. A verified free run.
  await page.locator('[data-screen="account"] [data-action="back"]').click();
  await page.locator('[data-screen="start"] [data-action="play"]').click();
  await page.locator('[data-starter="charmander"]').click();
  await page.locator('[data-action="choose"]').click();
  // The pick is taken on the next frame: no key before the starter screen is gone (a "1" pressed
  // within those 16 ms would pick the first starter instead, which no hand can do).
  await page.locator('[data-screen="starters"]').waitFor({ state: 'hidden' });
  await playToTheEnd(page, 'free run');
  const freeRun = (await store.exportUser('dev-smoke')).runs[0];
  check(
    'free run: the starter chosen is the one played',
    freeRun?.setup.starter === 'charmander',
    freeRun?.setup.starter ?? '',
  );
  await page
    .locator('[data-verify="verified"], [data-verify="rejected"]')
    .waitFor({ timeout: 30_000 });
  const verdict = await text(page, '[data-verify]');
  check(
    'free run: the server verified it',
    (await page.locator('[data-verify="verified"]').count()) === 1,
    verdict,
  );
  const afterRun = (await store.getProfile('dev-smoke'))?.data;
  check(
    'server: the run paid coins and counted',
    (afterRun?.coins ?? 0) > 500 && afterRun?.stats.runs === 4,
    `coins ${afterRun?.coins}, runs ${afterRun?.stats.runs}`,
  );
  await page.screenshot({ path: 'smoke-online-verified.png' });

  // 5. A draw of the gacha, on the server.
  const coinsBefore = afterRun?.coins ?? 0;
  await page.locator('[data-action="menu"]').click();
  await page.locator('[data-screen="start"] [data-action="gacha"]').click();
  await page.locator('[data-draw="1"]').first().click();
  await page.locator('[data-gacha-reveal]').waitFor({ state: 'visible' });
  await page.waitForTimeout(1500);
  const afterDraw = (await store.getProfile('dev-smoke'))?.data;
  check(
    "server: the draw was the server's (coins, its stream)",
    afterDraw?.gacha.draws === 1 && afterDraw.coins === coinsBefore - 100,
    `draws ${afterDraw?.gacha.draws}, coins ${coinsBefore} → ${afterDraw?.coins}`,
  );
  await page.screenshot({ path: 'smoke-online-gacha.png' });
  for (let i = 0; i < 20 && !(await page.locator('[data-action="revealDone"]').isVisible()); i++) {
    await page.mouse.click(640, 430);
    await page.waitForTimeout(400);
  }
  await page.locator('[data-action="revealDone"]').click();
  await page.locator('[data-gacha] [data-action="back"]').click();

  // 6. The daily challenge and its ranking.
  await page.locator('[data-screen="start"] [data-action="challenges"]').click();
  await page.locator('[data-action="play-challenge"]').click();
  await playToTheEnd(page, 'daily challenge');
  await page
    .locator('[data-verify="verified"], [data-verify="rejected"]')
    .waitFor({ timeout: 30_000 });
  const ranked = await text(page, '[data-verify]');
  check('challenge: verified and ranked', ranked.includes('puesto 1'), ranked);
  await page.locator('[data-action="menu"]').click();
  await page.locator('[data-screen="start"] [data-action="challenges"]').click();
  await page.locator('[data-ranking] [data-me]').waitFor();
  await page.waitForTimeout(1000);
  const shown = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-screen]'))
      .filter((n) => n.style.display !== 'none')
      .map((n) => n.dataset.screen)
      .join(','),
  );
  check('ranking: the challenges screen is the one on screen', shown === 'challenges', shown);
  const me = await text(page, '[data-ranking] [data-me]');
  check(
    'ranking: your line, first, with your nickname',
    me.includes('#1') && me.includes('Entrenador'),
    me.replace(/\s+/g, ' '),
  );
  await page.screenshot({ path: 'smoke-online-ranking.png' });

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await web.close();
  api.close();
}
console.log(
  failures.length === 0 ? '\nSMOKE ONLINE OK' : `\nSMOKE ONLINE FAILED: ${failures.join(', ')}`,
);
process.exit(failures.length === 0 ? 0 : 1);
