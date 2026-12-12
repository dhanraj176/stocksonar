-- One thesis ("why I own it") per user per ticker, and its latest check
-- against the filings (#4). A table of its own, so a CSV re-import never
-- touches a thesis. Users read and write only their own rows.
--
-- The check columns (verdict, evidence, checked_at, check_started_at) are
-- written only by the two security definer functions below, never directly by
-- a client: if a client could reset check_started_at or checked_at, it could
-- get around the rate limits and spend the app's model quota.
-- claim_thesis_check is callable by signed-in users, since it can only block
-- a check, never unblock one. save_thesis_check is server only (service_role).

create table public.theses (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Canonical, as parseTicker gives it: BRK-B, never BRK.B.
  ticker text not null check (char_length(ticker) <= 10 and ticker ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'),
  -- char_length counts code points, like the app's thesisLength.
  thesis text not null check (char_length(thesis) between 1 and 500 and thesis ~ '\S'),
  verdict text check (verdict in ('supported', 'mixed', 'weakened', 'insufficient')),
  -- { items: [{ stance, text, sourceIds }], sources: [{ id, url, title? }] }.
  -- zod checks the full shape on every read.
  evidence jsonb check (evidence is null or jsonb_typeof(evidence) = 'object'),
  checked_at timestamptz, -- when the stored check passed
  check_started_at timestamptz, -- when the latest attempt started, passing or not
  dismissed_source_ids text[] not null default '{}',
  created_at timestamptz not null default now(), -- timestamptz is stored in UTC
  updated_at timestamptz not null default now(),
  primary key (user_id, ticker), -- its index also serves the RLS filter on user_id
  -- A check is stored whole or not at all.
  check ((verdict is null) = (checked_at is null) and (verdict is null) = (evidence is null))
);

create trigger theses_set_updated_at
  before update on public.theses
  for each row execute function public.set_updated_at();

-- New text clears the old check and the dismissed sources, so no verdict ever
-- sits on text it wasn't made for. check_started_at stays, so an edit can't
-- reset the 2-minute limit.
create function public.clear_thesis_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.verdict = null;
  new.evidence = null;
  new.checked_at = null;
  new.dismissed_source_ids = '{}';
  return new;
end;
$$;

-- Only triggers should run this function.
revoke execute on function public.clear_thesis_check() from public, anon, authenticated;

create trigger theses_clear_check
  before update on public.theses
  for each row
  when (old.thesis is distinct from new.thesis)
  execute function public.clear_thesis_check();

alter table public.theses enable row level security;

-- Supabase's default privileges grant everything on new tables to anon and
-- authenticated. Start from nothing and grant only what the app needs.
-- PostgREST's upsert (on conflict do update) sets every column in the
-- payload, user_id and ticker included, so those need update privilege too.
-- The update policy's with check stops anyone reassigning user_id.
revoke all on public.theses from anon, authenticated;
grant select, delete on public.theses to authenticated;
grant insert (user_id, ticker, thesis) on public.theses to authenticated;
grant update (user_id, ticker, thesis, dismissed_source_ids) on public.theses to authenticated;

create policy "theses: read own rows" on public.theses
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "theses: insert own rows" on public.theses
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "theses: update own rows" on public.theses
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "theses: delete own rows" on public.theses
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Starts a check for the caller's thesis if the rate limits allow it, using
-- the database clock. Any attempt blocks the next for 2 minutes; a passing
-- check blocks it for 10. Keep these in step with CHECK_RETRY_MS and
-- CHECK_COOLDOWN_MS in lib/domain/thesis.ts. The row lock makes two clicks at
-- once take turns, so only one gets through. No row (no thesis, or someone
-- else's ticker) returns no rows.
create function public.claim_thesis_check(p_ticker text)
returns table (claimed boolean, next_check_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_started timestamptz;
  v_checked timestamptz;
  v_next timestamptz;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select t.check_started_at, t.checked_at into v_started, v_checked
  from public.theses t
  where t.user_id = v_uid and t.ticker = p_ticker
  for update;

  if not found then
    return;
  end if;

  -- greatest ignores nulls; it is null only when neither limit applies.
  v_next := greatest(v_started + interval '2 minutes', v_checked + interval '10 minutes');
  if v_next is not null and v_next > now() then
    return query select false, v_next;
    return;
  end if;

  update public.theses t
  set check_started_at = now()
  where t.user_id = v_uid and t.ticker = p_ticker;

  return query select true, now() + interval '2 minutes';
end;
$$;

revoke execute on function public.claim_thesis_check(text) from public, anon;
grant execute on function public.claim_thesis_check(text) to authenticated;

-- Stores a check that passed every validation in the app, on one user's row,
-- only if the thesis text is still the text that was checked (it may have been
-- edited while the check ran). Returns whether a row was written. The table's
-- checks still apply to what it writes.
--
-- Server only: executable by service_role alone, through the admin client,
-- after requireUser() and every check (schema, citations, verdict rule,
-- advice) has passed. p_user_id comes from requireUser(), never from a form.
-- If authenticated could call it, a user could store a check that skipped
-- those checks (POST /rest/v1/rpc/save_thesis_check).
create function public.save_thesis_check(
  p_user_id uuid,
  p_ticker text,
  p_thesis text,
  p_verdict text,
  p_evidence jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.theses t
  set verdict = p_verdict,
      evidence = p_evidence,
      checked_at = now()
  where t.user_id = p_user_id and t.ticker = p_ticker and t.thesis = p_thesis;

  return found;
end;
$$;

revoke execute on function public.save_thesis_check(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_thesis_check(uuid, text, text, text, jsonb) to service_role;
