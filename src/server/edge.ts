import { gameConfig } from '../data';
import { RULES_VERSION } from '../online';
import { createServer } from './handler';
import { PostgrestStore, supabaseIdentity, supabaseVerifier } from './supabase';

/**
 * The entry of the production bundle (sprint 6A): the server wired to Supabase. The Edge Function
 * (`supabase/functions/api/index.ts`, Deno) imports this from `server.js` and passes what only it
 * has: the environment, the clock and `crypto`.
 */
export interface EdgeEnv {
  readonly url: string;
  readonly serviceKey: string;
  readonly allowedOrigins: readonly string[];
  readonly now: () => number;
  readonly random: () => number;
  readonly log: (event: string, fields: Readonly<Record<string, unknown>>) => void;
}

export function createEdgeHandler(env: EdgeEnv): (req: Request) => Promise<Response> {
  if (env.url === '' || env.serviceKey === '') {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');
  }
  const supabase = { url: env.url, serviceKey: env.serviceKey };
  return createServer({
    store: new PostgrestStore(supabase),
    verifier: supabaseVerifier({ ...supabase, now: env.now }),
    identity: supabaseIdentity(supabase),
    now: env.now,
    random: env.random,
    allowedOrigins: env.allowedOrigins,
    config: gameConfig,
    rulesVersion: RULES_VERSION,
    log: env.log,
  });
}

// For the CI's check on Deno (tools/edge-check): the same bundle replays runs recorded on Node.
export { decodeRecording, replayRun } from '../online';
export { gameConfig, RULES_VERSION };
