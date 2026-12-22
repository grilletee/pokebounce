/**
 * The server of the online game (sprint 6A, ADR-061). It builds into its own bundle
 * (`vite.server.config.ts` → `supabase/functions/api/server.js`); the game never imports it.
 */
export {
  DEV_TOKEN_PREFIX,
  devUserId,
  devVerifier,
  type IdentityAdmin,
  NO_IDENTITY,
  type TokenVerifier,
} from './auth';
export type { Context, Route, ServerDeps } from './context';
export { createEdgeHandler, type EdgeEnv } from './edge';
export { apiPath, createServer } from './handler';
export { MemoryStore } from './memoryStore';
export { allRoutes } from './routes';
export type { PlayerRow, ProfileRow, RankedScore, RunRow, ScoreRow, Store } from './store';
export { PostgrestStore, supabaseIdentity, supabaseVerifier } from './supabase';
