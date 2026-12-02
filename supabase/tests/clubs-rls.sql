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

-- 3. Members can read their club; non-members and anon see nothing.
-- Seed as postgres. These rows stay for the sections below.
--   club 1: admin A, member B, one position, a pending email invite and a link invite.
--   club 2: admin C only, so A and B are outsiders there and C is one in club 1.
insert into public.clubs (id, name, created_by)
values
  ('00000000-0000-4000-9000-000000000001', 'Seed Club', '00000000-0000-4000-8000-00000000000a'),
  ('00000000-0000-4000-9000-000000000002', 'Other Club', '00000000-0000-4000-8000-00000000000c');
insert into public.club_members (club_id, user_id, role)
values
  ('00000000-0000-4000-9000-000000000001', '00000000-0000-4000-8000-00000000000a', 'admin'),
  ('00000000-0000-4000-9000-000000000001', '00000000-0000-4000-8000-00000000000b', 'member'),
  ('00000000-0000-4000-9000-000000000002', '00000000-0000-4000-8000-00000000000c', 'admin');
insert into public.club_positions (id, club_id, ticker, quantity, cost_basis_cents, source)
values
  ('00000000-0000-4000-a000-000000000001', '00000000-0000-4000-9000-000000000001', 'AAPL', 1, 100, 'manual');
insert into public.club_invites (id, club_id, email, token_hash, created_by)
values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-9000-000000000001',
   'someone@example.com', null, '00000000-0000-4000-8000-00000000000a'),
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-9000-000000000001',
   null, 'seed-hash', '00000000-0000-4000-8000-00000000000a');

-- The helpers are for signed-in users only.
do $$
begin
  if has_function_privilege('anon', 'public.is_club_member(uuid)', 'execute')
     or has_function_privilege('public', 'public.is_club_member(uuid)', 'execute')
     or has_function_privilege('anon', 'public.is_club_admin(uuid)', 'execute')
     or has_function_privilege('public', 'public.is_club_admin(uuid)', 'execute') then
    raise exception 'anon or public can execute a club helper';
  end if;
end $$;

-- A, the admin of club 1: sees all of club 1 and nothing of club 2.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
begin
  if (select count(*) from public.clubs) <> 1
     or not exists (select 1 from public.clubs where id = '00000000-0000-4000-9000-000000000001') then
    raise exception 'A should see exactly club 1';
  end if;
  if (select count(*) from public.club_members) <> 2 then
    raise exception 'A should see the 2 members of club 1';
  end if;
  if (select count(*) from public.club_positions) <> 1 then
    raise exception 'A should see the 1 position of club 1';
  end if;
  if (select count(*) from public.club_invites) <> 2 then
    raise exception 'the admin should see the 2 invites of club 1';
  end if;
end $$;

-- B, a plain member of club 1: reads the club, its members and positions.
-- Invites are for the admin only.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000b", "email": "rls-clubs-b@example.com", "role": "authenticated"}', true);

do $$
begin
  if (select count(*) from public.clubs) <> 1 then
    raise exception 'B should see exactly club 1';
  end if;
  if (select count(*) from public.club_members) <> 2 then
    raise exception 'B should see the 2 members of club 1';
  end if;
  if (select count(*) from public.club_positions) <> 1 then
    raise exception 'B should see the 1 position of club 1';
  end if;
  if (select count(*) from public.club_invites) <> 0 then
    raise exception 'a plain member should not see invites';
  end if;
end $$;

-- C, the admin of club 2 and an outsider to club 1: sees only club 2.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000c", "email": "rls-clubs-c@example.com", "role": "authenticated"}', true);

do $$
begin
  if exists (select 1 from public.clubs where id = '00000000-0000-4000-9000-000000000001') then
    raise exception 'an outsider saw club 1';
  end if;
  if (select count(*) from public.clubs) <> 1 then
    raise exception 'C should see only their own club';
  end if;
  if exists (select 1 from public.club_members where club_id = '00000000-0000-4000-9000-000000000001') then
    raise exception 'an outsider saw the members of club 1';
  end if;
  if exists (select 1 from public.club_positions where club_id = '00000000-0000-4000-9000-000000000001') then
    raise exception 'an outsider saw the positions of club 1';
  end if;
  if exists (select 1 from public.club_invites where club_id = '00000000-0000-4000-9000-000000000001') then
    raise exception 'an outsider saw the invites of club 1';
  end if;
end $$;

-- D, in no club at all: sees nothing anywhere.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000d", "email": "rls-clubs-d@example.com", "role": "authenticated"}', true);

do $$
begin
  if (select count(*) from public.clubs) <> 0
     or (select count(*) from public.club_members) <> 0
     or (select count(*) from public.club_positions) <> 0
     or (select count(*) from public.club_invites) <> 0 then
    raise exception 'a user in no club saw club data';
  end if;
end $$;

-- Signed out: no access at all.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

do $$
declare
  t text;
  n integer;
begin
  foreach t in array array['clubs', 'club_members', 'club_positions', 'club_invites'] loop
    begin
      execute format('select count(*) from public.%I', t) into n;
      raise exception 'anon could read %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

reset role;

-- 4. Only the admin can insert or cancel invites, and the constraints hold.
savepoint pair4;

-- A, the admin.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  insert into public.club_invites (club_id, email, created_by)
  values ('00000000-0000-4000-9000-000000000001', 'new-a@example.com',
          '00000000-0000-4000-8000-00000000000a');
  insert into public.club_invites (club_id, token_hash, created_by)
  values ('00000000-0000-4000-9000-000000000001', 'new-a-hash',
          '00000000-0000-4000-8000-00000000000a');

  -- Not on behalf of someone else.
  begin
    insert into public.club_invites (club_id, email, created_by)
    values ('00000000-0000-4000-9000-000000000001', 'forged@example.com',
            '00000000-0000-4000-8000-00000000000b');
    raise exception 'A inserted an invite in B''s name';
  exception when insufficient_privilege then null;
  end;
  -- Not into a club A doesn't run.
  begin
    insert into public.club_invites (club_id, email, created_by)
    values ('00000000-0000-4000-9000-000000000002', 'elsewhere@example.com',
            '00000000-0000-4000-8000-00000000000a');
    raise exception 'A invited someone to club 2';
  exception when insufficient_privilege then null;
  end;
  -- expires_at and the accepted_* columns are not client-writable.
  begin
    insert into public.club_invites (club_id, email, created_by, expires_at)
    values ('00000000-0000-4000-9000-000000000001', 'long@example.com',
            '00000000-0000-4000-8000-00000000000a', now() + interval '1 year');
    raise exception 'A set expires_at on insert';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.club_invites (club_id, email, created_by, accepted_at)
    values ('00000000-0000-4000-9000-000000000001', 'used@example.com',
            '00000000-0000-4000-8000-00000000000a', now());
    raise exception 'A set accepted_at on insert';
  exception when insufficient_privilege then null;
  end;
  -- Exactly one of email or token hash.
  begin
    insert into public.club_invites (club_id, email, token_hash, created_by)
    values ('00000000-0000-4000-9000-000000000001', 'both@example.com', 'both-hash',
            '00000000-0000-4000-8000-00000000000a');
    raise exception 'an invite with both email and token hash was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.club_invites (club_id, created_by)
    values ('00000000-0000-4000-9000-000000000001', '00000000-0000-4000-8000-00000000000a');
    raise exception 'an invite with neither email nor token hash was accepted';
  exception when check_violation then null;
  end;

  -- Cancelling: the admin can set cancelled_at, and nothing else.
  update public.club_invites set cancelled_at = now()
  where id = '00000000-0000-4000-b000-000000000001';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'the admin could not cancel an invite';
  end if;
  begin
    update public.club_invites set expires_at = now() + interval '1 year'
    where id = '00000000-0000-4000-b000-000000000002';
    raise exception 'the admin extended an invite';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.club_invites set email = 'changed@example.com'
    where id = '00000000-0000-4000-b000-000000000001';
    raise exception 'the admin changed an invite email';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.club_invites set accepted_at = now()
    where id = '00000000-0000-4000-b000-000000000002';
    raise exception 'the admin marked an invite accepted';
  exception when insufficient_privilege then null;
  end;
  -- Invites can't be deleted from the client (history is kept).
  begin
    delete from public.club_invites where id = '00000000-0000-4000-b000-000000000002';
    raise exception 'the admin deleted an invite';
  exception when insufficient_privilege then null;
  end;
end $$;

-- B, a plain member: can't invite or cancel.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000b", "email": "rls-clubs-b@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  begin
    insert into public.club_invites (club_id, email, created_by)
    values ('00000000-0000-4000-9000-000000000001', 'by-b@example.com',
            '00000000-0000-4000-8000-00000000000b');
    raise exception 'a plain member created an invite';
  exception when insufficient_privilege then null;
  end;
  update public.club_invites set cancelled_at = now()
  where id = '00000000-0000-4000-b000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'a plain member cancelled an invite';
  end if;
end $$;

-- C, an outsider: can't invite to club 1 or cancel its invites.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000c", "email": "rls-clubs-c@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  begin
    insert into public.club_invites (club_id, email, created_by)
    values ('00000000-0000-4000-9000-000000000001', 'by-c@example.com',
            '00000000-0000-4000-8000-00000000000c');
    raise exception 'an outsider created an invite';
  exception when insufficient_privilege then null;
  end;
  update public.club_invites set cancelled_at = now()
  where id = '00000000-0000-4000-b000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'an outsider cancelled an invite';
  end if;
end $$;

reset role;

-- The seed link invite is untouched.
do $$
begin
  if not exists (select 1 from public.club_invites
                 where id = '00000000-0000-4000-b000-000000000002' and cancelled_at is null) then
    raise exception 'the seed link invite was changed';
  end if;
end $$;

rollback to savepoint pair4;

-- 5. Accepting an email invite: success, wrong email, unconfirmed email,
-- expired, cancelled. Each case starts from the seed.
do $$
begin
  if has_function_privilege('anon', 'public.accept_email_invite(uuid)', 'execute')
     or has_function_privilege('public', 'public.accept_email_invite(uuid)', 'execute') then
    raise exception 'anon or public can execute accept_email_invite';
  end if;
  if not has_function_privilege('authenticated', 'public.accept_email_invite(uuid)', 'execute') then
    raise exception 'authenticated cannot execute accept_email_invite';
  end if;
end $$;

-- 5a. Success. The invitee can see their own pending invite first (matched
-- on email, case-insensitively), but not other people's.
savepoint pair5a;
insert into public.club_invites (id, club_id, email, created_by)
values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-9000-000000000001',
        'RLS-Clubs-C@Example.com', '00000000-0000-4000-8000-00000000000a');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000c", "email": "rls-clubs-c@example.com", "role": "authenticated"}', true);

do $$
declare
  club uuid;
begin
  if (select count(*) from public.club_invites
      where club_id = '00000000-0000-4000-9000-000000000001') <> 1
     or not exists (select 1 from public.club_invites
                    where id = '00000000-0000-4000-b000-000000000011') then
    raise exception 'the invitee should see exactly their own pending invite';
  end if;
  club := public.accept_email_invite('00000000-0000-4000-b000-000000000011');
  if club <> '00000000-0000-4000-9000-000000000001' then
    raise exception 'accept_email_invite returned the wrong club';
  end if;
  if not exists (select 1 from public.club_members
                 where club_id = club and user_id = '00000000-0000-4000-8000-00000000000c'
                   and role = 'member') then
    raise exception 'the invitee is not a member after accepting';
  end if;
end $$;

reset role;

do $$
begin
  if not exists (select 1 from public.club_invites
                 where id = '00000000-0000-4000-b000-000000000011'
                   and accepted_by = '00000000-0000-4000-8000-00000000000c'
                   and accepted_at is not null) then
    raise exception 'the invite was not marked accepted';
  end if;
end $$;

rollback to savepoint pair5a;

-- 5b. The wrong signed-in user (B) can't see or accept an invite meant for
-- someone else, and an unknown id gets the same error.
savepoint pair5b;
insert into public.club_invites (id, club_id, email, created_by)
values ('00000000-0000-4000-b000-000000000012', '00000000-0000-4000-9000-000000000002',
        'rls-clubs-d@example.com', '00000000-0000-4000-8000-00000000000c');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000b", "email": "rls-clubs-b@example.com", "role": "authenticated"}', true);

do $$
begin
  if exists (select 1 from public.club_invites
             where id = '00000000-0000-4000-b000-000000000012') then
    raise exception 'B saw an invite meant for someone else';
  end if;
  begin
    perform public.accept_email_invite('00000000-0000-4000-b000-000000000012');
    raise exception 'B accepted an invite for another email';
  exception when raise_exception then
    if sqlerrm <> 'invalid or expired invite' then raise; end if;
  end;
  begin
    perform public.accept_email_invite('00000000-0000-4000-b000-0000000000ff');
    raise exception 'an unknown invite was accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid or expired invite' then raise; end if;
  end;
end $$;

reset role;
rollback to savepoint pair5b;

-- 5c. An unconfirmed email can't claim an invite, even when it matches.
savepoint pair5c;
insert into public.club_invites (id, club_id, email, created_by)
values ('00000000-0000-4000-b000-000000000013', '00000000-0000-4000-9000-000000000001',
        'rls-clubs-d@example.com', '00000000-0000-4000-8000-00000000000a');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000d", "email": "rls-clubs-d@example.com", "role": "authenticated"}', true);

do $$
begin
  begin
    perform public.accept_email_invite('00000000-0000-4000-b000-000000000013');
    raise exception 'an unconfirmed email accepted an invite';
  exception when raise_exception then
    if sqlerrm <> 'invalid or expired invite' then raise; end if;
  end;
end $$;

reset role;

do $$
begin
  if exists (select 1 from public.club_members
             where user_id = '00000000-0000-4000-8000-00000000000d') then
    raise exception 'an unconfirmed email became a member';
  end if;
end $$;

rollback to savepoint pair5c;

-- 5d. An expired invite can't be accepted.
savepoint pair5d;
insert into public.club_invites (id, club_id, email, created_by)
values ('00000000-0000-4000-b000-000000000014', '00000000-0000-4000-9000-000000000001',
        'rls-clubs-c@example.com', '00000000-0000-4000-8000-00000000000a');
update public.club_invites set expires_at = now() - interval '1 second'
where id = '00000000-0000-4000-b000-000000000014';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000c", "email": "rls-clubs-c@example.com", "role": "authenticated"}', true);

do $$
begin
  begin
    perform public.accept_email_invite('00000000-0000-4000-b000-000000000014');
    raise exception 'an expired invite was accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid or expired invite' then raise; end if;
  end;
end $$;

reset role;
rollback to savepoint pair5d;

-- 5e. A cancelled invite can't be accepted.
savepoint pair5e;
insert into public.club_invites (id, club_id, email, created_by, cancelled_at)
values ('00000000-0000-4000-b000-000000000015', '00000000-0000-4000-9000-000000000001',
        'rls-clubs-c@example.com', '00000000-0000-4000-8000-00000000000a', now());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000c", "email": "rls-clubs-c@example.com", "role": "authenticated"}', true);

do $$
begin
  begin
    perform public.accept_email_invite('00000000-0000-4000-b000-000000000015');
    raise exception 'a cancelled invite was accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid or expired invite' then raise; end if;
  end;
end $$;

reset role;
rollback to savepoint pair5e;

-- 6. Accepting a link invite: success, single-use, replay by the same user is
-- a no-op, and only the hash is ever stored or sent.
do $$
begin
  if has_function_privilege('anon', 'public.accept_link_invite(text)', 'execute')
     or has_function_privilege('public', 'public.accept_link_invite(text)', 'execute') then
    raise exception 'anon or public can execute accept_link_invite';
  end if;
  if not has_function_privilege('authenticated', 'public.accept_link_invite(text)', 'execute') then
    raise exception 'authenticated cannot execute accept_link_invite';
  end if;
  -- The database has no column that could hold a raw token.
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'club_invites'
               and column_name = 'token') then
    raise exception 'club_invites has a raw token column';
  end if;
end $$;

-- 6a. Success, then single use, then a replay by the same user.
savepoint pair6a;
insert into public.club_invites (id, club_id, token_hash, created_by)
values ('00000000-0000-4000-b000-000000000021', '00000000-0000-4000-9000-000000000002',
        'link-hash-21', '00000000-0000-4000-8000-00000000000c');

-- A accepts: becomes a member of club 2.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
declare
  club uuid;
begin
  club := public.accept_link_invite('link-hash-21');
  if club <> '00000000-0000-4000-9000-000000000002' then
    raise exception 'accept_link_invite returned the wrong club';
  end if;
  if not exists (select 1 from public.club_members
                 where club_id = club and user_id = '00000000-0000-4000-8000-00000000000a'
                   and role = 'member') then
    raise exception 'the link invitee is not a member after accepting';
  end if;

  -- Replay by the same user: a no-op that returns the club.
  if public.accept_link_invite('link-hash-21') <> club then
    raise exception 'a replay by the same user should return the club';
  end if;
end $$;

reset role;

do $$
begin
  if (select count(*) from public.club_members
      where club_id = '00000000-0000-4000-9000-000000000002'
        and user_id = '00000000-0000-4000-8000-00000000000a') <> 1 then
    raise exception 'a replay changed the membership';
  end if;
  if not exists (select 1 from public.club_invites
                 where id = '00000000-0000-4000-b000-000000000021'
                   and accepted_by = '00000000-0000-4000-8000-00000000000a'
                   and accepted_at is not null) then
    raise exception 'the link invite was not marked accepted by A';
  end if;
end $$;

-- B tries the same, now used link: refused, with the generic error.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000b", "email": "rls-clubs-b@example.com", "role": "authenticated"}', true);

do $$
begin
  begin
    perform public.accept_link_invite('link-hash-21');
    raise exception 'a used link invite was accepted by someone else';
  exception when raise_exception then
    if sqlerrm <> 'invalid or expired invite' then raise; end if;
  end;
  -- A hash that matches nothing gets the same error.
  begin
    perform public.accept_link_invite('no-such-hash');
    raise exception 'an unknown link hash was accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid or expired invite' then raise; end if;
  end;
end $$;

reset role;

do $$
begin
  if exists (select 1 from public.club_members
             where club_id = '00000000-0000-4000-9000-000000000002'
               and user_id = '00000000-0000-4000-8000-00000000000b') then
    raise exception 'B joined through a used link';
  end if;
end $$;

rollback to savepoint pair6a;

-- 6b. Expired and cancelled link invites fail.
savepoint pair6b;
insert into public.club_invites (club_id, token_hash, created_by, cancelled_at)
values ('00000000-0000-4000-9000-000000000002', 'link-hash-cancelled',
        '00000000-0000-4000-8000-00000000000c', now());
insert into public.club_invites (club_id, token_hash, created_by)
values ('00000000-0000-4000-9000-000000000002', 'link-hash-expired',
        '00000000-0000-4000-8000-00000000000c');
update public.club_invites set expires_at = now() - interval '1 second'
where token_hash = 'link-hash-expired';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
begin
  begin
    perform public.accept_link_invite('link-hash-cancelled');
    raise exception 'a cancelled link invite was accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid or expired invite' then raise; end if;
  end;
  begin
    perform public.accept_link_invite('link-hash-expired');
    raise exception 'an expired link invite was accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid or expired invite' then raise; end if;
  end;
end $$;

reset role;
rollback to savepoint pair6b;

-- 7. Accepting while already a member is a no-op and doesn't consume the
-- invite (email and link).
savepoint pair7;
insert into public.club_invites (id, club_id, email, created_by)
values ('00000000-0000-4000-b000-000000000031', '00000000-0000-4000-9000-000000000001',
        'rls-clubs-b@example.com', '00000000-0000-4000-8000-00000000000a');

-- B is already a member of club 1. The seed link invite ('seed-hash') is for club 1 too.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000b", "email": "rls-clubs-b@example.com", "role": "authenticated"}', true);

do $$
declare
  club uuid := '00000000-0000-4000-9000-000000000001';
begin
  if public.accept_email_invite('00000000-0000-4000-b000-000000000031') <> club then
    raise exception 'accepting an email invite as a member should return the club';
  end if;
  if public.accept_link_invite('seed-hash') <> club then
    raise exception 'accepting a link invite as a member should return the club';
  end if;
end $$;

reset role;

do $$
begin
  if (select count(*) from public.club_members
      where club_id = '00000000-0000-4000-9000-000000000001'
        and user_id = '00000000-0000-4000-8000-00000000000b') <> 1
     or (select role from public.club_members
         where club_id = '00000000-0000-4000-9000-000000000001'
           and user_id = '00000000-0000-4000-8000-00000000000b') <> 'member' then
    raise exception 'the existing membership changed';
  end if;
  if exists (select 1 from public.club_invites
             where id in ('00000000-0000-4000-b000-000000000031',
                          '00000000-0000-4000-b000-000000000002')
               and (accepted_at is not null or accepted_by is not null)) then
    raise exception 'a member accepting consumed the invite';
  end if;
end $$;

-- An admin accepting an invite to their own club doesn't get demoted.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
begin
  perform public.accept_link_invite('seed-hash');
end $$;

reset role;

do $$
begin
  if (select role from public.club_members
      where club_id = '00000000-0000-4000-9000-000000000001'
        and user_id = '00000000-0000-4000-8000-00000000000a') <> 'admin' then
    raise exception 'the admin was demoted by accepting an invite';
  end if;
end $$;

rollback to savepoint pair7;

-- 8. Only the admin can remove members, and a member can leave.
savepoint pair8;

-- C, an outsider to club 1: removes nothing.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000c", "email": "rls-clubs-c@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  delete from public.club_members
  where club_id = '00000000-0000-4000-9000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'an outsider removed members of club 1';
  end if;
end $$;

-- B, a plain member: can't remove the admin, can leave.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000b", "email": "rls-clubs-b@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  delete from public.club_members
  where club_id = '00000000-0000-4000-9000-000000000001'
    and user_id = '00000000-0000-4000-8000-00000000000a';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'a plain member removed the admin';
  end if;
  delete from public.club_members
  where club_id = '00000000-0000-4000-9000-000000000001'
    and user_id = '00000000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'a member could not leave the club';
  end if;
  -- After leaving, B sees nothing of club 1.
  if exists (select 1 from public.clubs where id = '00000000-0000-4000-9000-000000000001') then
    raise exception 'B still sees club 1 after leaving';
  end if;
end $$;

reset role;
rollback to savepoint pair8;

-- A, the admin: removes B. Members can't be added or promoted from the client.
savepoint pair8b;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  delete from public.club_members
  where club_id = '00000000-0000-4000-9000-000000000001'
    and user_id = '00000000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'the admin could not remove a member';
  end if;
  -- Not from another club: A has no say in club 2.
  delete from public.club_members
  where club_id = '00000000-0000-4000-9000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'A removed a member of club 2';
  end if;
  -- No direct inserts or updates of membership.
  begin
    insert into public.club_members (club_id, user_id, role)
    values ('00000000-0000-4000-9000-000000000001', '00000000-0000-4000-8000-00000000000c', 'admin');
    raise exception 'the admin inserted a member directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.club_members set role = 'admin'
    where club_id = '00000000-0000-4000-9000-000000000001'
      and user_id = '00000000-0000-4000-8000-00000000000b';
    raise exception 'the admin updated a role directly';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
rollback to savepoint pair8b;

-- 9. The last admin can't leave or be removed or demoted; deleting a club or
-- a user still works.
savepoint pair9;

-- A is club 1's only admin: leaving is refused.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
begin
  begin
    delete from public.club_members
    where club_id = '00000000-0000-4000-9000-000000000001'
      and user_id = '00000000-0000-4000-8000-00000000000a';
    raise exception 'the last admin left the club';
  exception when raise_exception then
    if sqlerrm <> 'a club must keep at least one admin' then raise; end if;
  end;
end $$;

reset role;

-- Demoting the last admin is refused too (as postgres, since clients have no
-- update grant).
do $$
begin
  begin
    update public.club_members set role = 'member'
    where club_id = '00000000-0000-4000-9000-000000000001'
      and user_id = '00000000-0000-4000-8000-00000000000a';
    raise exception 'the last admin was demoted';
  exception when raise_exception then
    if sqlerrm <> 'a club must keep at least one admin' then raise; end if;
  end;
  if (select count(*) from public.club_members
      where club_id = '00000000-0000-4000-9000-000000000001' and role = 'admin') <> 1 then
    raise exception 'club 1 lost its admin';
  end if;
end $$;

-- With a second admin, the first may leave.
update public.club_members set role = 'admin'
where club_id = '00000000-0000-4000-9000-000000000001'
  and user_id = '00000000-0000-4000-8000-00000000000b';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  delete from public.club_members
  where club_id = '00000000-0000-4000-9000-000000000001'
    and user_id = '00000000-0000-4000-8000-00000000000a';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'an admin could not leave when another admin remained';
  end if;
end $$;

reset role;

-- B is now the last admin, and is protected in turn.
do $$
begin
  begin
    delete from public.club_members
    where club_id = '00000000-0000-4000-9000-000000000001'
      and user_id = '00000000-0000-4000-8000-00000000000b';
    raise exception 'the new last admin was removed';
  exception when raise_exception then
    if sqlerrm <> 'a club must keep at least one admin' then raise; end if;
  end;
end $$;

rollback to savepoint pair9;

-- Deleting the club itself works, and removes the admin's row with it.
savepoint pair9b;
do $$
begin
  delete from public.clubs where id = '00000000-0000-4000-9000-000000000001';
  if exists (select 1 from public.club_members
             where club_id = '00000000-0000-4000-9000-000000000001') then
    raise exception 'members survived the deletion of their club';
  end if;
end $$;
rollback to savepoint pair9b;

-- Deleting the admin's user cascades through profiles without tripping the rule.
savepoint pair9c;
do $$
begin
  delete from auth.users where id = '00000000-0000-4000-8000-00000000000a';
  if exists (select 1 from public.clubs where created_by = '00000000-0000-4000-8000-00000000000a')
     or exists (select 1 from public.club_members
                where user_id = '00000000-0000-4000-8000-00000000000a') then
    raise exception 'deleting a user left club rows behind';
  end if;
end $$;
rollback to savepoint pair9c;

-- 10. list_club_members works for members only (profiles RLS is own-row only,
-- so this is how a member sees the other members' names).
savepoint pair10;
update public.profiles set display_name = 'Alice'
where id = '00000000-0000-4000-8000-00000000000a';
update public.profiles set display_name = 'Bob'
where id = '00000000-0000-4000-8000-00000000000b';

do $$
begin
  if has_function_privilege('anon', 'public.list_club_members(uuid)', 'execute')
     or has_function_privilege('public', 'public.list_club_members(uuid)', 'execute') then
    raise exception 'anon or public can execute list_club_members';
  end if;
  if not has_function_privilege('authenticated', 'public.list_club_members(uuid)', 'execute') then
    raise exception 'authenticated cannot execute list_club_members';
  end if;
end $$;

-- B, a plain member, sees both members with their names and roles.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000b", "email": "rls-clubs-b@example.com", "role": "authenticated"}', true);

do $$
begin
  if (select count(*) from public.list_club_members('00000000-0000-4000-9000-000000000001')) <> 2 then
    raise exception 'a member should see the 2 members of their club';
  end if;
  if not exists (select 1 from public.list_club_members('00000000-0000-4000-9000-000000000001')
                 where user_id = '00000000-0000-4000-8000-00000000000a'
                   and display_name = 'Alice' and role = 'admin' and joined_at is not null)
     or not exists (select 1 from public.list_club_members('00000000-0000-4000-9000-000000000001')
                    where user_id = '00000000-0000-4000-8000-00000000000b'
                      and display_name = 'Bob' and role = 'member') then
    raise exception 'list_club_members returned the wrong names or roles';
  end if;
  -- Nothing for a club B isn't in.
  if exists (select 1 from public.list_club_members('00000000-0000-4000-9000-000000000002')) then
    raise exception 'a member listed another club''s members';
  end if;
end $$;

-- C, an outsider to club 1: gets nothing.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000c", "email": "rls-clubs-c@example.com", "role": "authenticated"}', true);

do $$
begin
  if exists (select 1 from public.list_club_members('00000000-0000-4000-9000-000000000001')) then
    raise exception 'an outsider listed the members of club 1';
  end if;
  if exists (select 1 from public.list_club_members('00000000-0000-4000-9000-0000000000ee')) then
    raise exception 'an unknown club returned members';
  end if;
end $$;

reset role;
rollback to savepoint pair10;

-- 11. club_positions: members read, only the admin writes, non-members see
-- and change nothing. (Reads are covered in section 3.)
savepoint pair11;

-- A, the admin: inserts, updates, upserts and deletes in club 1 only.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "email": "rls-clubs-a@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-9000-000000000001', 'MSFT', 2.5, 500, 'manual');
  update public.club_positions set quantity = 3
  where club_id = '00000000-0000-4000-9000-000000000001' and ticker = 'MSFT';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'the admin could not update a club position';
  end if;
  -- Upsert, the way PostgREST sends it.
  insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-9000-000000000001', 'AAPL', 9, 900, 'csv')
  on conflict (club_id, ticker) do update
    set club_id = excluded.club_id,
        ticker = excluded.ticker,
        quantity = excluded.quantity,
        cost_basis_cents = excluded.cost_basis_cents,
        source = excluded.source;
  if not exists (select 1 from public.club_positions
                 where club_id = '00000000-0000-4000-9000-000000000001' and ticker = 'AAPL'
                   and quantity = 9 and cost_basis_cents = 900 and source = 'csv') then
    raise exception 'the admin upsert did not replace the position';
  end if;

  -- Not into a club A doesn't run, and a row can't be handed to one.
  begin
    insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-9000-000000000002', 'MSFT', 1, 100, 'manual');
    raise exception 'A inserted a position into club 2';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.club_positions set club_id = '00000000-0000-4000-9000-000000000002'
    where id = '00000000-0000-4000-a000-000000000001';
    raise exception 'A moved a position to club 2';
  exception when insufficient_privilege then null;
  end;
  -- id, created_at and updated_at are not client-writable.
  begin
    insert into public.club_positions (id, club_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-a000-0000000000ee', '00000000-0000-4000-9000-000000000001',
            'IDX', 1, 100, 'manual');
    raise exception 'A inserted a position with an explicit id';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.club_positions set updated_at = now()
    where id = '00000000-0000-4000-a000-000000000001';
    raise exception 'A changed updated_at';
  exception when insufficient_privilege then null;
  end;

  delete from public.club_positions
  where club_id = '00000000-0000-4000-9000-000000000001' and ticker = 'MSFT';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'the admin could not delete a club position';
  end if;
end $$;

-- B, a plain member: reads, but can't write.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000b", "email": "rls-clubs-b@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  if (select count(*) from public.club_positions) <> 1 then
    raise exception 'a member should read the club position';
  end if;
  begin
    insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-9000-000000000001', 'GOOG', 1, 100, 'manual');
    raise exception 'a plain member inserted a club position';
  exception when insufficient_privilege then null;
  end;
  update public.club_positions set quantity = 99
  where id = '00000000-0000-4000-a000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'a plain member updated a club position';
  end if;
  delete from public.club_positions where id = '00000000-0000-4000-a000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'a plain member deleted a club position';
  end if;
end $$;

-- C, an outsider to club 1: sees nothing and changes nothing.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000c", "email": "rls-clubs-c@example.com", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  if (select count(*) from public.club_positions) <> 0 then
    raise exception 'an outsider saw club positions';
  end if;
  begin
    insert into public.club_positions (club_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-9000-000000000001', 'GOOG', 1, 100, 'manual');
    raise exception 'an outsider inserted a club position';
  exception when insufficient_privilege then null;
  end;
  update public.club_positions set quantity = 99
  where id = '00000000-0000-4000-a000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'an outsider updated a club position';
  end if;
  delete from public.club_positions where id = '00000000-0000-4000-a000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'an outsider deleted a club position';
  end if;
end $$;

reset role;

-- The seed row is untouched by B and C. They ran after A, so it still holds
-- the values A's upsert left: quantity 9, cost_basis_cents 900, source 'csv'.
do $$
begin
  if not exists (select 1 from public.club_positions
                 where id = '00000000-0000-4000-a000-000000000001'
                   and ticker = 'AAPL' and quantity = 9 and cost_basis_cents = 900
                   and source = 'csv') then
    raise exception 'the seed club position was changed by a non-admin';
  end if;
end $$;

rollback to savepoint pair11;

rollback;

-- Only reached if every check above passed. The SQL Editor shows the result
-- of the last statement, so this comes after the rollback.
select 'clubs RLS: all checks passed' as result;
