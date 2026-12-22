/**
 * Who is calling (sprint 6A, ADR-061 §8). The server never handles a password or an OAuth flow: the
 * player logs in with Google or Discord through Supabase Auth, and every request carries the token
 * Supabase gave them. A `TokenVerifier` turns that token into the account id (or null).
 *
 * In local development and in the tests, `devVerifier` takes the "simulated login" tokens
 * `dev:<name>`: no account anywhere is needed to try the whole online game.
 */
export interface TokenVerifier {
  /** The account id of a valid token, or null. */
  verify(token: string): Promise<string | null>;
}

/** Deletes the account at the auth provider (the last step of deleting an account). */
export interface IdentityAdmin {
  deleteUser(userId: string): Promise<void>;
}

export const DEV_TOKEN_PREFIX = 'dev:';

/** The account id of a simulated login: `dev:ana` → `dev-ana` (letters, digits and `-`, ≤ 32). */
export function devUserId(token: string): string | null {
  if (!token.startsWith(DEV_TOKEN_PREFIX)) return null;
  const name = token.slice(DEV_TOKEN_PREFIX.length).toLowerCase();
  return /^[a-z0-9-]{1,32}$/.test(name) ? `dev-${name}` : null;
}

/** Simulated logins only (local server, tests). Never used in production. */
export function devVerifier(): TokenVerifier {
  return { verify: async (token) => devUserId(token) };
}

/** No provider to delete the account from (local server, tests). */
export const NO_IDENTITY: IdentityAdmin = { deleteUser: async () => {} };
