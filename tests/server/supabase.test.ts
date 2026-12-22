import { describe, expect, it } from 'vitest';
import { emptyProfile } from '../../src/meta';
import { PostgrestStore, supabaseIdentity, supabaseVerifier } from '../../src/server';

/**
 * Sprint 6A: the Supabase adapter cannot be tried against a real project in the tests, so these fix
 * the exact shape of every request that must be atomic in Postgres (a conditional PATCH, the SQL
 * functions of the migration) and the token check. A fake `fetch` answers like PostgREST.
 */
interface Seen {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
}

function fakeFetch(answer: (req: Seen) => { status?: number; body?: unknown }) {
  const seen: Seen[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req: Seen = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    seen.push(req);
    const out = answer(req);
    return new Response(out.body === undefined ? '' : JSON.stringify(out.body), {
      status: out.status ?? 200,
    });
  }) as typeof fetch;
  return { fn, seen };
}

const options = (fn: typeof fetch) => ({
  url: 'https://p.supabase.co/',
  serviceKey: 'service',
  fetch: fn,
});

describe('the Supabase adapter (6A)', () => {
  it('moves a run only from the status it is in (a conditional PATCH)', async () => {
    const { fn, seen } = fakeFetch(() => ({ body: [] }));
    const store = new PostgrestStore(options(fn));
    expect(await store.transitionRun('run 1', 'open', { status: 'verifying' })).toBe(false);
    const req = seen[0];
    expect(req?.method).toBe('PATCH');
    expect(req?.url).toBe('https://p.supabase.co/rest/v1/runs?id=eq.run%201&status=eq.open');
    expect(req?.headers.prefer).toBe('return=representation');
    expect(req?.headers.apikey).toBe('service');
    expect(req?.body).toEqual({ status: 'verifying' });
  });

  it('writes a profile through save_profile with its revision', async () => {
    const { fn, seen } = fakeFetch(() => ({ body: true }));
    const store = new PostgrestStore(options(fn));
    const profile = emptyProfile(5);
    expect(await store.saveProfile('u1', 7, profile)).toBe(true);
    expect(seen[0]?.url).toBe('https://p.supabase.co/rest/v1/rpc/save_profile');
    expect(seen[0]?.body).toEqual({ p_user: 'u1', p_rev: 7, p_data: profile });
  });

  it('creates player and profile in one call, with snake_case columns', async () => {
    const { fn, seen } = fakeFetch(() => ({ body: true }));
    const store = new PostgrestStore(options(fn));
    await store.createPlayer(
      {
        userId: 'u1',
        publicId: 'abc',
        nickname: 'Ash',
        nicknameHidden: false,
        nicknameChangedAt: 0,
        ageConfirmedAt: 10,
        termsVersion: 't',
        migratedAt: 0,
        createdAt: 10,
      },
      emptyProfile(1),
    );
    expect(seen[0]?.url).toContain('/rpc/create_player');
    expect((seen[0]?.body as { p_player?: unknown } | undefined)?.p_player).toEqual({
      user_id: 'u1',
      public_id: 'abc',
      nickname: 'Ash',
      nickname_hidden: false,
      nickname_changed_at: 0,
      age_confirmed_at: 10,
      terms_version: 't',
      migrated_at: 0,
      created_at: 10,
    });
  });

  it('reads the ranking rows of the SQL function into ranked lines, with your own', async () => {
    const row = (rank: number, user: string) => ({
      rank,
      user_id: user,
      public_id: `p${rank}`,
      nickname: `N${rank}`,
      nickname_hidden: false,
      run_id: `r${rank}`,
      score: 1000 - rank,
      ticks: 10,
      waves_cleared: 3,
      result: 'lost',
      achieved_at: 5,
      total: 80,
    });
    const { fn } = fakeFetch(() => ({ body: [row(1, 'a'), row(2, 'b'), row(77, 'me')] }));
    const store = new PostgrestStore(options(fn));
    const board = await store.leaderboard('d-2026-12-21', 50, 'me');
    expect(board.entries.map((e) => e.rank)).toEqual([1, 2]);
    expect(board.me?.rank).toBe(77);
    expect(board.total).toBe(80);
  });

  it('a PostgREST error is thrown (never taken as "nothing there")', async () => {
    const { fn } = fakeFetch(() => ({ status: 500, body: { message: 'boom' } }));
    await expect(new PostgrestStore(options(fn)).getPlayer('u')).rejects.toThrow(/500/);
  });

  it('checks a token with Supabase Auth and remembers it for a minute', async () => {
    let now = 0;
    const { fn, seen } = fakeFetch((req) =>
      req.headers.authorization === 'Bearer good'
        ? { body: { id: 'u1' } }
        : { status: 401, body: {} },
    );
    const verifier = supabaseVerifier({ ...options(fn), now: () => now });
    expect(await verifier.verify('good')).toBe('u1');
    expect(await verifier.verify('good')).toBe('u1');
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe('https://p.supabase.co/auth/v1/user');
    now = 61_000;
    await verifier.verify('good');
    expect(seen).toHaveLength(2);
    expect(await verifier.verify('bad')).toBeNull();
  });

  it('deletes the identity with the admin API; already gone is fine', async () => {
    const { fn, seen } = fakeFetch(() => ({ status: 404 }));
    await supabaseIdentity(options(fn)).deleteUser('u 1');
    expect(seen[0]?.method).toBe('DELETE');
    expect(seen[0]?.url).toBe('https://p.supabase.co/auth/v1/admin/users/u%201');
  });
});
