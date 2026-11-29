-- Constraints, RLS, grants and RPC tests for the clubs tables:
-- clubs, club_members, club_invites, club_positions.
--
-- Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It runs in one transaction and ends with ROLLBACK, so it leaves nothing
-- behind. Any failed check raises an exception and stops the script with an
-- error naming the check. If there is no error, every check passed, and the
-- result shown is the final row "clubs RLS: all checks passed".

begin;

-- Setup, as postgres: four auth users. The sign-up trigger creates a profile
-- for each.
--   A: the club admin.   B: a member.   C: an outsider.
--   D: an outsider whose email is NOT confirmed.
insert into auth.users (id, aud, role, email, email_confirmed_at)
values
  ('00000000-0000-4000-8000-00000000000a', 'authenticated', 'authenticated', 'rls-clubs-a@example.com', now()),
  ('00000000-0000-4000-8000-00000000000b', 'authenticated', 'authenticated', 'rls-clubs-b@example.com', now()),
  ('00000000-0000-4000-8000-00000000000c', 'authenticated', 'authenticated', 'rls-clubs-c@example.com', now());
insert into auth.users (id, aud, role, email, email_confirmed_at)
values
  ('00000000-0000-4000-8000-00000000000d', 'authenticated', 'authenticated', 'rls-clubs-d@example.com', null);

-- 1. Tables, constraints and grants exist, and anon has nothing.
savepoint pair1;

do $$
declare
  t text;
  priv text;
begin
  foreach t in array array['clubs', 'club_members', 'club_invites', 'club_positions'] loop
    if to_regclass('public.' || t) is null then
      raise exception 'table % does not exist', t;
    end if;
    if not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) then
      raise exception 'row level security is not enabled on %', t;
    end if;
    -- anon holds nothing; authenticated never holds the privileges that
    -- sidestep RLS.
    foreach priv in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
      if has_table_privilege('anon', 'public.' || t, priv) then
        raise exception 'anon has % on %', priv, t;
      end if;
    end loop;
    foreach priv in array array['TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
      if has_table_privilege('authenticated', 'public.' || t, priv) then
        raise exception 'authenticated has % on %', priv, t;
      end if;
    end loop;
  end loop;

  -- clubs: select only.
  if not has_table_privilege('authenticated', 'public.clubs', 'SELECT') then
    raise exception 'authenticated cannot select clubs';
  end if;
  foreach priv in array array['INSERT', 'UPDATE', 'DELETE'] loop
    if has_table_privilege('authenticated', 'public.clubs', priv) then
      raise exception 'authenticated has % on clubs', priv;
    end if;
  end loop;

  -- club_members: select and delete only. Rows are created by the RPCs.
  if not has_table_privilege('authenticated', 'public.club_members', 'SELECT')
     or not has_table_privilege('authenticated', 'public.club_members', 'DELETE') then
    raise exception 'authenticated needs select and delete on club_members';
  end if;
  foreach priv in array array['INSERT', 'UPDATE'] loop
    if has_table_privilege('authenticated', 'public.club_members', priv) then
      raise exception 'authenticated has table-wide % on club_members', priv;
    end if;
  end loop;
  if has_any_column_privilege('authenticated', 'public.club_members', 'INSERT')
     or has_any_column_privilege('authenticated', 'public.club_members', 'UPDATE') then
    raise exception 'authenticated has a column grant to write club_members';
  end if;

  -- club_invites: select; insert and update only on named columns.
  if not has_table_privilege('authenticated', 'public.club_invites', 'SELECT') then
    raise exception 'authenticated cannot select club_invites';
  end if;
  foreach priv in array array['INSERT', 'UPDATE', 'DELETE'] loop
    if has_table_privilege('authenticated', 'public.club_invites', priv) then
      raise exception 'authenticated has table-wide % on club_invites', priv;
    end if;
  end loop;
  if has_column_privilege('authenticated', 'public.club_invites', 'expires_at', 'INSERT') then
    raise exception 'expires_at must not be client-writable';
  end if;
  if not has_column_privilege('authenticated', 'public.club_invites', 'cancelled_at', 'UPDATE') then
    raise exception 'authenticated cannot cancel an invite';
  end if;
  if has_column_privilege('authenticated', 'public.club_invites', 'email', 'UPDATE')
     or has_column_privilege('authenticated', 'public.club_invites', 'accepted_at', 'UPDATE')
     or has_column_privilege('authenticated', 'public.club_invites', 'expires_at', 'UPDATE') then
    raise exception 'authenticated can update more than cancelled_at on club_invites';
  end if;

  -- club_positions: select and delete; insert and update only on named columns.
  if not has_table_privilege('authenticated', 'public.club_positions', 'SELECT')
     or not has_table_privilege('authenticated', 'public.club_positions', 'DELETE') then
    raise exception 'authenticated needs select and delete on club_positions';
  end if;
  foreach priv in array array['INSERT', 'UPDATE'] loop
    if has_table_privilege('authenticated', 'public.club_positions', priv) then
      raise exception 'authenticated has table-wide % on club_positions', priv;
    end if;
  end loop;
  if has_column_privilege('authenticated', 'public.club_positions', 'id', 'INSERT')
     or has_column_privilege('authenticated', 'public.club_positions', 'created_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.club_positions', 'updated_at', 'UPDATE') then
    raise exception 'id, created_at and updated_at must not be client-writable on club_positions';
  end if;
end $$;

do $$
declare
  club uuid := '00000000-0000-4000-9000-000000000001';
begin
  -- clubs.name is 1 to 60 characters.
  insert into public.clubs (id, name, created_by)
  values (club, 'Test Club', '00000000-0000-4000-8000-00000000000a');
  insert into public.clubs (name, created_by)
  values (repeat('x', 60), '00000000-0000-4000-8000-00000000000a');
  begin
    insert into public.clubs (name, created_by)
    values ('', '00000000-0000-4000-8000-00000000000a');
    raise exception 'an empty club name was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.clubs (name, created_by)
    values (repeat('x', 61), '00000000-0000-4000-8000-00000000000a');
    raise exception 'a 61-character club name was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.clubs (name, created_by)
    values ('No Profile', '00000000-0000-4000-8000-0000000000ee');
    raise exception 'a club for a missing profile was accepted';
  exception when foreign_key_violation then null;
  end;

  -- club_members: role is admin or member; one row per (club, user).
  insert into public.club_members (club_id, user_id, role)
  values (club, '00000000-0000-4000-8000-00000000000a', 'admin');
  begin
    insert into public.club_members (club_id, user_id, role)
    values (club, '00000000-0000-4000-8000-00000000000b', 'owner');
    raise exception 'role owner was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.club_members (club_id, user_id, role)
    values (club, '00000000-0000-4000-8000-00000000000a', 'member');
    raise exception 'a duplicate membership was accepted';
  exception when unique_violation then null;
  end;

  -- club_invites: exactly one of email or token_hash.
  insert into public.club_invites (club_id, email, created_by)
  values (club, 'x1@example.com', '00000000-0000-4000-8000-00000000000a');
  insert into public.club_invites (club_id, token_hash, created_by)
  values (club, 'hash-1', '00000000-0000-4000-8000-00000000000a');
  begin
    insert into public.club_invites (club_id, email, token_hash, created_by)
    values (club, 'x2@example.com', 'hash-2', '00000000-0000-4000-8000-00000000000a');
    raise exception 'an invite with both email and token hash was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.club_invites (club_id, created_by)
    values (club, '00000000-0000-4000-8000-00000000000a');
    raise exception 'an invite with neither email nor token hash was accepted';
  exception when check_violation then null;
  end;
  -- token_hash is unique.
  begin
    insert into public.club_invites (club_id, token_hash, created_by)
    values (club, 'hash-1', '00000000-0000-4000-8000-00000000000a');
    raise exception 'a duplicate token hash was accepted';
  exception when unique_violation then null;
  end;
  -- One pending email invite per club and address, whatever the case.
  begin
    insert into public.club_invites (club_id, email, created_by)
    values (club, 'X1@Example.com', '00000000-0000-4000-8000-00000000000a');
    raise exception 'a duplicate pending email invite was accepted';
  exception when unique_violation then null;
  end;
  -- Once the first is cancelled, a new one is fine; accepted ones don't block either.
  update public.club_invites set cancelled_at = now()
  where club_id = club and email = 'x1@example.com';
  insert into public.club_invites (club_id, email, created_by)
  values (club, 'x1@example.com', '00000000-0000-4000-8000-00000000000a');
  -- expires_at defaults to about 7 days from now.
  if not exists (select 1 from public.club_invites
                 where club_id = club and email = 'x1@example.com' and cancelled_at is null
                   and expires_at > now() + interval '6 days 23 hours'
                   and expires_at < now() + interval '7 days 1 hour') then
    raise exception 'expires_at should default to now() + 7 days';
  end if;

  -- club_positions: same constraints as positions, unique (club, ticker).
  insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
  values (club, 'AAPL', 1.5, 100, 'manual');
  begin
    insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
    values (club, 'AAPL', 2, 200, 'manual');
    raise exception 'a duplicate (club, ticker) was accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
    values (club, 'aapl2', 1, 0, 'manual');
    raise exception 'a lowercase ticker was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
    values (club, 'Q0', 0, 0, 'manual');
    raise exception 'quantity 0 was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
    values (club, 'C0', 1, -1, 'manual');
    raise exception 'a negative cost basis was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
    values (club, 'COVR', 1, 9007199254740992, 'manual');
    raise exception 'a cost basis above 2^53 - 1 was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
    values (club, 'PLD', 1, 0, 'plaid');
    raise exception 'source plaid was accepted';
  exception when check_violation then null;
  end;

  -- Deleting a club removes its members, invites and positions.
  delete from public.clubs where id = club;
  if exists (select 1 from public.club_members where club_id = club)
     or exists (select 1 from public.club_invites where club_id = club)
     or exists (select 1 from public.club_positions where club_id = club) then
    raise exception 'club children were not deleted with the club';
  end if;
end $$;

rollback to savepoint pair1;

-- 2. create_club makes the caller the club's admin, in one step.
savepoint pair2;

do $$
begin
  -- Execute is for signed-in users only.
  if has_function_privilege('anon', 'public.create_club(text)', 'execute')
     or has_function_privilege('public', 'public.create_club(text)', 'execute') then
    raise exception 'anon or public can execute create_club';
  end if;
  if not has_function_privilege('authenticated', 'public.create_club(text)', 'execute') then
    raise exception 'authenticated cannot execute create_club';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
declare
  club uuid;
begin
  club := public.create_club('Alpha Club');
  if club is null then
    raise exception 'create_club returned no id';
  end if;
  perform set_config('test.club', club::text, true);

  -- A bad name is rejected and leaves nothing behind.
  begin
    perform public.create_club('');
    raise exception 'an empty club name was accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.create_club(repeat('x', 61));
    raise exception 'a 61-character club name was accepted';
  exception when check_violation then null;
  end;
end $$;

reset role;

do $$
declare
  club uuid := current_setting('test.club')::uuid;
begin
  if not exists (select 1 from public.clubs
                 where id = club and name = 'Alpha Club'
                   and created_by = '00000000-0000-4000-8000-00000000000a') then
    raise exception 'create_club did not create the club for A';
  end if;
  if (select count(*) from public.club_members where club_id = club) <> 1
     or not exists (select 1 from public.club_members
                    where club_id = club and role = 'admin'
                      and user_id = '00000000-0000-4000-8000-00000000000a') then
    raise exception 'the creator is not the club''s only member, as admin';
  end if;
  if (select count(*) from public.clubs) <> 1 then
    raise exception 'a rejected create_club left a club behind';
  end if;
end $$;

-- Signed out: no way in.
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

do $$
begin
  begin
    perform public.create_club('Anon Club');
    raise exception 'anon created a club';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

rollback to savepoint pair2;

rollback;

-- Only reached if every check above passed. The SQL Editor shows the result
-- of the last statement, so this comes after the rollback.
select 'clubs RLS: all checks passed' as result;
