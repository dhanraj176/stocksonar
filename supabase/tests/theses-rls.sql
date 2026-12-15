-- Constraints, triggers, RLS, grants and functions test for public.theses (#4),
-- after both migrations: 20261212000000_create_theses.sql and
-- 20261212010000_thesis_limits.sql (per-user limits and size caps).
--
-- Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It runs in one transaction and ends with ROLLBACK, so it leaves nothing
-- behind. Any failed check raises an exception and stops the script with an
-- error naming the check. If there is no error, every check passed, and the
-- result shown is the final row "theses RLS: all checks passed".
--
-- now() is fixed for the whole transaction, so "3 minutes ago" below is
-- now() - interval '3 minutes', and a claim made here stamps exactly now().

begin;

-- Setup, as postgres: three auth users. A and B are the two users the RLS
-- checks use; C is deleted to test the cascade.
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-00000000000a', 'authenticated', 'authenticated', 'rls-theses-a@example.com'),
  ('00000000-0000-4000-8000-00000000000b', 'authenticated', 'authenticated', 'rls-theses-b@example.com'),
  ('00000000-0000-4000-8000-00000000000c', 'authenticated', 'authenticated', 'rls-theses-c@example.com');

-- 1. Columns, types and constraints (as postgres). Rolled back to the
-- savepoint so later sections start with an empty table.
savepoint pair1;

do $$
declare
  n integer;
  ev constant jsonb := '{"items":[{"stance":"against","text":"An officer sold shares.","sourceIds":["edgar:1"]}],"sources":[{"id":"edgar:1","url":"https://www.sec.gov/x"}]}';
begin
  -- Column types.
  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'theses' and column_name = 'evidence')
     is distinct from 'jsonb' then
    raise exception 'evidence should be jsonb';
  end if;
  if (select data_type || ':' || udt_name from information_schema.columns
      where table_schema = 'public' and table_name = 'theses' and column_name = 'dismissed_source_ids')
     is distinct from 'ARRAY:_text' then
    raise exception 'dismissed_source_ids should be text[]';
  end if;
  if (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'theses'
        and column_name in ('checked_at', 'check_started_at', 'created_at', 'updated_at')
        and data_type = 'timestamp with time zone') <> 4 then
    raise exception 'checked_at, check_started_at, created_at and updated_at should be timestamptz';
  end if;
  if (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'theses'
        and column_name in ('user_id', 'ticker', 'thesis', 'dismissed_source_ids', 'created_at', 'updated_at')
        and is_nullable = 'NO') <> 6 then
    raise exception 'user_id, ticker, thesis, dismissed_source_ids, created_at and updated_at should be not null';
  end if;
  if (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'theses'
        and column_name in ('verdict', 'evidence', 'checked_at', 'check_started_at')
        and is_nullable = 'YES') <> 4 then
    raise exception 'verdict, evidence, checked_at and check_started_at should be nullable';
  end if;

  -- A new thesis starts unchecked, with no dismissed sources.
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'NEW', 'Insiders keep buying.');
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'NEW'
                   and verdict is null and evidence is null and checked_at is null
                   and check_started_at is null and dismissed_source_ids = '{}') then
    raise exception 'a new thesis should start unchecked with no dismissed sources';
  end if;

  -- thesis: 1 to 500 characters (code points), not blank.
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'T0', '');
    raise exception 'an empty thesis was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'T0', '   ');
    raise exception 'a blank thesis was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'T0', repeat('a', 501));
    raise exception 'a 501-character thesis was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'T0', repeat('😀', 501));
    raise exception 'a 501-emoji thesis was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'T0', null);
    raise exception 'a null thesis was accepted';
  exception when not_null_violation then null;
  end;
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'T500', repeat('a', 500)),
         ('00000000-0000-4000-8000-00000000000a', 'E500', repeat('😀', 500));

  -- ticker: canonical, as parseTicker gives it (BRK-B, never BRK.B), at most 10 characters.
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'BRK-B', 'x'),
         ('00000000-0000-4000-8000-00000000000a', '1ABC', 'x'),
         ('00000000-0000-4000-8000-00000000000a', 'ABCDEFGHIJ', 'x');
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'BRK.B', 'x');
    raise exception 'ticker BRK.B was accepted (it should be BRK-B)';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'brk-b', 'x');
    raise exception 'a lowercase ticker was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'A--B', 'x');
    raise exception 'ticker A--B was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'BRK-', 'x');
    raise exception 'ticker BRK- was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'ABCDEFGHIJK', 'x');
    raise exception 'an 11-character ticker was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', '', 'x');
    raise exception 'an empty ticker was accepted';
  exception when check_violation then null;
  end;

  -- verdict: four values; verdict, evidence and checked_at are set together.
  insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at)
  values ('00000000-0000-4000-8000-00000000000a', 'V1', 'x', 'supported', ev, now()),
         ('00000000-0000-4000-8000-00000000000a', 'V2', 'x', 'mixed', ev, now()),
         ('00000000-0000-4000-8000-00000000000a', 'V3', 'x', 'weakened', ev, now()),
         ('00000000-0000-4000-8000-00000000000a', 'V4', 'x', 'insufficient', ev, now());
  begin
    insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at)
    values ('00000000-0000-4000-8000-00000000000a', 'V5', 'x', 'buy', ev, now());
    raise exception 'verdict buy was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis, verdict)
    values ('00000000-0000-4000-8000-00000000000a', 'V5', 'x', 'weakened');
    raise exception 'a verdict without evidence and checked_at was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis, verdict, evidence)
    values ('00000000-0000-4000-8000-00000000000a', 'V5', 'x', 'weakened', ev);
    raise exception 'a verdict without checked_at was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis, evidence, checked_at)
    values ('00000000-0000-4000-8000-00000000000a', 'V5', 'x', ev, now());
    raise exception 'evidence and checked_at without a verdict were accepted';
  exception when check_violation then null;
  end;

  -- evidence must be a JSON object.
  begin
    insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at)
    values ('00000000-0000-4000-8000-00000000000a', 'V5', 'x', 'weakened', '[]', now());
    raise exception 'evidence as an array was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at)
    values ('00000000-0000-4000-8000-00000000000a', 'V5', 'x', 'weakened', '"text"', now());
    raise exception 'evidence as a string was accepted';
  exception when check_violation then null;
  end;

  -- dismissed_source_ids is never null.
  begin
    insert into public.theses (user_id, ticker, thesis, dismissed_source_ids)
    values ('00000000-0000-4000-8000-00000000000a', 'D0', 'x', null);
    raise exception 'null dismissed_source_ids was accepted';
  exception when not_null_violation then null;
  end;

  -- Primary key (user_id, ticker): one thesis per user per ticker; another user is fine.
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'NEW', 'A second thesis.');
    raise exception 'a duplicate (user, ticker) was accepted';
  exception when unique_violation then null;
  end;
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000b', 'NEW', 'B''s own thesis.');

  -- user_id must reference an auth user.
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-0000000000ee', 'FK', 'x');
    raise exception 'a thesis for a missing auth user was accepted';
  exception when foreign_key_violation then null;
  end;

  -- Deleting the auth user removes their theses.
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000c', 'GONE', 'x');
  delete from auth.users where id = '00000000-0000-4000-8000-00000000000c';
  select count(*) into n from public.theses
  where user_id = '00000000-0000-4000-8000-00000000000c';
  if n <> 0 then
    raise exception 'theses were not deleted with the auth user';
  end if;

  -- evidence stays under 16 KB (pg_column_size). md5 padding, so it isn't
  -- trivially compressible.
  insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at)
  values ('00000000-0000-4000-8000-00000000000a', 'EV15', 'x', 'insufficient',
          jsonb_build_object('items', '[]'::jsonb, 'sources', '[]'::jsonb,
            'pad', (select string_agg(md5(i::text), '') from generate_series(1, 450) as i)),
          now());
  begin
    insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at)
    values ('00000000-0000-4000-8000-00000000000a', 'EV17', 'x', 'insufficient',
            jsonb_build_object('items', '[]'::jsonb, 'sources', '[]'::jsonb,
              'pad', (select string_agg(md5(i::text), '') from generate_series(1, 530) as i)),
            now());
    raise exception 'evidence over 16 KB was accepted';
  exception when check_violation then null;
  end;

  -- dismissed_source_ids holds at most 100 ids.
  insert into public.theses (user_id, ticker, thesis, dismissed_source_ids)
  values ('00000000-0000-4000-8000-00000000000a', 'D100', 'x',
          (select array_agg('edgar:' || i) from generate_series(1, 100) as i));
  begin
    insert into public.theses (user_id, ticker, thesis, dismissed_source_ids)
    values ('00000000-0000-4000-8000-00000000000a', 'D101', 'x',
            (select array_agg('edgar:' || i) from generate_series(1, 101) as i));
    raise exception '101 dismissed source ids were accepted';
  exception when check_violation then null;
  end;
end $$;

rollback to savepoint pair1;

-- 2. Triggers (as postgres): updated_at, and clearing the check when the text changes.
savepoint pair2;

do $$
declare
  ev constant jsonb := '{"items":[{"stance":"against","text":"An officer sold shares.","sourceIds":["edgar:1"]}],"sources":[{"id":"edgar:1","url":"https://www.sec.gov/x"}]}';
begin
  -- updated_at moves on update; created_at does not. Inserts don't fire the
  -- trigger, so seed an old timestamp.
  insert into public.theses (user_id, ticker, thesis, created_at, updated_at)
  values ('00000000-0000-4000-8000-00000000000a', 'UPD', 'x',
          '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z');
  update public.theses set dismissed_source_ids = '{edgar:9}'
  where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'UPD';
  if (select updated_at from public.theses
      where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'UPD')
     <= '2000-01-01T00:00:00Z' then
    raise exception 'updated_at was not bumped by the update';
  end if;
  if (select created_at from public.theses
      where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'UPD')
     <> '2000-01-01T00:00:00Z' then
    raise exception 'created_at changed on update';
  end if;

  -- A checked thesis with a dismissed source and a recent attempt.
  insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at,
                             check_started_at, dismissed_source_ids)
  values ('00000000-0000-4000-8000-00000000000a', 'CLR', 'Insiders keep buying.', 'weakened', ev,
          '2026-12-12T14:00:20Z', '2026-12-12T14:00:00Z', '{edgar:1}');

  -- Upserting the same text (what PostgREST sends) keeps the check.
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'CLR', 'Insiders keep buying.')
  on conflict (user_id, ticker) do update
    set user_id = excluded.user_id,
        ticker = excluded.ticker,
        thesis = excluded.thesis;
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'CLR'
                   and verdict = 'weakened' and evidence = ev
                   and checked_at = '2026-12-12T14:00:20Z'
                   and dismissed_source_ids = '{edgar:1}') then
    raise exception 'saving the same text cleared the check';
  end if;

  -- An update that doesn't touch the text keeps the check too.
  update public.theses set dismissed_source_ids = '{edgar:1,edgar:2}'
  where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'CLR';
  if (select verdict from public.theses
      where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'CLR')
     is distinct from 'weakened' then
    raise exception 'an update to dismissed_source_ids cleared the verdict';
  end if;

  -- Upserting new text clears verdict, evidence, checked_at and the dismissed
  -- sources, and keeps check_started_at (so an edit can't reset the 2-minute limit).
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'CLR', 'Margins will keep growing.')
  on conflict (user_id, ticker) do update
    set user_id = excluded.user_id,
        ticker = excluded.ticker,
        thesis = excluded.thesis;
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'CLR'
                   and thesis = 'Margins will keep growing.'
                   and verdict is null and evidence is null and checked_at is null
                   and dismissed_source_ids = '{}'
                   and check_started_at = '2026-12-12T14:00:00Z') then
    raise exception 'new text should clear the check and keep check_started_at';
  end if;

  -- Moving a checked row to another ticker clears the check too, so no
  -- ticker shows evidence about another company's filings.
  insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at,
                             dismissed_source_ids)
  values ('00000000-0000-4000-8000-00000000000a', 'MOVE', 'Insiders keep buying.', 'weakened', ev,
          '2026-12-12T14:00:20Z', '{edgar:1}');
  update public.theses set ticker = 'MOVED'
  where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'MOVE';
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'MOVED'
                   and verdict is null and evidence is null and checked_at is null
                   and dismissed_source_ids = '{}') then
    raise exception 'a ticker change should clear the check';
  end if;
end $$;

rollback to savepoint pair2;

-- 3. Privileges, the RLS flag and the functions' attributes (as postgres).
do $$
declare
  priv text;
  col text;
  fn text;
begin
  if not (select relrowsecurity from pg_class where oid = 'public.theses'::regclass) then
    raise exception 'row level security is not enabled on theses';
  end if;

  -- TRUNCATE, REFERENCES and TRIGGER would sidestep RLS; INSERT and UPDATE are
  -- column grants only.
  foreach priv in array array['TRUNCATE', 'REFERENCES', 'TRIGGER', 'INSERT', 'UPDATE'] loop
    if has_table_privilege('authenticated', 'public.theses', priv) then
      raise exception 'authenticated has table-wide % on theses', priv;
    end if;
  end loop;
  foreach priv in array array['SELECT', 'DELETE'] loop
    if not has_table_privilege('authenticated', 'public.theses', priv) then
      raise exception 'authenticated is missing % on theses', priv;
    end if;
  end loop;
  foreach priv in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
    if has_table_privilege('anon', 'public.theses', priv) then
      raise exception 'anon has % on theses', priv;
    end if;
  end loop;

  -- Column grants: the client writes the text and the dismissed sources, never the check.
  foreach col in array array['user_id', 'ticker', 'thesis'] loop
    if not has_column_privilege('authenticated', 'public.theses', col, 'INSERT') then
      raise exception 'authenticated cannot insert %', col;
    end if;
  end loop;
  foreach col in array array['user_id', 'ticker', 'thesis', 'dismissed_source_ids'] loop
    if not has_column_privilege('authenticated', 'public.theses', col, 'UPDATE') then
      raise exception 'authenticated cannot update %', col;
    end if;
  end loop;
  foreach col in array array['verdict', 'evidence', 'checked_at', 'check_started_at', 'created_at', 'updated_at'] loop
    if has_column_privilege('authenticated', 'public.theses', col, 'INSERT')
       or has_column_privilege('authenticated', 'public.theses', col, 'UPDATE') then
      raise exception 'authenticated can write %', col;
    end if;
  end loop;

  -- Both functions: security definer with a fixed search_path; never anon or public.
  foreach fn in array array['public.claim_thesis_check(text)', 'public.save_thesis_check(uuid, text, text, text, jsonb)'] loop
    if not (select prosecdef from pg_proc where oid = fn::regprocedure) then
      raise exception '% should be security definer', fn;
    end if;
    -- Exactly empty: any other value (public, pg_temp) could let a planted
    -- object run with the definer's rights.
    if not exists (select 1 from pg_proc, unnest(proconfig) as c
                   where oid = fn::regprocedure and c = 'search_path=""') then
      raise exception '% should set search_path to exactly empty', fn;
    end if;
    if has_function_privilege('anon', fn, 'execute') or has_function_privilege('public', fn, 'execute') then
      raise exception 'anon or public can execute %', fn;
    end if;
  end loop;

  -- claim_thesis_check is for signed-in users: it can only block a check, never unblock one.
  if not has_function_privilege('authenticated', 'public.claim_thesis_check(text)', 'execute') then
    raise exception 'authenticated cannot execute claim_thesis_check';
  end if;

  -- save_thesis_check is for the server only (service_role), so a signed-in user
  -- can't store a check that skipped the app's citation and advice checks.
  if has_function_privilege('authenticated', 'public.save_thesis_check(uuid, text, text, text, jsonb)', 'execute') then
    raise exception 'authenticated can execute save_thesis_check';
  end if;
  if not has_function_privilege('service_role', 'public.save_thesis_check(uuid, text, text, text, jsonb)', 'execute') then
    raise exception 'service_role cannot execute save_thesis_check';
  end if;

  -- The old signature, which took the user from auth.uid(), must not exist.
  if to_regprocedure('public.save_thesis_check(text, text, text, jsonb)') is not null then
    raise exception 'the old save_thesis_check(text, text, text, jsonb) still exists';
  end if;

  -- Only triggers run the trigger functions, each with an exactly empty search_path.
  foreach fn in array array['public.clear_thesis_check()', 'public.limit_theses_per_user()'] loop
    if has_function_privilege('authenticated', fn, 'execute')
       or has_function_privilege('anon', fn, 'execute')
       or has_function_privilege('public', fn, 'execute') then
      raise exception '% should be executable by triggers only', fn;
    end if;
    if not exists (select 1 from pg_proc, unnest(proconfig) as c
                   where oid = fn::regprocedure and c = 'search_path=""') then
      raise exception '% should set search_path to exactly empty', fn;
    end if;
  end loop;

  -- claim_thesis_check says which limit refused it.
  if not exists (select 1 from information_schema.parameters
                 where specific_schema = 'public'
                   and specific_name like 'claim_thesis_check%'
                   and parameter_mode = 'OUT' and parameter_name = 'limited_by') then
    raise exception 'claim_thesis_check should return limited_by';
  end if;

  -- The per-user check log: RLS on, and nothing for anon or authenticated.
  if not (select relrowsecurity from pg_class where oid = 'public.thesis_check_events'::regclass) then
    raise exception 'row level security is not enabled on thesis_check_events';
  end if;
  foreach priv in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
    if has_table_privilege('authenticated', 'public.thesis_check_events', priv)
       or has_table_privilege('anon', 'public.thesis_check_events', priv) then
      raise exception 'anon or authenticated has % on thesis_check_events', priv;
    end if;
  end loop;
  if (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'thesis_check_events'
        and ((column_name = 'user_id' and data_type = 'uuid' and is_nullable = 'NO')
          or (column_name = 'started_at' and data_type = 'timestamp with time zone' and is_nullable = 'NO'))) <> 2 then
    raise exception 'thesis_check_events should have user_id uuid and started_at timestamptz, not null';
  end if;
end $$;

-- 4. RLS: each user reads and writes only their own rows.
-- Seed as postgres: one checked row each for A and B. They stay for later sections.
insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at,
                           created_at, updated_at)
values
  ('00000000-0000-4000-8000-00000000000a', 'AAPL', 'A''s thesis.', 'weakened',
   '{"items":[{"stance":"against","text":"An officer sold shares.","sourceIds":["edgar:1"]}],"sources":[{"id":"edgar:1","url":"https://www.sec.gov/x"}]}',
   now() - interval '1 hour', '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z'),
  ('00000000-0000-4000-8000-00000000000b', 'MSFT', 'B''s thesis.', 'supported',
   '{"items":[{"stance":"for","text":"A director bought shares.","sourceIds":["edgar:2"]}],"sources":[{"id":"edgar:2","url":"https://www.sec.gov/y"}]}',
   now() - interval '1 hour', '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  -- Select returns exactly A's rows.
  select count(*) into n from public.theses;
  if n <> 1 then
    raise exception 'user A should see exactly 1 thesis, saw %', n;
  end if;
  select count(*) into n from public.theses where ticker = 'MSFT';
  if n <> 0 then
    raise exception 'user A can see user B''s thesis';
  end if;

  -- Insert for A works; insert for B is refused by RLS.
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'GOOG', 'Search keeps growing.');
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000b', 'GOOG', 'Planted.');
    raise exception 'user A inserted a thesis for user B';
  exception when insufficient_privilege then null;
  end;

  -- Upsert as A (what PostgREST sends) with new text replaces A's row and clears its check.
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'AAPL', 'A''s new thesis.')
  on conflict (user_id, ticker) do update
    set user_id = excluded.user_id,
        ticker = excluded.ticker,
        thesis = excluded.thesis;
  if not exists (select 1 from public.theses
                 where ticker = 'AAPL' and thesis = 'A''s new thesis.' and verdict is null) then
    raise exception 'upsert as user A did not replace their thesis and clear the check';
  end if;

  -- Upsert aimed at B's row is refused.
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000b', 'MSFT', 'Overwritten.')
    on conflict (user_id, ticker) do update
      set user_id = excluded.user_id,
          ticker = excluded.ticker,
          thesis = excluded.thesis;
    raise exception 'user A upserted over user B''s thesis';
  exception when insufficient_privilege then null;
  end;

  -- The check columns can't be written by the client, on insert or update.
  begin
    insert into public.theses (user_id, ticker, thesis, verdict, evidence, checked_at)
    values ('00000000-0000-4000-8000-00000000000a', 'FAKE', 'x', 'supported', '{}', now());
    raise exception 'user A inserted a verdict directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.theses set check_started_at = null
    where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
    raise exception 'user A reset check_started_at directly (the rate limit would be bypassable)';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.theses set checked_at = null
    where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
    raise exception 'user A reset checked_at directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.theses set verdict = 'supported'
    where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
    raise exception 'user A set a verdict directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.theses set evidence = '{}'
    where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
    raise exception 'user A set evidence directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.theses set created_at = now()
    where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
    raise exception 'user A changed created_at';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.theses set updated_at = now()
    where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
    raise exception 'user A changed updated_at';
  exception when insufficient_privilege then null;
  end;

  -- Dismissed sources: A's own row yes (1 row); B's row no (0 rows).
  update public.theses set dismissed_source_ids = '{edgar:1}'
  where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'user A could not update their own dismissed sources';
  end if;
  update public.theses set dismissed_source_ids = '{edgar:2}'
  where user_id = '00000000-0000-4000-8000-00000000000b' and ticker = 'MSFT';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'user A updated user B''s dismissed sources';
  end if;

  -- Can't hand a row to B (the update policy's with check).
  begin
    update public.theses set user_id = '00000000-0000-4000-8000-00000000000b'
    where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
    raise exception 'user A reassigned a thesis to user B';
  exception when insufficient_privilege then null;
  end;

  -- The ticker check still applies to updates.
  begin
    update public.theses set ticker = 'goog'
    where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
    raise exception 'a lowercase ticker was accepted on update';
  exception when check_violation then null;
  end;

  -- Delete: B's row 0 rows; A's own row 1 row.
  delete from public.theses where user_id = '00000000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'user A deleted user B''s thesis';
  end if;
  delete from public.theses
  where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'GOOG';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'user A could not delete their own thesis';
  end if;

  -- The per-user check log is out of reach: no reads, no forged or deleted events.
  begin
    select count(*) into n from public.thesis_check_events;
    raise exception 'user A could read thesis_check_events';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.thesis_check_events (user_id, started_at)
    values ('00000000-0000-4000-8000-00000000000a', now() - interval '2 days');
    raise exception 'user A could write thesis_check_events';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.thesis_check_events;
    raise exception 'user A could delete thesis_check_events';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

-- 5. claim_thesis_check: 2 minutes after any attempt, 10 minutes after a passing check.
-- A's AAPL row is unchecked (its text changed in section 4) and never attempted.
savepoint pair5;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  r record;
  n integer;
begin
  -- First attempt claims, stamps now(), and says the next is 2 minutes away.
  select * into r from public.claim_thesis_check('AAPL');
  if r.claimed is distinct from true or r.next_check_at <> now() + interval '2 minutes' or r.limited_by is not null then
    raise exception 'the first claim should succeed with next_check_at = now() + 2 min, got % % %', r.claimed, r.next_check_at, r.limited_by;
  end if;
  if (select check_started_at from public.theses where ticker = 'AAPL') <> now() then
    raise exception 'the claim did not stamp check_started_at';
  end if;

  -- A second attempt at once is refused, with the same next time.
  select * into r from public.claim_thesis_check('AAPL');
  if r.claimed is distinct from false or r.next_check_at <> now() + interval '2 minutes' or r.limited_by is distinct from 'ticker' then
    raise exception 'a second claim at once should be refused by the ticker limit until now() + 2 min, got % % %', r.claimed, r.next_check_at, r.limited_by;
  end if;

  -- Another user's ticker, or a ticker with no thesis, returns no rows.
  select count(*) into n from public.claim_thesis_check('MSFT');
  if n <> 0 then
    raise exception 'claiming user B''s ticker returned a row';
  end if;
  select count(*) into n from public.claim_thesis_check('NONE');
  if n <> 0 then
    raise exception 'claiming a ticker with no thesis returned a row';
  end if;
end $$;

-- Rewind the clock on A's row (as postgres, which can write the check columns).
reset role;
update public.theses set check_started_at = now() - interval '3 minutes', checked_at = null
where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'AAPL';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  r record;
begin
  -- A failed attempt 3 minutes ago no longer blocks: the 2-minute limit has passed.
  select * into r from public.claim_thesis_check('AAPL');
  if r.claimed is distinct from true then
    raise exception 'an attempt 3 minutes ago should not block a new check';
  end if;
end $$;

-- A passing check 5 minutes ago (and its attempt just before it).
reset role;
update public.theses
set check_started_at = now() - interval '5 minutes 20 seconds',
    verdict = 'supported',
    evidence = '{"items":[],"sources":[]}',
    checked_at = now() - interval '5 minutes'
where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'AAPL';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  r record;
begin
  -- The 10-minute limit after a passing check holds even though the attempt is 5 minutes old.
  select * into r from public.claim_thesis_check('AAPL');
  if r.claimed is distinct from false or r.next_check_at <> now() - interval '5 minutes' + interval '10 minutes'
     or r.limited_by is distinct from 'ticker' then
    raise exception 'a passing check 5 minutes ago should block until checked_at + 10 min, got % %', r.claimed, r.next_check_at;
  end if;
  if (select check_started_at from public.theses where ticker = 'AAPL') <> now() - interval '5 minutes 20 seconds' then
    raise exception 'a refused claim changed check_started_at';
  end if;
end $$;

-- The passing check is now 11 minutes old.
reset role;
update public.theses
set check_started_at = now() - interval '11 minutes 20 seconds',
    checked_at = now() - interval '11 minutes'
where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'AAPL';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  r record;
begin
  select * into r from public.claim_thesis_check('AAPL');
  if r.claimed is distinct from true then
    raise exception 'a passing check 11 minutes ago should not block a new check';
  end if;
end $$;

-- Before rolling back, as postgres: each successful claim logged one event
-- for A (3), refused claims logged none, and B's row and log are untouched.
reset role;

do $$
begin
  if (select count(*) from public.thesis_check_events
      where user_id = '00000000-0000-4000-8000-00000000000a') <> 3 then
    raise exception 'three successful claims should log exactly three events for A';
  end if;
  if exists (select 1 from public.thesis_check_events
             where user_id = '00000000-0000-4000-8000-00000000000b') then
    raise exception 'user A''s claims logged events for user B';
  end if;
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000b' and ticker = 'MSFT'
                   and check_started_at is null and verdict = 'supported'
                   and updated_at = '2000-01-01T00:00:00Z') then
    raise exception 'claim_thesis_check changed user B''s row';
  end if;
end $$;

rollback to savepoint pair5;

-- 5b. The per-user cap: at most 10 claims in 24 hours, across all tickers.
savepoint pair5b;

-- Ten earlier claims by A in the last 24 hours (1 to 10 hours ago), on any tickers.
insert into public.thesis_check_events (user_id, started_at)
select '00000000-0000-4000-8000-00000000000a', now() - make_interval(hours => i)
from generate_series(1, 10) as i;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  r record;
begin
  -- AAPL's own limits allow it, but the daily cap doesn't: the next check is
  -- allowed when the 10th most recent claim (10 hours ago) is 24 hours old.
  select * into r from public.claim_thesis_check('AAPL');
  if r.claimed is distinct from false or r.limited_by is distinct from 'daily'
     or r.next_check_at <> now() - interval '10 hours' + interval '24 hours' then
    raise exception 'the 11th claim in 24 hours should be refused by the daily cap until now() + 14 h, got % % %',
      r.claimed, r.next_check_at, r.limited_by;
  end if;
  if (select check_started_at from public.theses where ticker = 'AAPL') is not null then
    raise exception 'a claim refused by the daily cap stamped check_started_at';
  end if;
end $$;

reset role;

do $$
begin
  if (select count(*) from public.thesis_check_events
      where user_id = '00000000-0000-4000-8000-00000000000a') <> 10 then
    raise exception 'a refused claim should log no event';
  end if;
end $$;

-- Claims older than 24 hours don't count.
delete from public.thesis_check_events where user_id = '00000000-0000-4000-8000-00000000000a';
insert into public.thesis_check_events (user_id, started_at)
select '00000000-0000-4000-8000-00000000000a', now() - interval '25 hours' - make_interval(mins => i)
from generate_series(1, 10) as i;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  r record;
begin
  select * into r from public.claim_thesis_check('AAPL');
  if r.claimed is distinct from true then
    raise exception 'claims older than 24 hours should not count toward the daily cap';
  end if;
end $$;

reset role;

do $$
begin
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000b' and ticker = 'MSFT'
                   and check_started_at is null and updated_at = '2000-01-01T00:00:00Z') then
    raise exception 'the daily-cap claims changed user B''s row';
  end if;
end $$;

rollback to savepoint pair5b;

-- 5c. Delete and re-insert doesn't reset the per-user cap (the log survives the row).
savepoint pair5c;

-- Nine earlier claims by A in the last 24 hours.
insert into public.thesis_check_events (user_id, started_at)
select '00000000-0000-4000-8000-00000000000a', now() - make_interval(hours => i)
from generate_series(1, 9) as i;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  r record;
begin
  -- The 10th claim of the day is allowed.
  select * into r from public.claim_thesis_check('AAPL');
  if r.claimed is distinct from true then
    raise exception 'the 10th claim in 24 hours should be allowed';
  end if;

  -- Delete the thesis and save it again: the row's own limits start over...
  delete from public.theses where ticker = 'AAPL';
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'AAPL', 'A''s thesis again.');
  if (select check_started_at from public.theses where ticker = 'AAPL') is not null then
    raise exception 'a re-inserted thesis should start with no check_started_at';
  end if;

  -- ...but the per-user log doesn't, so the next claim is refused.
  select * into r from public.claim_thesis_check('AAPL');
  if r.claimed is distinct from false or r.limited_by is distinct from 'daily' then
    raise exception 'delete and re-insert should not get around the daily cap, got % %', r.claimed, r.limited_by;
  end if;

  -- And a different ticker is refused too.
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'NVDA', 'Data centers keep growing.');
  select * into r from public.claim_thesis_check('NVDA');
  if r.claimed is distinct from false or r.limited_by is distinct from 'daily' then
    raise exception 'another ticker should not get around the daily cap, got % %', r.claimed, r.limited_by;
  end if;
end $$;

reset role;

do $$
begin
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000b' and ticker = 'MSFT'
                   and check_started_at is null and updated_at = '2000-01-01T00:00:00Z') then
    raise exception 'the delete and re-insert claims changed user B''s row';
  end if;
end $$;

rollback to savepoint pair5c;

-- 5d. A token with no user id (auth.uid() is null): the functions refuse, and
-- RLS shows no rows.
savepoint pair5d;

set local role authenticated;
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  begin
    perform public.claim_thesis_check('AAPL');
    raise exception 'claim_thesis_check ran with no user id in the token';
  exception when insufficient_privilege then null; -- 42501, "not signed in"
  end;
  begin
    perform public.save_thesis_check('00000000-0000-4000-8000-00000000000a', 'AAPL', 'x', 'weakened', '{}');
    raise exception 'save_thesis_check ran for authenticated with no user id';
  exception when insufficient_privilege then null; -- no execute grant
  end;
  select count(*) into n from public.theses;
  if n <> 0 then
    raise exception 'a token with no user id saw % theses', n;
  end if;
end $$;

reset role;

do $$
begin
  if exists (select 1 from public.thesis_check_events) then
    raise exception 'a refused claim with no user id logged an event';
  end if;
end $$;

rollback to savepoint pair5d;

-- 5e. At most 30 theses per user. Editing an existing one still works at the cap.
savepoint pair5e;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
declare
  n integer;
begin
  -- A has AAPL; 29 more make 30.
  insert into public.theses (user_id, ticker, thesis)
  select '00000000-0000-4000-8000-00000000000a', 'CAP' || i, 'x'
  from generate_series(1, 29) as i;
  select count(*) into n from public.theses;
  if n <> 30 then
    raise exception 'user A should have 30 theses, has %', n;
  end if;

  -- A 31st is refused.
  begin
    insert into public.theses (user_id, ticker, thesis)
    values ('00000000-0000-4000-8000-00000000000a', 'CAP30', 'x');
    raise exception 'a 31st thesis was accepted';
  exception when program_limit_exceeded then null; -- 54000
  end;

  -- An upsert of an existing ticker (what saving an edit sends) still works at the cap.
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'AAPL', 'An edited thesis at the cap.')
  on conflict (user_id, ticker) do update
    set user_id = excluded.user_id,
        ticker = excluded.ticker,
        thesis = excluded.thesis;
  if (select thesis from public.theses where ticker = 'AAPL') is distinct from 'An edited thesis at the cap.' then
    raise exception 'editing an existing thesis at the cap was refused';
  end if;

  -- After deleting one, a new one fits again.
  delete from public.theses where ticker = 'CAP1';
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000a', 'CAP30', 'x');
end $$;

reset role;

-- The cap is per user: B can still add theses, and B's row is untouched.
do $$
begin
  insert into public.theses (user_id, ticker, thesis)
  values ('00000000-0000-4000-8000-00000000000b', 'NVDA', 'B''s second thesis.');
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000b' and ticker = 'MSFT'
                   and thesis = 'B''s thesis.' and updated_at = '2000-01-01T00:00:00Z') then
    raise exception 'user A''s inserts changed user B''s row';
  end if;
end $$;

rollback to savepoint pair5e;

-- 6. save_thesis_check: the server (service_role) stores a validated check for
-- one user's row, only for the text that was checked. A signed-in user can't call it.
savepoint pair6;

-- 6a. As user A, through PostgREST's role: permission denied, and nothing is written.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);

do $$
begin
  begin
    perform public.save_thesis_check('00000000-0000-4000-8000-00000000000a', 'AAPL', 'A''s new thesis.',
      'supported', '{"items":[],"sources":[]}');
    raise exception 'authenticated could call save_thesis_check (an unvalidated check could be stored)';
  exception when insufficient_privilege then null; -- 42501, permission denied for function
  end;
  if (select verdict from public.theses where ticker = 'AAPL') is not null then
    raise exception 'a refused save_thesis_check call wrote a verdict';
  end if;
end $$;

reset role;

-- 6b. As service_role, the role of the server's admin client. service_role has
-- no privileges on public.theses (least privilege): it only executes the
-- security definer function. So each call runs as service_role, and every
-- read that verifies its effect runs back as postgres.
set local role service_role;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);

do $$
declare
  ok boolean;
begin
  -- The text matches: the check is stored on A's row (verified below as postgres).
  ok := public.save_thesis_check('00000000-0000-4000-8000-00000000000a', 'AAPL', 'A''s new thesis.', 'weakened',
    '{"items":[{"stance":"against","text":"An officer sold shares.","sourceIds":["edgar:1"]}],"sources":[{"id":"edgar:1","url":"https://www.sec.gov/x"}]}');
  if ok is distinct from true then
    raise exception 'save_thesis_check should return true for matching text';
  end if;
end $$;

reset role;

do $$
declare
  ev constant jsonb := '{"items":[{"stance":"against","text":"An officer sold shares.","sourceIds":["edgar:1"]}],"sources":[{"id":"edgar:1","url":"https://www.sec.gov/x"}]}';
begin
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'AAPL'
                   and verdict = 'weakened' and evidence = ev and checked_at = now()) then
    raise exception 'save_thesis_check did not store the check';
  end if;
end $$;

set local role service_role;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);

do $$
declare
  ok boolean;
  ev constant jsonb := '{"items":[{"stance":"for","text":"A director bought shares.","sourceIds":["edgar:2"]}],"sources":[{"id":"edgar:2","url":"https://www.sec.gov/y"}]}';
begin
  -- The text changed while the check ran: nothing is stored.
  ok := public.save_thesis_check('00000000-0000-4000-8000-00000000000a', 'AAPL', 'An older thesis.', 'supported', ev);
  if ok is distinct from false then
    raise exception 'save_thesis_check should return false for stale text';
  end if;

  -- It writes only the given user's row: A's id with B's ticker matches nothing.
  ok := public.save_thesis_check('00000000-0000-4000-8000-00000000000a', 'MSFT', 'B''s thesis.', 'weakened', ev);
  if ok is distinct from false then
    raise exception 'save_thesis_check wrote a row that isn''t the given user''s';
  end if;

  -- No user id writes nothing.
  ok := public.save_thesis_check(null, 'AAPL', 'A''s new thesis.', 'supported', ev);
  if ok is distinct from false then
    raise exception 'save_thesis_check with a null user id wrote a row';
  end if;

  -- The table's checks still apply.
  begin
    perform public.save_thesis_check('00000000-0000-4000-8000-00000000000a', 'AAPL', 'A''s new thesis.', 'buy', ev);
    raise exception 'save_thesis_check stored verdict buy';
  exception when check_violation then null;
  end;
  begin
    perform public.save_thesis_check('00000000-0000-4000-8000-00000000000a', 'AAPL', 'A''s new thesis.', 'weakened', '[]');
    raise exception 'save_thesis_check stored array evidence';
  exception when check_violation then null;
  end;
end $$;

reset role;

-- Back as postgres: the refused and failed calls left both rows as they were.
do $$
declare
  ev constant jsonb := '{"items":[{"stance":"against","text":"An officer sold shares.","sourceIds":["edgar:1"]}],"sources":[{"id":"edgar:1","url":"https://www.sec.gov/x"}]}';
begin
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000a' and ticker = 'AAPL'
                   and verdict = 'weakened' and evidence = ev and checked_at = now()) then
    raise exception 'a stale, null-user or failed save_thesis_check call changed A''s stored check';
  end if;
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000b' and ticker = 'MSFT'
                   and verdict = 'supported' and updated_at = '2000-01-01T00:00:00Z') then
    raise exception 'save_thesis_check with A''s id changed user B''s row';
  end if;
end $$;

reset role;
rollback to savepoint pair6;

-- 7. Signed out: no access to the table or the functions.
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

do $$
declare
  n integer;
begin
  begin
    select count(*) into n from public.theses;
    raise exception 'anon could read theses';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.claim_thesis_check('AAPL');
    raise exception 'anon could call claim_thesis_check';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_thesis_check('00000000-0000-4000-8000-00000000000a', 'AAPL', 'x', 'weakened', '{}');
    raise exception 'anon could call save_thesis_check';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

-- 8. Back as postgres: B's row is exactly as seeded.
do $$
begin
  if not exists (select 1 from public.theses
                 where user_id = '00000000-0000-4000-8000-00000000000b' and ticker = 'MSFT'
                   and thesis = 'B''s thesis.' and verdict = 'supported'
                   and dismissed_source_ids = '{}' and check_started_at is null
                   and updated_at = '2000-01-01T00:00:00Z') then
    raise exception 'user B''s thesis was changed';
  end if;
end $$;

rollback;

-- Only reached if every check above passed. The SQL Editor shows the result
-- of the last statement, so this comes after the rollback.
select 'theses RLS: all checks passed' as result;
