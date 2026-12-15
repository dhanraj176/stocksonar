-- Per-user limits and size caps for theses (#4), from the security review of
-- 20261212000000_create_theses.sql (docs/security/review-thesis-migration.md).
-- That migration is applied and is never edited; this one changes it.
--
-- The per-ticker limits (2 minutes after any attempt, 10 after a passing
-- check) live on the thesis row, so deleting and re-inserting a thesis, or
-- checking many tickers, got around them. A per-user log that survives
-- deletes now caps every user at 10 checks in 24 hours, and a user can have
-- at most 30 theses. Keep the numbers in step with MAX_CHECKS_PER_DAY,
-- CHECK_DAY_MS and MAX_THESES_PER_USER in lib/domain/thesis.ts.

-- 1. The per-user log of check attempts. Written only by claim_thesis_check
-- (security definer). RLS on with no policies and no grants, so no client can
-- read, forge or delete an event. Deleting a thesis doesn't touch it.
create table public.thesis_check_events (
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null default now()
);

create index thesis_check_events_user_started on public.thesis_check_events (user_id, started_at desc);

alter table public.thesis_check_events enable row level security;

revoke all on public.thesis_check_events from anon, authenticated;

-- 2. claim_thesis_check: the per-ticker limits as before, then the per-user
-- cap. It now also says which limit refused it (limited_by: 'ticker' or
-- 'daily'), so the app can explain. A function's result columns can't change
-- in place, so it is dropped and created again, with the same grants.
drop function public.claim_thesis_check(text);

create function public.claim_thesis_check(p_ticker text)
returns table (claimed boolean, next_check_at timestamptz, limited_by text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_started timestamptz;
  v_checked timestamptz;
  v_next timestamptz;
  v_recent integer;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- One claim at a time per user, so parallel claims on different tickers
  -- can't all pass the daily count.
  perform pg_advisory_xact_lock(hashtext('thesis-check:' || v_uid::text));

  select t.check_started_at, t.checked_at into v_started, v_checked
  from public.theses t
  where t.user_id = v_uid and t.ticker = p_ticker
  for update;

  if not found then
    return;
  end if;

  -- Per ticker: 2 minutes after any attempt, 10 after a passing check.
  -- greatest ignores nulls; it is null only when neither limit applies.
  v_next := greatest(v_started + interval '2 minutes', v_checked + interval '10 minutes');
  if v_next is not null and v_next > now() then
    return query select false, v_next, 'ticker'::text;
    return;
  end if;

  -- Per user: at most 10 attempts in 24 hours, on any tickers. Older events
  -- no longer count, so they're dropped and the log stays small.
  delete from public.thesis_check_events e
  where e.user_id = v_uid and e.started_at <= now() - interval '24 hours';

  select count(*) into v_recent
  from public.thesis_check_events e
  where e.user_id = v_uid;

  if v_recent >= 10 then
    -- Allowed again when the 10th most recent attempt is 24 hours old.
    select e.started_at + interval '24 hours' into v_next
    from public.thesis_check_events e
    where e.user_id = v_uid
    order by e.started_at desc
    offset 9
    limit 1;
    return query select false, v_next, 'daily'::text;
    return;
  end if;

  insert into public.thesis_check_events (user_id, started_at) values (v_uid, now());

  update public.theses t
  set check_started_at = now()
  where t.user_id = v_uid and t.ticker = p_ticker;

  return query select true, now() + interval '2 minutes', null::text;
end;
$$;

revoke execute on function public.claim_thesis_check(text) from public, anon;
grant execute on function public.claim_thesis_check(text) to authenticated;

-- 3. At most 30 theses per user. Counts the user's other tickers, because a
-- before insert trigger also fires for an upsert of an existing row (saving
-- an edit), which must keep working at the cap. Runs with the caller's
-- rights, so RLS limits the count to the caller's own rows. The lock makes
-- two inserts at once take turns, so they can't both squeeze in.
create function public.limit_theses_per_user()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('theses:' || new.user_id::text));
  if (select count(*) from public.theses t
      where t.user_id = new.user_id and t.ticker <> new.ticker) >= 30 then
    raise exception 'a user can have at most 30 theses' using errcode = '54000';
  end if;
  return new;
end;
$$;

-- Only the trigger should run this function.
revoke execute on function public.limit_theses_per_user() from public, anon, authenticated;

create trigger theses_limit_per_user
  before insert on public.theses
  for each row execute function public.limit_theses_per_user();

-- 4. Size caps: evidence under 16 KB, at most 100 dismissed source ids.
alter table public.theses
  add constraint theses_evidence_size check (evidence is null or pg_column_size(evidence) < 16384),
  add constraint theses_dismissed_count check (cardinality(dismissed_source_ids) <= 100);

-- 5. A ticker change clears the check too, so no ticker shows evidence about
-- another company's filings.
drop trigger theses_clear_check on public.theses;

create trigger theses_clear_check
  before update on public.theses
  for each row
  when (old.thesis is distinct from new.thesis or old.ticker is distinct from new.ticker)
  execute function public.clear_thesis_check();
