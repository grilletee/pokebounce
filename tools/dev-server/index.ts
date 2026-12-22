import { randomInt } from 'node:crypto';
import { createServer as createHttpServer, type IncomingMessage } from 'node:http';
import { gameConfig } from '../../src/data';
import { createServer, devVerifier, MemoryStore, NO_IDENTITY } from '../../src/server';
import { rulesVersion } from '../rules-version';

/**
 * The local development server of the online game (sprint 6A, block 5; ADR-061): the real server
 * of `src/server`, in memory, with simulated logins (`dev:<name>` tokens). No account anywhere is
 * needed: `pnpm dev:server` here and `pnpm dev:online` for the game pointed at it.
 *
 * Options: PORT (8787), DEV_NOW_OFFSET_DAYS (moves the server's clock, to try a new day of the
 * challenges or the banners). Everything is lost when it stops.
 */
const port = Number(process.env.PORT ?? 8787);
const offset = Number(process.env.DEV_NOW_OFFSET_DAYS ?? 0) * 86_400_000;
// Worked out from the sources, as `vite.config.ts` does for the game (tsx has no `define`), so the
// game of `pnpm dev:online` and this server agree. Restart both after changing the rules.
const RULES_VERSION = rulesVersion();

const handle = createServer({
  store: new MemoryStore(),
  verifier: devVerifier(),
  identity: NO_IDENTITY,
  now: () => Date.now() + offset,
  random: () => randomInt(0, 2 ** 32 - 1),
  allowedOrigins: '*',
  config: gameConfig,
  rulesVersion: RULES_VERSION,
  log: (event, fields) => console.log(`[${event}]`, JSON.stringify(fields)),
});

async function body(req: IncomingMessage): Promise<ArrayBuffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const all = Buffer.concat(chunks);
  const out = new ArrayBuffer(all.byteLength);
  new Uint8Array(out).set(all);
  return out;
}

createHttpServer(async (req, res) => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(name, value);
  }
  const init: RequestInit = { method: req.method ?? 'GET', headers };
  const data = await body(req);
  if (data !== undefined) init.body = data;
  const response = await handle(new Request(`http://localhost:${port}${req.url ?? '/'}`, init));
  res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, () => {
  console.log(`Online dev server on http://localhost:${port}/api (rules ${RULES_VERSION})`);
});
