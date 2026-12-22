import type { KeyValueStore } from '../bestRun';

/**
 * Logging in (sprint 6A, block 1; ADR-061 §8): with Google or Discord through Supabase Auth (OAuth
 * with PKCE: the browser goes to the provider and comes back with a code), or, in local development,
 * a simulated login with any name. The game never sees a password. The Supabase client is loaded
 * only when it is needed, so a guest downloads nothing more.
 */
export type Provider = 'google' | 'discord';

export interface AuthClient {
  readonly kind: 'supabase' | 'dev';
  /** Finishes a login that comes back from the provider (reads the code in the address). */
  init(): Promise<void>;
  /** The token of the session (refreshed when needed), or null without a session. */
  token(): Promise<string | null>;
  /** Supabase: leaves the page for the provider. Dev: logs in as `devName` at once. */
  signIn(provider: Provider, devName?: string): Promise<void>;
  signOut(): Promise<void>;
}

const DEV_USER_KEY = 'online.devUser.v1';

/** Simulated logins for the local server (`dev:<name>`): no account anywhere. */
export function devAuth(store: KeyValueStore | null): AuthClient {
  const read = (): string | null => {
    try {
      return store?.getItem(DEV_USER_KEY) ?? null;
    } catch {
      return null;
    }
  };
  return {
    kind: 'dev',
    init: async () => {},
    token: async () => {
      const name = read();
      return name === null || name === '' ? null : `dev:${name}`;
    },
    signIn: async (_provider, devName = 'ana') => {
      const name =
        devName
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, '')
          .slice(0, 32) || 'ana';
      store?.setItem(DEV_USER_KEY, name);
    },
    signOut: async () => {
      store?.setItem(DEV_USER_KEY, '');
    },
  };
}

type SupabaseClient = import('@supabase/supabase-js').SupabaseClient;

/** Supabase Auth with Google and Discord (PKCE), the session kept by supabase-js in the browser. */
export function supabaseAuth(url: string, anonKey: string): AuthClient {
  let client: Promise<SupabaseClient> | null = null;
  const get = (): Promise<SupabaseClient> => {
    client ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(url, anonKey, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      }),
    );
    return client;
  };
  // Only load it when there may be a session (a stored one, or a code coming back in the address).
  const mayHaveSession = (): boolean => {
    try {
      const stored = Object.keys(window.localStorage).some((k) => k.startsWith('sb-'));
      return stored || new URL(window.location.href).searchParams.has('code');
    } catch {
      return false;
    }
  };
  return {
    kind: 'supabase',
    init: async () => {
      if (!mayHaveSession()) return;
      const c = await get();
      await c.auth.getSession();
      // The code of the provider is used: take it out of the address.
      const here = new URL(window.location.href);
      if (here.searchParams.has('code')) {
        here.searchParams.delete('code');
        window.history.replaceState(null, '', here.toString());
      }
    },
    token: async () => {
      if (client === null && !mayHaveSession()) return null;
      const { data } = await (await get()).auth.getSession();
      return data.session?.access_token ?? null;
    },
    signIn: async (provider) => {
      const back = new URL(window.location.href);
      back.search = '';
      back.hash = '';
      await (await get()).auth.signInWithOAuth({
        provider,
        options: { redirectTo: back.toString() },
      });
    },
    signOut: async () => {
      if (client === null && !mayHaveSession()) return;
      await (await get()).auth.signOut();
    },
  };
}
