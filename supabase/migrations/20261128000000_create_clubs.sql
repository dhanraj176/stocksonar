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

-- The invitee can see their own pending email invites, matched on the email in
-- their token. (accept_email_invite re-checks the confirmed email itself.)
create policy "club_invites: invitee reads own pending email invites" on public.club_invites
  for select to authenticated
  using (
    email is not null
    and accepted_at is null
    and cancelled_at is null
    and expires_at > now()
    and lower(email) = lower((select auth.jwt() ->> 'email'))
  );

-- Accepting an email invite. The caller's email must match the invite and be
-- confirmed, so nobody can claim an invite by signing up with an unconfirmed
-- address. One atomic update claims the invite, so concurrent accepts can't
-- both win. Every failure raises the same generic error so ids can't be probed.
create function public.accept_email_invite(p_invite_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed timestamptz;
  v_invite public.club_invites;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select u.email, u.email_confirmed_at into v_email, v_confirmed
  from auth.users u where u.id = v_uid;

  select * into v_invite from public.club_invites
  where id = p_invite_id and email is not null;

  if not found
     or v_email is null
     or v_confirmed is null
     or lower(v_invite.email) <> lower(v_email) then
    raise exception 'invalid or expired invite';
  end if;

  -- Already a member: a no-op, and the invite is not consumed.
  if exists (select 1 from public.club_members
             where club_id = v_invite.club_id and user_id = v_uid) then
    return v_invite.club_id;
  end if;

  update public.club_invites
  set accepted_at = now(), accepted_by = v_uid
  where id = p_invite_id
    and accepted_at is null
    and cancelled_at is null
    and expires_at > now();
  if not found then
    raise exception 'invalid or expired invite';
  end if;

  insert into public.club_members (club_id, user_id, role)
  values (v_invite.club_id, v_uid, 'member');

  return v_invite.club_id;
end;
$$;

revoke execute on function public.accept_email_invite(uuid) from public, anon;
grant execute on function public.accept_email_invite(uuid) to authenticated;

-- Accepting a link invite. The server hashes the secret token (SHA-256 hex)
-- and passes only the hash, so the database never sees the raw token.
create function public.accept_link_invite(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.club_invites;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select * into v_invite from public.club_invites
  where token_hash = p_token_hash;
  if not found then
    raise exception 'invalid or expired invite';
  end if;

  -- The same user accepting the same invite again: a no-op.
  if v_invite.accepted_by = v_uid then
    return v_invite.club_id;
  end if;

  -- Already a member: a no-op, and the invite is not consumed.
  if exists (select 1 from public.club_members
             where club_id = v_invite.club_id and user_id = v_uid) then
    return v_invite.club_id;
  end if;

  update public.club_invites
  set accepted_at = now(), accepted_by = v_uid
  where id = v_invite.id
    and accepted_at is null
    and cancelled_at is null
    and expires_at > now();
  if not found then
    raise exception 'invalid or expired invite';
  end if;

  insert into public.club_members (club_id, user_id, role)
  values (v_invite.club_id, v_uid, 'member');

  return v_invite.club_id;
end;
$$;

revoke execute on function public.accept_link_invite(text) from public, anon;
grant execute on function public.accept_link_invite(text) to authenticated;


-- The club's admin removes a member; anyone can remove their own row (leave).
create policy "club_members: admin removes, member leaves" on public.club_members
  for delete to authenticated
  using (public.is_club_admin(club_id) or user_id = (select auth.uid()));

-- A club must keep at least one admin: refuse to remove or demote the last
-- one. It is skipped when the club row or the member's profile is already
-- gone, so deleting a club, or cascading from a deleted user, still works.
-- security definer, because it reads rows the caller may not be able to see.
create function public.keep_last_club_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role <> 'admin' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.role = 'admin' then
    return new;
  end if;

  if not exists (select 1 from public.clubs where id = old.club_id)
     or not exists (select 1 from public.profiles where id = old.user_id) then
    return coalesce(new, old);
  end if;

  if not exists (
    select 1 from public.club_members
    where club_id = old.club_id and role = 'admin' and user_id <> old.user_id
  ) then
    raise exception 'a club must keep at least one admin';
  end if;

  return coalesce(new, old);
end;
$$;

-- Only the trigger should run this function.
revoke execute on function public.keep_last_club_admin() from public, anon, authenticated;

create trigger club_members_keep_last_admin
  before delete or update on public.club_members
  for each row execute function public.keep_last_club_admin();

-- The member list with display names. profiles RLS is own-row only, so this
-- security definer function is how members see each other. It returns rows
-- only when the caller is a member of the club.
create function public.list_club_members(p_club_id uuid)
returns table (user_id uuid, display_name text, role text, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, p.display_name, m.role, m.joined_at
  from public.club_members m
  join public.profiles p on p.id = m.user_id
  where m.club_id = p_club_id
    and public.is_club_member(p_club_id)
  order by m.joined_at, m.user_id;
$$;

revoke execute on function public.list_club_members(uuid) from public, anon;
grant execute on function public.list_club_members(uuid) to authenticated;

-- Only the club's admin writes the club's portfolio. Members read it (above).
create policy "club_positions: admin inserts" on public.club_positions
  for insert to authenticated
  with check (public.is_club_admin(club_id));

create policy "club_positions: admin updates" on public.club_positions
  for update to authenticated
  using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));

create policy "club_positions: admin deletes" on public.club_positions
  for delete to authenticated
  using (public.is_club_admin(club_id));
