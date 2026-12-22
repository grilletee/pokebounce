-- PokéBounce online (sprint 6A, ADR-061 §6-7).
--
-- Only the Edge Function `api` writes here, with the service_role key (which skips RLS). Every table
-- has RLS on and NO policy that lets `anon` or `authenticated` write: the public anon key of the game
-- cannot change anything. A player may READ their own rows (defence in depth; the game itself reads
-- everything through the function).

create extension if not exists pgcrypto;

-- The player: what the game shows and what the account accepted. No email, no provider name.
create table public.players (
  user_id uuid primary key references auth.users (id) on delete cascade,
  public_id text not null unique,
  nickname text not null,
  nickname_hidden boolean not null default false,
  nickname_changed_at bigint not null default 0,
  age_confirmed_at bigint not null,
  terms_version text not null,
  migrated_at bigint not null default 0,
  created_at bigint not null
);

-- The profile of the game (meta/profile.ts) as JSON. `data->'gacha'->'seed'` is secret: the view
-- my_profile hides it, and the function never sends it.
create table public.profiles (
  user_id uuid primary key references public.players (user_id) on delete cascade,
  rev integer not null default 1,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.runs (
  id text primary key,
  user_id uuid not null references public.players (user_id) on delete cascade,
  mode text not null check (mode in ('free', 'daily', 'weekly')),
  challenge_id text,
  setup jsonb not null,
  rules_version text not null,
  config_hash text not null,
  status text not null check (status in ('open', 'verifying', 'verified', 'rejected')),
  reason text,
  summary jsonb,
  started_at bigint not null,
  finished_at bigint not null default 0
);
create index runs_user_started on public.runs (user_id, started_at desc);
create index runs_started on public.runs (started_at);

-- One score per player and challenge: the best verified one.
create table public.scores (
  challenge_id text not null,
  user_id uuid not null references public.players (user_id) on delete cascade,
  run_id text not null,
  score integer not null,
  ticks integer not null,
  waves_cleared integer not null,
  result text not null,
  achieved_at bigint not null,
  primary key (challenge_id, user_id)
);
create index scores_rank on public.scores (challenge_id, score desc, ticks asc, achieved_at asc);

-- The commands of the first runs of each challenge, to audit them (30 days).
create table public.replays (
  run_id text primary key,
  challenge_id text not null,
  commands text not null,
  created_at timestamptz not null default now()
);
create index replays_challenge on public.replays (challenge_id);

create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid not null references public.players (user_id) on delete cascade,
  target uuid not null references public.players (user_id) on delete cascade,
  created_at bigint not null
);
create index reports_target on public.reports (target, created_at);

create table public.rate_limits (
  user_id text not null,
  bucket text not null,
  window_start bigint not null,
  count integer not null default 0,
  primary key (user_id, bucket, window_start)
);

-- RLS: on everywhere; reading only your own rows; writing never (only the service_role).
alter table public.players enable row level security;
alter table public.profiles enable row level security;
alter table public.runs enable row level security;
alter table public.scores enable row level security;
alter table public.replays enable row level security;
alter table public.reports enable row level security;
alter table public.rate_limits enable row level security;

create policy players_read_own on public.players for select to authenticated
  using (user_id = auth.uid());
create policy runs_read_own on public.runs for select to authenticated
  using (user_id = auth.uid());
-- profiles: no policy at all (the seed is inside); the view below is the way to read it.

-- Your profile without the secret seed of the gacha.
create view public.my_profile with (security_invoker = false) as
  select user_id, rev, data #- '{gacha,seed}' as data, updated_at
  from public.profiles
  where user_id = auth.uid();
revoke all on public.my_profile from anon;
grant select on public.my_profile to authenticated;

-- Nothing for anon on the tables, nothing but the policies above for authenticated.
revoke all on public.players, public.profiles, public.runs, public.scores, public.replays,
  public.reports, public.rate_limits from anon, authenticated;
grant select on public.players, public.runs to authenticated;

-- Creates the player and their profile in one transaction; false if the player (or the public id)
-- exists already.
create or replace function public.create_player(p_player jsonb, p_profile jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.players (user_id, public_id, nickname, nickname_hidden, nickname_changed_at,
    age_confirmed_at, terms_version, migrated_at, created_at)
  values ((p_player->>'user_id')::uuid, p_player->>'public_id', p_player->>'nickname',
    (p_player->>'nickname_hidden')::boolean, (p_player->>'nickname_changed_at')::bigint,
    (p_player->>'age_confirmed_at')::bigint, p_player->>'terms_version',
    (p_player->>'migrated_at')::bigint, (p_player->>'created_at')::bigint);
  insert into public.profiles (user_id, rev, data) values ((p_player->>'user_id')::uuid, 1, p_profile);
  return true;
exception when unique_violation then
  return false;
end;
$$;

-- Writes a profile only if its revision is still the one read (optimistic concurrency).
create or replace function public.save_profile(p_user uuid, p_rev integer, p_data jsonb)
returns boolean language sql security definer set search_path = public as $$
  with done as (
    update public.profiles set data = p_data, rev = rev + 1, updated_at = now()
    where user_id = p_user and rev = p_rev
    returning 1
  )
  select exists (select 1 from done);
$$;

-- Keeps the better score (more score, then fewer ticks, then the earlier one).
create or replace function public.submit_score(
  p_challenge text, p_user uuid, p_run text, p_score integer, p_ticks integer,
  p_waves integer, p_result text, p_at bigint
) returns table (run_id text, score integer, ticks integer, waves_cleared integer, result text,
  achieved_at bigint, improved boolean)
language plpgsql security definer set search_path = public as $$
declare
  old public.scores%rowtype;
begin
  select * into old from public.scores s where s.challenge_id = p_challenge and s.user_id = p_user
    for update;
  if found and (old.score > p_score or (old.score = p_score and (old.ticks < p_ticks
      or (old.ticks = p_ticks and old.achieved_at <= p_at)))) then
    return query select old.run_id, old.score, old.ticks, old.waves_cleared, old.result,
      old.achieved_at, false;
    return;
  end if;
  insert into public.scores as s (challenge_id, user_id, run_id, score, ticks, waves_cleared, result,
    achieved_at)
  values (p_challenge, p_user, p_run, p_score, p_ticks, p_waves, p_result, p_at)
  on conflict (challenge_id, user_id) do update set run_id = excluded.run_id,
    score = excluded.score, ticks = excluded.ticks, waves_cleared = excluded.waves_cleared,
    result = excluded.result, achieved_at = excluded.achieved_at;
  return query select p_run, p_score, p_ticks, p_waves, p_result, p_at, true;
end;
$$;

-- The first p_limit of a challenge with what the others may see, plus the line of p_user.
create or replace function public.leaderboard(p_challenge text, p_limit integer, p_user uuid)
returns table (rank bigint, user_id uuid, public_id text, nickname text, nickname_hidden boolean,
  run_id text, score integer, ticks integer, waves_cleared integer, result text, achieved_at bigint,
  total bigint)
language sql security definer set search_path = public as $$
  with ranked as (
    select row_number() over (order by s.score desc, s.ticks asc, s.achieved_at asc) as rank,
      s.user_id, p.public_id, p.nickname, p.nickname_hidden, s.run_id, s.score, s.ticks,
      s.waves_cleared, s.result, s.achieved_at, count(*) over () as total
    from public.scores s join public.players p on p.user_id = s.user_id
    where s.challenge_id = p_challenge
  )
  select * from ranked where rank <= p_limit or ranked.user_id = p_user
  order by rank;
$$;

-- One more action in a window; true while within p_max.
create or replace function public.hit_rate(p_user text, p_bucket text, p_window bigint, p_max integer)
returns boolean language sql security definer set search_path = public as $$
  insert into public.rate_limits as r (user_id, bucket, window_start, count)
  values (p_user, p_bucket, p_window, 1)
  on conflict (user_id, bucket, window_start) do update set count = r.count + 1
  returning count <= p_max;
$$;

-- Keeps the replay of a run only while it is in the first p_keep of its challenge.
create or replace function public.save_replay(p_challenge text, p_run text, p_commands text,
  p_keep integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from (
      select s.run_id from public.scores s where s.challenge_id = p_challenge
      order by s.score desc, s.ticks asc, s.achieved_at asc limit p_keep
    ) top where top.run_id = p_run
  ) then
    insert into public.replays (run_id, challenge_id, commands) values (p_run, p_challenge, p_commands)
    on conflict (run_id) do update set commands = excluded.commands;
  end if;
  delete from public.replays r where r.challenge_id = p_challenge and r.run_id not in (
    select s.run_id from public.scores s where s.challenge_id = p_challenge
    order by s.score desc, s.ticks asc, s.achieved_at asc limit p_keep
  );
end;
$$;

-- Records a report and returns how many different players reported the target since p_since.
create or replace function public.add_report(p_reporter uuid, p_target uuid, p_at bigint,
  p_since bigint)
returns integer language sql security definer set search_path = public as $$
  with added as (
    insert into public.reports (reporter, target, created_at) values (p_reporter, p_target, p_at)
    returning 1
  )
  select count(distinct reporter)::integer + case when exists (select 1 from added)
      and not exists (select 1 from public.reports r2 where r2.target = p_target
        and r2.reporter = p_reporter and r2.created_at >= p_since) then 1 else 0 end
  from public.reports where target = p_target and created_at >= p_since;
$$;

-- Deletes everything of a player (the auth user is deleted by the function afterwards).
create or replace function public.delete_player(p_user uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.replays where run_id in (select id from public.runs where user_id = p_user);
  delete from public.rate_limits where user_id = p_user::text;
  delete from public.players where user_id = p_user;
$$;

-- The functions are for the service_role only.
revoke execute on function public.create_player, public.save_profile, public.submit_score, public.leaderboard,
  public.hit_rate, public.save_replay, public.add_report, public.delete_player from public, anon,
  authenticated;

-- Housekeeping (run it from the SQL editor, or schedule it with pg_cron, see the guide): runs and
-- replays older than 30 days, rate counters older than 2 days.
create or replace function public.housekeeping(p_now bigint)
returns void language sql security definer set search_path = public as $$
  delete from public.runs where started_at < p_now - 30 * 86400000;
  delete from public.replays where created_at < now() - interval '30 days';
  delete from public.rate_limits where window_start > 0 and window_start < p_now - 2 * 86400000;
$$;
revoke execute on function public.housekeeping from public, anon, authenticated;
