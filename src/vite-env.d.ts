/// <reference types="vite/client" />

/** Sprint 6A (ADR-061): how the build reaches the online server (all optional: none = guest only). */
interface ImportMetaEnv {
  /** `supabase` (production), `dev` (the local server with simulated logins) or empty (offline). */
  readonly VITE_ONLINE?: string;
  /** The API: `https://<project>.supabase.co/functions/v1/api` or `http://localhost:8787/api`. */
  readonly VITE_API_URL?: string;
  readonly VITE_SUPABASE_URL?: string;
  /** The public anon (publishable) key: it can write nothing (RLS). */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
