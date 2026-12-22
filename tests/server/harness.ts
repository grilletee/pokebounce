import { gameConfig } from '../../src/data';
import { createRng, nextU32 } from '../../src/domain';
import { TERMS_VERSION } from '../../src/online';
import {
  createServer,
  devVerifier,
  MemoryStore,
  NO_IDENTITY,
  type Route,
  type ServerDeps,
} from '../../src/server';

/**
 * A server in memory for the tests (sprint 6A): the real handler, a `MemoryStore`, simulated logins
 * (`dev:<name>`), a clock the test moves and a seeded randomness. Requests go straight to the
 * handler as web `Request`s, the same path a browser's would take.
 */
export const START = Date.UTC(2026, 11, 21, 12, 0, 0);

export interface TestServer {
  readonly store: MemoryStore;
  readonly deps: ServerDeps;
  /** Moves the server's clock. */
  advance(ms: number): void;
  setNow(ms: number): void;
  call(
    method: string,
    path: string,
    options?: { readonly user?: string; readonly body?: unknown; readonly origin?: string },
  ): Promise<{ readonly status: number; readonly body: Record<string, unknown> }>;
  /** Logs in and registers `user` (16+, terms accepted). */
  register(user: string): Promise<Record<string, unknown>>;
  readonly logs: { event: string; fields: Readonly<Record<string, unknown>> }[];
}

export function testServer(
  options: {
    readonly seed?: number;
    readonly routes?: (deps: ServerDeps) => Record<string, Route>;
    readonly deps?: Partial<ServerDeps>;
  } = {},
): TestServer {
  let now = START;
  const rng = createRng(options.seed ?? 7);
  const store = new MemoryStore();
  const logs: { event: string; fields: Readonly<Record<string, unknown>> }[] = [];
  const deps: ServerDeps = {
    store,
    verifier: devVerifier(),
    identity: NO_IDENTITY,
    now: () => now,
    random: () => nextU32(rng),
    allowedOrigins: ['https://game.example'],
    config: gameConfig,
    rulesVersion: 'test',
    log: (event, fields) => logs.push({ event, fields }),
    ...options.deps,
  };
  const handle = createServer(deps, options.routes?.(deps));
  const call: TestServer['call'] = async (method, path, opts = {}) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (opts.user !== undefined) headers.authorization = `Bearer dev:${opts.user}`;
    if (opts.origin !== undefined) headers.origin = opts.origin;
    const init: RequestInit = { method, headers };
    if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
    const res = await handle(new Request(`http://localhost/functions/v1/api${path}`, init));
    const text = await res.text();
    return {
      status: res.status,
      body: text === '' ? {} : (JSON.parse(text) as Record<string, unknown>),
    };
  };
  return {
    store,
    deps,
    advance: (ms) => {
      now += ms;
    },
    setNow: (ms) => {
      now = ms;
    },
    call,
    register: async (user) => {
      const res = await call('POST', '/me/register', {
        user,
        body: { ageConfirmed: true, termsVersion: TERMS_VERSION },
      });
      if (res.status !== 200) throw new Error(`register ${user}: ${JSON.stringify(res.body)}`);
      return res.body;
    },
    logs,
  };
}
