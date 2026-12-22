import type { Profile } from '../../meta';
import { type MigrateResponse, type PlayerView, redactProfile } from '../../online';
import type { KeyValueStore } from '../bestRun';
import { ApiClient, ApiError } from './api';
import { type AuthClient, devAuth, type Provider, supabaseAuth } from './auth';

/**
 * The online session of the game (sprint 6A, block 1). Without a configured server (`VITE_ONLINE`
 * empty) it is `off` and the game is exactly the guest game it was. With one:
 *  - `guest`: no session; the guest save in the browser, as always;
 *  - `unregistered`: logged in for the first time; the account needs "16 or older" and the terms;
 *  - `cloud`: the profile is the server's (this is a copy to show; the server decides every change);
 *  - `offline`: logged in, but the server cannot be reached: the game plays as a guest meanwhile.
 */
export type OnlineState =
  | { readonly kind: 'off' }
  | { readonly kind: 'guest' }
  | { readonly kind: 'busy' }
  | { readonly kind: 'unregistered' }
  | { readonly kind: 'cloud'; readonly player: PlayerView; readonly profile: Profile }
  | { readonly kind: 'offline'; readonly message: string };

export class OnlineSession {
  private current: OnlineState;
  private readonly listeners = new Set<() => void>();

  constructor(
    readonly api: ApiClient | null,
    readonly auth: AuthClient | null,
  ) {
    this.current = api === null ? { kind: 'off' } : { kind: 'guest' };
  }

  get state(): OnlineState {
    return this.current;
  }

  get enabled(): boolean {
    return this.api !== null;
  }

  /** The cloud profile while there is one (a copy without the gacha's seed). */
  get cloudProfile(): Profile | null {
    return this.current.kind === 'cloud' ? this.current.profile : null;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(state: OnlineState): void {
    this.current = state;
    for (const listener of this.listeners) listener();
  }

  /** Finishes a login coming back from the provider and reads who is logged in. */
  async start(): Promise<void> {
    if (this.api === null || this.auth === null) return;
    try {
      await this.auth.init();
    } catch {
      // A broken code in the address: stay a guest.
    }
    await this.refresh();
  }

  /** Asks the server who we are (after a login, a registration, or to retry when it was offline). */
  async refresh(): Promise<void> {
    if (this.api === null || this.auth === null) return;
    if ((await this.auth.token()) === null) {
      this.set({ kind: 'guest' });
      return;
    }
    this.set({ kind: 'busy' });
    try {
      const me = await this.api.me();
      this.set(
        me.registered
          ? { kind: 'cloud', player: me.player, profile: me.profile }
          : { kind: 'unregistered' },
      );
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unauthorized') {
        await this.auth.signOut();
        this.set({ kind: 'guest' });
      } else {
        this.set({ kind: 'offline', message: messageOf(error) });
      }
    }
  }

  async signIn(provider: Provider, devName?: string): Promise<void> {
    if (this.auth === null) return;
    await this.auth.signIn(provider, devName);
    // Supabase has left the page by now; a simulated login is already in.
    await this.refresh();
  }

  async signOut(): Promise<void> {
    if (this.auth === null) return;
    await this.auth.signOut();
    this.set(this.api === null ? { kind: 'off' } : { kind: 'guest' });
  }

  async register(ageConfirmed: boolean): Promise<void> {
    const me = await this.need().register(ageConfirmed);
    if (me.registered) this.set({ kind: 'cloud', player: me.player, profile: me.profile });
  }

  async setNickname(nickname: string): Promise<void> {
    const player = await this.need().setNickname(nickname);
    if (this.current.kind === 'cloud') this.set({ ...this.current, player });
  }

  async migrate(guest: Profile): Promise<MigrateResponse> {
    const result = await this.need().migrate(guest);
    if (this.current.kind === 'cloud') {
      this.set({
        ...this.current,
        profile: result.profile,
        player: { ...this.current.player, migrated: true },
      });
    }
    return result;
  }

  /** The server sent the profile after an action (a draw, a level, a run): this is the new copy. */
  setProfile(profile: Profile): void {
    if (this.current.kind === 'cloud')
      this.set({ ...this.current, profile: redactProfile(profile) });
  }

  async deleteAccount(): Promise<void> {
    await this.need().deleteAccount();
    await this.signOut();
  }

  need(): ApiClient {
    if (this.api === null) throw new ApiError(0, 'offline', 'El modo online no está disponible.');
    return this.api;
  }
}

export function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Algo falló. Inténtalo otra vez.';
}

/** The session the build asks for (`VITE_ONLINE`): Supabase, the local server, or none. */
export function createOnlineSession(store: KeyValueStore | null): OnlineSession {
  const env = import.meta.env;
  const mode = env.VITE_ONLINE ?? '';
  const apiUrl = env.VITE_API_URL ?? '';
  if (mode === 'dev' && apiUrl !== '') {
    const auth = devAuth(store);
    return new OnlineSession(new ApiClient(apiUrl, auth), auth);
  }
  const url = env.VITE_SUPABASE_URL ?? '';
  const key = env.VITE_SUPABASE_ANON_KEY ?? '';
  if (mode === 'supabase' && url !== '' && key !== '') {
    const auth = supabaseAuth(url, key);
    const api = apiUrl !== '' ? apiUrl : `${url.replace(/\/+$/, '')}/functions/v1/api`;
    return new OnlineSession(new ApiClient(api, auth), auth);
  }
  return new OnlineSession(null, null);
}
