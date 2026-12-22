import { gachaWorld } from '../online';
import type { Context, Route, ServerDeps } from './context';
import { corsHeaders, errorResponse, HttpError, json, readJson } from './http';
import { allRoutes } from './routes';

/**
 * The server (sprint 6A, ADR-061): one function from a web `Request` to a `Response`, the same in a
 * Supabase Edge Function (Deno), in the local development server (Node) and in the tests (called
 * directly). Paths are read after `/api`, wherever it is mounted (`/functions/v1/api/me` → `/me`).
 */

/** The path of the API inside a URL path: what follows its `/api` segment. */
export function apiPath(pathname: string): string {
  const at = pathname.indexOf('/api/');
  if (at >= 0) return pathname.slice(at + 4);
  return pathname.endsWith('/api') ? '/' : pathname;
}

export function createServer(
  deps: ServerDeps,
  routes: Record<string, Route> = allRoutes(),
): (req: Request) => Promise<Response> {
  const world = gachaWorld(deps.config);
  const known = (species: string): boolean => deps.config.species[species] !== undefined;
  return async (req) => {
    const cors = corsHeaders(req.headers.get('origin'), deps.allowedOrigins);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    const route = routes[`${req.method} ${apiPath(url.pathname)}`];
    if (route === undefined) {
      return errorResponse(new HttpError(404, 'not_found', 'Esa dirección no existe.'), cors);
    }
    try {
      const auth = req.headers.get('authorization') ?? '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      const userId = token === '' ? null : await deps.verifier.verify(token);
      const ctx: Context = { deps, world, known, now: deps.now(), userId };
      const body = req.method === 'GET' ? {} : await readJson(req);
      return json(200, await route(ctx, body, url), cors);
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(error, cors);
      deps.log?.('error', { path: url.pathname, message: String(error) });
      return errorResponse(new HttpError(500, 'server_error', 'Algo falló en el servidor.'), cors);
    }
  };
}
