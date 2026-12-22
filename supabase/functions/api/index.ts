// The Supabase Edge Function of PokéBounce (sprint 6A, ADR-061). It runs on Deno. All the logic is
// in `src/server` and comes in `build/server.js` (`pnpm build:server`); this file only passes what
// the function has: its environment, the clock, `crypto` and the logs.
//
// Environment (set by Supabase): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Set by you (the guide):
// ALLOWED_ORIGINS, the pages of the game separated by commas.
import { createEdgeHandler } from './build/server.js';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response>): void;
};

const handler = createEdgeHandler({
  url: Deno.env.get('SUPABASE_URL') ?? '',
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  allowedOrigins: (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== ''),
  now: () => Date.now(),
  random: () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
  log: (event: string, fields: Readonly<Record<string, unknown>>) =>
    console.log(JSON.stringify({ event, ...fields })),
});

Deno.serve(handler);
