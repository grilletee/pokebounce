import { accountRoutes } from './accounts';
import { challengeRoutes } from './challenges';
import type { Route } from './context';
import { economyRoutes } from './economy';
import { runRoutes } from './runs';

/** Every route of the server (sprint 6A), as `METHOD /path` after `/api`. */
export function allRoutes(): Record<string, Route> {
  return {
    ...accountRoutes(),
    ...economyRoutes(),
    ...runRoutes(),
    ...challengeRoutes(),
  };
}
