-- Investment clubs: a club, its members, invites and a shared portfolio.
-- Members are created only by the RPCs below (create_club and the accept_*
-- functions), never by a direct insert. Club data is visible only to that
-- club's members. Pattern source: create_positions.sql (revoke all, then grant
-- narrowly).

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(), -- timestamptz is stored in UTC
  updated_at timestamptz not null default now()
);

create trigger clubs_set_updated_at
  before update on public.clubs
  for each row execute function public.set_updated_at();

create table public.club_members (
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

-- Serves "my clubs" lookups and the RLS helper filter on user_id.
create index club_members_user_id_idx on public.club_members (user_id);

create table public.club_invites (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  email text,
  -- SHA-256 hex of the secret link token. The raw token is never stored.
  token_hash text unique,
  created_by uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  -- An invite is either by email or by link, never both and never neither.
  constraint club_invites_email_xor_token check ((email is null) <> (token_hash is null))
);

create index club_invites_club_id_idx on public.club_invites (club_id);

-- One pending email invite per club and address.
create unique index club_invites_pending_email_idx
  on public.club_invites (club_id, lower(email))
  where email is not null and accepted_at is null and cancelled_at is null;

-- The club's shared portfolio. Same shape as positions, owned by a club.
create table public.club_positions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  ticker text not null check (ticker ~ '^[A-Z][A-Z0-9.-]{0,9}$'),
  quantity numeric(18, 6) not null check (quantity > 0),
  -- Upper bound is Number.MAX_SAFE_INTEGER, so every stored row passes the zod schema.
  cost_basis_cents bigint not null check (cost_basis_cents >= 0 and cost_basis_cents <= 9007199254740991),
  source text not null check (source in ('csv', 'screenshot', 'manual', 'brokerage')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (club_id, ticker) -- its index also serves the RLS filter on club_id
);

create trigger club_positions_set_updated_at
  before update on public.club_positions
  for each row execute function public.set_updated_at();

alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.club_invites enable row level security;
alter table public.club_positions enable row level security;

-- Supabase's default privileges grant everything on new tables to anon and
-- authenticated. Start from nothing and grant only what the app needs.
revoke all on public.clubs, public.club_members, public.club_invites, public.club_positions
  from anon, authenticated;

grant select on public.clubs to authenticated;
-- No insert or update grant on club_members: rows are created only by the RPCs.
grant select, delete on public.club_members to authenticated;
-- expires_at, accepted_* and created_at are never client-writable.
grant select on public.club_invites to authenticated;
grant insert (club_id, email, token_hash, created_by) on public.club_invites to authenticated;
grant update (cancelled_at) on public.club_invites to authenticated;
grant select, delete on public.club_positions to authenticated;
grant insert (club_id, ticker, quantity, cost_basis_cents, source)
  on public.club_positions to authenticated;
grant update (club_id, ticker, quantity, cost_basis_cents, source)
  on public.club_positions to authenticated;

-- Policies and the remaining RPCs follow in the next parts of this migration.
-- Until then RLS is on with no policy, so authenticated sees nothing.

-- Creates a club and makes the caller its admin, in one transaction. This is
-- the only way a club or its first member row comes to exist.
create function public.create_club(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  insert into public.clubs (name, created_by)
  values (p_name, v_uid)
  returning id into v_club;

  insert into public.club_members (club_id, user_id, role)
  values (v_club, v_uid, 'admin');

  return v_club;
end;
$$;

revoke execute on function public.create_club(text) from public, anon;
grant execute on function public.create_club(text) to authenticated;

-- Membership checks used by every policy. They are security definer so the
-- policy on club_members can call them without recursing into itself.
create function public.is_club_member(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.club_members
    where club_id = p_club_id and user_id = (select auth.uid())
  );
$$;

create function public.is_club_admin(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.club_members
    where club_id = p_club_id and user_id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke execute on function public.is_club_member(uuid) from public, anon;
revoke execute on function public.is_club_admin(uuid) from public, anon;
grant execute on function public.is_club_member(uuid) to authenticated;
grant execute on function public.is_club_admin(uuid) to authenticated;

create policy "clubs: members read their club" on public.clubs
  for select to authenticated
  using (public.is_club_member(id));

create policy "club_members: members read their club's members" on public.club_members
  for select to authenticated
  using (public.is_club_member(club_id));

create policy "club_positions: members read" on public.club_positions
  for select to authenticated
  using (public.is_club_member(club_id));

-- Invites are the admin's business. (The invitee's own view is added with the
-- accept functions.)
create policy "club_invites: admin reads the club's invites" on public.club_invites
  for select to authenticated
  using (public.is_club_admin(club_id));

create policy "club_invites: admin creates invites" on public.club_invites
  for insert to authenticated
  with check (public.is_club_admin(club_id) and created_by = (select auth.uid()));

-- Cancelling is an update of cancelled_at only (the column grant above).
create policy "club_invites: admin cancels invites" on public.club_invites
  for update to authenticated
  using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));
