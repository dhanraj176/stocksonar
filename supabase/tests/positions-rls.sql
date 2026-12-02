-- Constraints, RLS and grants test for public.positions.
--
-- Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It runs in one transaction and ends with ROLLBACK, so it leaves nothing
-- behind. Any failed check raises an exception and stops the script with an
-- error naming the check. If there is no error, every check passed, and the
-- result shown is the final row "positions RLS: all checks passed".

begin;

-- Setup, as postgres: three auth users. The sign-up trigger creates a profile
-- for each. A and B are the two users the RLS checks use; C is deleted to test
-- the cascade.
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-00000000000a', 'authenticated', 'authenticated', 'rls-test-a@example.com'),
  ('00000000-0000-4000-8000-00000000000b', 'authenticated', 'authenticated', 'rls-test-b@example.com'),
  ('00000000-0000-4000-8000-00000000000c', 'authenticated', 'authenticated', 'rls-test-c@example.com');

-- 1. Columns, types and constraints (as postgres). Rows made here are rolled
-- back to the savepoint so later sections start with an empty table.
savepoint pair1;

do $$
declare
  n integer;
begin
  -- Column types.
  if (select numeric_precision || ',' || numeric_scale from information_schema.columns
      where table_schema = 'public' and table_name = 'positions' and column_name = 'quantity')
     is distinct from '18,6' then
    raise exception 'quantity should be numeric(18,6)';
  end if;
  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'positions' and column_name = 'cost_basis_cents')
     is distinct from 'bigint' then
    raise exception 'cost_basis_cents should be bigint';
  end if;
  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'positions' and column_name = 'source')
     is distinct from 'text' then
    raise exception 'source should be text';
  end if;
  if (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'positions'
        and column_name in ('created_at', 'updated_at')
        and data_type = 'timestamp with time zone') <> 2 then
    raise exception 'created_at and updated_at should be timestamptz';
  end if;

  -- source: four allowed values, no default, never null.
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000a', 'S1', 1, 0, 'csv'),
         ('00000000-0000-4000-8000-00000000000a', 'S2', 1, 0, 'screenshot'),
         ('00000000-0000-4000-8000-00000000000a', 'S3', 1, 0, 'manual'),
         ('00000000-0000-4000-8000-00000000000a', 'S4', 1, 0, 'brokerage');
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'S5', 1, 0, 'plaid');
    raise exception 'source plaid was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'S5', 1, 0, null);
    raise exception 'null source was accepted';
  exception when not_null_violation then null;
  end;
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents)
    values ('00000000-0000-4000-8000-00000000000a', 'S5', 1, 0);
    raise exception 'a missing source was accepted (there must be no default)';
  exception when not_null_violation then null;
  end;

  -- ticker: uppercase letters, digits, dot and dash; starts with a letter; 1 to 10 characters.
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000a', 'A', 1, 0, 'manual'),
         ('00000000-0000-4000-8000-00000000000a', 'BRK.B', 1, 0, 'manual');
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'brk.b', 1, 0, 'manual');
    raise exception 'lowercase ticker was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', '1ABC', 1, 0, 'manual');
    raise exception 'ticker starting with a digit was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'ABCDEFGHIJK', 1, 0, 'manual');
    raise exception '11-character ticker was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', '', 1, 0, 'manual');
    raise exception 'empty ticker was accepted';
  exception when check_violation then null;
  end;

  -- quantity: strictly positive; the type rounds a 7th decimal away.
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'Q0', 0, 0, 'manual');
    raise exception 'quantity 0 was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'Q0', -1, 0, 'manual');
    raise exception 'negative quantity was accepted';
  exception when check_violation then null;
  end;
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000a', 'Q1', 0.123456, 0, 'manual'),
         ('00000000-0000-4000-8000-00000000000a', 'Q2', 0.1234567, 0, 'manual');
  if (select quantity from public.positions
      where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'Q2') <> 0.123457 then
    raise exception 'a 7th decimal should be rounded away by numeric(18,6)';
  end if;

  -- cost_basis_cents: zero is fine, negative is not.
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'C0', 1, -1, 'manual');
    raise exception 'negative cost basis was accepted';
  exception when check_violation then null;
  end;
  -- ... and it must stay a safe integer (2^53 - 1), so a direct write cannot
  -- create a row the zod schema rejects.
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000a', 'CMAX', 1, 9007199254740991, 'manual');
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'COVR', 1, 9007199254740992, 'manual');
    raise exception 'a cost basis above 2^53 - 1 was accepted';
  exception when check_violation then null;
  end;

  -- user_id must reference a profile.
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-0000000000ee', 'FK', 1, 0, 'manual');
    raise exception 'a position for a missing profile was accepted';
  exception when foreign_key_violation then null;
  end;

  -- Deleting the auth user removes their positions (auth.users -> profiles -> positions).
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000c', 'GONE', 1, 0, 'manual');
  delete from auth.users where id = '00000000-0000-4000-8000-00000000000c';
  select count(*) into n from public.positions
  where user_id = '00000000-0000-4000-8000-00000000000c';
  if n <> 0 then
    raise exception 'positions were not deleted with the auth user';
  end if;

  -- updated_at moves on update; created_at does not. now() is constant inside
  -- a transaction, so seed an old timestamp (inserts don't fire the trigger).
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source, created_at, updated_at)
  values ('00000000-0000-4000-8000-00000000000a', 'UPD', 1, 0, 'manual',
          '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z');
  update public.positions set quantity = 2
  where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'UPD';
  if (select updated_at from public.positions
      where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'UPD')
     <= '2000-01-01T00:00:00Z' then
    raise exception 'updated_at was not bumped by the update';
  end if;
  if (select created_at from public.positions
      where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'UPD')
     <> '2000-01-01T00:00:00Z' then
    raise exception 'created_at changed on update';
  end if;
end $$;

rollback to savepoint pair1;

-- 2. Uniqueness: one row per (user, ticker) (as postgres).
savepoint pair2;

do $$
declare
  n integer;
begin
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000a', 'AAPL', 1, 100, 'csv');

  -- A second row for the same user and ticker is rejected.
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'AAPL', 2, 200, 'manual');
    raise exception 'a duplicate (user, ticker) was accepted';
  exception when unique_violation then null;
  end;

  -- The same ticker for a different user is fine.
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000b', 'AAPL', 3, 300, 'csv');

  -- Upsert replaces quantity, cost and source, and leaves one row.
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000a', 'AAPL', 5, 500, 'screenshot')
  on conflict (user_id, ticker) do update
    set quantity = excluded.quantity,
        cost_basis_cents = excluded.cost_basis_cents,
        source = excluded.source;

  select count(*) into n from public.positions
  where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'AAPL';
  if n <> 1 then
    raise exception 'upsert should leave exactly one row, found %', n;
  end if;
  if not exists (select 1 from public.positions
                 where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'AAPL'
                   and quantity = 5 and cost_basis_cents = 500 and source = 'screenshot') then
    raise exception 'upsert did not replace quantity, cost and source';
  end if;
end $$;

rollback to savepoint pair2;

-- 3. RLS: each user creates, reads, updates and deletes only their own rows.
-- Seed as postgres: one row each for A and B. These stay for section 4.
insert into public.positions (id, user_id, ticker, quantity, cost_basis_cents, source,
                              created_at, updated_at)
values
  ('00000000-0000-4000-9000-00000000000a', '00000000-0000-4000-8000-00000000000a',
   'AAPL', 1, 100, 'csv', '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z'),
  ('00000000-0000-4000-9000-00000000000b', '00000000-0000-4000-8000-00000000000b',
   'MSFT', 2, 200, 'manual', '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z');

-- Privileges and RLS flag (as postgres). TRUNCATE, REFERENCES and TRIGGER
-- would bypass or sidestep RLS, so authenticated must not hold them; anon
-- holds nothing; and no table-wide INSERT/UPDATE (only the column grants).
do $$
declare
  priv text;
begin
  if not (select relrowsecurity from pg_class where oid = 'public.positions'::regclass) then
    raise exception 'row level security is not enabled on positions';
  end if;
  foreach priv in array array['TRUNCATE', 'REFERENCES', 'TRIGGER', 'INSERT', 'UPDATE'] loop
    if has_table_privilege('authenticated', 'public.positions', priv) then
      raise exception 'authenticated has table-wide % on positions', priv;
    end if;
  end loop;
  foreach priv in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
    if has_table_privilege('anon', 'public.positions', priv) then
      raise exception 'anon has % on positions', priv;
    end if;
  end loop;
end $$;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  -- Select returns exactly A's rows.
  select count(*) into n from public.positions;
  if n <> 1 then
    raise exception 'user A should see exactly 1 position, saw %', n;
  end if;
  if not exists (select 1 from public.positions
                 where user_id = '00000000-0000-4000-8000-00000000000a') then
    raise exception 'user A cannot see their own position';
  end if;

  -- Insert for A works; insert for B is rejected by RLS.
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000a', 'GOOG', 1, 100, 'manual');
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000b', 'GOOG', 1, 100, 'manual');
    raise exception 'user A inserted a position for user B';
  exception when insufficient_privilege then null; -- 42501, "violates row-level security policy"
  end;

  -- Upsert as A (what PostgREST sends) replaces A's row.
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000a', 'AAPL', 7, 700, 'screenshot')
  on conflict (user_id, ticker) do update
    set user_id = excluded.user_id,
        ticker = excluded.ticker,
        quantity = excluded.quantity,
        cost_basis_cents = excluded.cost_basis_cents,
        source = excluded.source;
  if not exists (select 1 from public.positions
                 where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'AAPL'
                   and quantity = 7 and cost_basis_cents = 700 and source = 'screenshot') then
    raise exception 'upsert as user A did not replace their row';
  end if;

  -- Upsert aimed at B's row (same shape PostgREST sends) is refused, and B's
  -- row is unchanged.
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000b', 'MSFT', 99, 9900, 'screenshot')
    on conflict (user_id, ticker) do update
      set user_id = excluded.user_id,
          ticker = excluded.ticker,
          quantity = excluded.quantity,
          cost_basis_cents = excluded.cost_basis_cents,
          source = excluded.source;
    raise exception 'user A upserted over user B''s position';
  exception when insufficient_privilege then null; -- 42501
  end;

  -- Inserting with an explicit id or created_at fails: no column grant.
  begin
    insert into public.positions (id, user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-9000-0000000000ee', '00000000-0000-4000-8000-00000000000a',
            'IDX', 1, 100, 'manual');
    raise exception 'user A inserted a position with an explicit id';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.positions (created_at, user_id, ticker, quantity, cost_basis_cents, source)
    values ('2000-01-01T00:00:00Z', '00000000-0000-4000-8000-00000000000a',
            'CAT', 1, 100, 'manual');
    raise exception 'user A inserted a position with an explicit created_at';
  exception when insufficient_privilege then null;
  end;

  -- Update: A's own row yes (1 row); B's row no (RLS filters it: 0 rows).
  update public.positions set quantity = 3
  where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'user A could not update their own position';
  end if;
  update public.positions set quantity = 99
  where id = '00000000-0000-4000-9000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'user A updated user B''s position';
  end if;

  -- Cannot hand a row to B (the update policy's with check).
  begin
    update public.positions set user_id = '00000000-0000-4000-8000-00000000000b'
    where id = '00000000-0000-4000-9000-00000000000a';
    raise exception 'user A reassigned a position to user B';
  exception when insufficient_privilege then null;
  end;

  -- id, created_at and updated_at are not client-writable (no column grant).
  begin
    update public.positions set id = '00000000-0000-4000-9000-0000000000ff'
    where id = '00000000-0000-4000-9000-00000000000a';
    raise exception 'user A changed a position id';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.positions set created_at = now()
    where id = '00000000-0000-4000-9000-00000000000a';
    raise exception 'user A changed created_at';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.positions set updated_at = now()
    where id = '00000000-0000-4000-9000-00000000000a';
    raise exception 'user A changed updated_at';
  exception when insufficient_privilege then null;
  end;

  -- The ticker check still applies to updates.
  begin
    update public.positions set ticker = 'aapl'
    where id = '00000000-0000-4000-9000-00000000000a';
    raise exception 'a lowercase ticker was accepted on update';
  exception when check_violation then null;
  end;

  -- Delete: B's row 0 rows; A's own row 1 row.
  delete from public.positions where id = '00000000-0000-4000-9000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'user A deleted user B''s position';
  end if;
  delete from public.positions where id = '00000000-0000-4000-9000-00000000000a';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'user A could not delete their own position';
  end if;
end $$;

-- Signed out: no access at all.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

do $$
declare
  n integer;
begin
  begin
    select count(*) into n from public.positions;
    raise exception 'anon could read positions';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

-- 4. User A cannot read user B's positions (B's MSFT row is still seeded).
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  select count(*) into n from public.positions
  where user_id = '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then
    raise exception 'user A counted % of user B''s positions', n;
  end if;

  select count(*) into n from public.positions
  where id = '00000000-0000-4000-9000-00000000000b';
  if n <> 0 then
    raise exception 'user A read user B''s position by id';
  end if;

  -- A join on B's ticker finds nothing either.
  select count(*) into n
  from (values ('MSFT')) as t (ticker)
  join public.positions p on p.ticker = t.ticker;
  if n <> 0 then
    raise exception 'user A found user B''s position through a join';
  end if;
end $$;

-- Back as postgres: B's row is exactly as seeded.
reset role;

do $$
begin
  if not exists (select 1 from public.positions
                 where id = '00000000-0000-4000-9000-00000000000b'
                   and user_id = '00000000-0000-4000-8000-00000000000b'
                   and ticker = 'MSFT' and quantity = 2 and cost_basis_cents = 200
                   and source = 'manual'
                   and updated_at = '2000-01-01T00:00:00Z') then
    raise exception 'user B''s position was changed';
  end if;
end $$;

-- 5. Batch upserts, as the CSV import sends them: ONE multi-row statement as user A
-- (upsertMyPositions). A's GOOG row (quantity 3) is still there from section 3.
-- Run in a savepoint so nothing here leaks into the final result.
savepoint pair5;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  -- 5a. A clean multi-row upsert of A's own rows replaces GOOG and inserts NVDA.
  insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
  values ('00000000-0000-4000-8000-00000000000a', 'GOOG', 11, 1100, 'csv'),
         ('00000000-0000-4000-8000-00000000000a', 'NVDA', 12, 1200, 'csv')
  on conflict (user_id, ticker) do update
    set user_id = excluded.user_id,
        ticker = excluded.ticker,
        quantity = excluded.quantity,
        cost_basis_cents = excluded.cost_basis_cents,
        source = excluded.source;
  if (select count(*) from public.positions
      where user_id = '00000000-0000-4000-8000-00000000000a'
        and ((ticker = 'GOOG' and quantity = 11 and cost_basis_cents = 1100 and source = 'csv')
          or (ticker = 'NVDA' and quantity = 12 and cost_basis_cents = 1200 and source = 'csv'))) <> 2 then
    raise exception 'a clean batch upsert did not replace GOOG and insert NVDA';
  end if;

  -- 5b. A batch containing one of B's tickers is refused (42501) as a whole: A's
  -- other rows from that statement do not persist, and B's row is unchanged.
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'ATOM', 1, 100, 'csv'),
           ('00000000-0000-4000-8000-00000000000a', 'GOOG', 99, 9900, 'csv'),
           ('00000000-0000-4000-8000-00000000000b', 'MSFT', 99, 9900, 'csv')
    on conflict (user_id, ticker) do update
      set user_id = excluded.user_id,
          ticker = excluded.ticker,
          quantity = excluded.quantity,
          cost_basis_cents = excluded.cost_basis_cents,
          source = excluded.source;
    raise exception 'a batch that included user B''s row was accepted';
  exception when insufficient_privilege then null; -- 42501
  end;
  if exists (select 1 from public.positions
             where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'ATOM') then
    raise exception 'atomicity: ATOM from a refused batch persisted';
  end if;
  if not exists (select 1 from public.positions
                 where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG'
                   and quantity = 11 and cost_basis_cents = 1100) then
    raise exception 'atomicity: GOOG was changed by a refused batch';
  end if;

  -- 5c. Two rows for the same ticker in one batch fail (21000). This is why the
  -- CSV parser reports a duplicate ticker as a row error.
  begin
    insert into public.positions (user_id, ticker, quantity, cost_basis_cents, source)
    values ('00000000-0000-4000-8000-00000000000a', 'DUPE', 1, 100, 'csv'),
           ('00000000-0000-4000-8000-00000000000a', 'DUPE', 2, 200, 'csv')
    on conflict (user_id, ticker) do update
      set user_id = excluded.user_id,
          ticker = excluded.ticker,
          quantity = excluded.quantity,
          cost_basis_cents = excluded.cost_basis_cents,
          source = excluded.source;
    raise exception 'a batch with a duplicate ticker was accepted';
  exception when cardinality_violation then null; -- 21000
  end;
  if exists (select 1 from public.positions
             where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'DUPE') then
    raise exception 'atomicity: DUPE from a failed batch persisted';
  end if;
end $$;

reset role;
rollback to savepoint pair5;

-- Back as postgres: B's row is still exactly as seeded after the batch attempts.
do $$
begin
  if not exists (select 1 from public.positions
                 where id = '00000000-0000-4000-9000-00000000000b'
                   and quantity = 2 and cost_basis_cents = 200 and source = 'manual'
                   and updated_at = '2000-01-01T00:00:00Z') then
    raise exception 'user B''s position was changed by user A''s batch upsert';
  end if;
end $$;

rollback;

-- Only reached if every check above passed. The SQL Editor shows the result
-- of the last statement, so this comes after the rollback.
select 'positions RLS: all checks passed' as result;
