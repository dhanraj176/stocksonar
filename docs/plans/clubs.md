# Plan: clubs (closes #6)

Branch: `feat/clubs`. One PR that closes #6. It also provides what #7 (propose and vote) needs: the member list, roles and the membership helpers.

## Acceptance criteria and where each is met

| # | Criterion | Met by |
|---|---|---|
| 1 | Creating a club makes the creator its admin | `create_club(name)` RPC inserts the club and the admin member row in one transaction |
| 2 | Admin invites by email or link, and the invite expires or can be cancelled | `club_invites` table, 7-day expiry, `cancelled_at`, admin-only insert and cancel |
| 3 | Accepting an invite adds the user as a member | `accept_email_invite` and `accept_link_invite` RPCs |
| 4 | Club portfolio and data are visible only to members | `is_club_member()` helper in every select policy. Non-members get zero rows. |
| 5 | Only the admin can invite or remove members | Policies use `is_club_admin()`, plus a last-admin trigger |

## Schema

Migration `supabase/migrations/<ts>_create_clubs.sql`. The table grants follow the positions pattern: revoke all, then grant narrowly.

- **`clubs`**: `id`, `name` (1–60 chars), `created_by` (references profiles), `created_at`, `updated_at`. Authenticated users get select only.
- **`club_members`**: primary key `(club_id, user_id)`, `role` in (`admin`, `member`), `joined_at`. Authenticated users get select and delete only.
  - There is no insert or update grant. Rows are created only by the RPCs.
  - Delete policy: the club's admin, or the row's own user (leaving).
- **`club_invites`**: `id`, `club_id`, `email` (nullable), `token_hash` (nullable, unique), `created_by`, `expires_at` (default now() + 7 days, not client-writable), `accepted_at`, `accepted_by`, `cancelled_at`, `created_at`.
  - A check constraint requires exactly one of `email` or `token_hash`.
  - A partial unique index on `(club_id, lower(email))` where the invite is neither accepted nor cancelled stops duplicate pending email invites.
  - The select policy lets the club's admin see all of the club's invites. It also lets the invitee see their own pending email invites, matched on their auth email.
  - Insert policy: admin only, with `created_by = auth.uid()`.
  - Cancel is an update of `cancelled_at` only, admin only.
- **`club_positions`**: same shape as `positions`, with `club_id` instead of `user_id`, `unique (club_id, ticker)` and the same constraints.
  - Select policy: members.
  - Insert, update and delete policies: admin only.
  - Only a read-only list is shown in the UI. Nothing in #6 writes to it.

### Helpers and RPCs

All are `security definer` with `set search_path = ''`. Execute is revoked from `public` and `anon` and granted to `authenticated`.

- `is_club_member(club_id)` and `is_club_admin(club_id)`: stable, and the only membership checks used in policies, so policies can't recurse.
- `create_club(name)`: returns the club id.
- `accept_email_invite(invite_id)`
  - Requires the invite's email to match the caller's auth email.
  - Also requires a confirmed email (`email_confirmed_at` is set), so nobody can claim an invite by signing up with an unconfirmed address.
- `accept_link_invite(token_hash)`: the server hashes the token and the database never sees the raw token.
- `list_club_members(club_id)`: returns `user_id`, `display_name`, `role`, `joined_at` for members only. This is what #7 needs, because profiles RLS is own-row only.
- `before delete or update` trigger on `club_members`: refuses to remove or demote the last admin. It is skipped when the club row itself is gone, so deleting a club or cascading from a deleted profile still works.

### Accept rules (one atomic update)

A single `update ... where accepted_at is null and cancelled_at is null and expires_at > now()` claims the invite, so concurrent accepts can't both win.

- The caller is already a member: no-op. The club id is returned and the invite is not consumed.
- The same user accepts the same invite again: no-op, returns the club id.
- Any other failure (unknown, expired, cancelled or used by someone else) returns the same generic "invalid or expired invite" error, so tokens can't be probed.

### Caveat: the confirmed-email check depends on #18

The confirmed-email check on email invites only protects us once #18 turns email confirmation back on. While confirmation is off, new accounts are auto-confirmed, so anyone can sign up with an invitee's address and see and accept that invite. **Mention this in the PR description.** Link invites are not affected, because they rely on the secret token.

## Pure domain code

`lib/domain/clubs.ts` and `lib/domain/club-invites.ts`:

- Zod schemas for club names, invite emails and the row shapes.
- `generateInviteToken()` returns a 32-byte random value as base64url.
- `hashInviteToken()` returns a SHA-256 hex digest.
- `inviteStatus(invite, now)` returns `pending`, `expired`, `accepted` or `cancelled`.
- `canLeaveOrBeRemoved()` is the last-admin rule, also enforced in the DB.

## DB layer and app

- `lib/db/clubs.ts`: `createClub`, `listMyClubs`, `getClub`, `listMembers`, `removeMember`, `leaveClub`, `listClubPositions`.
- `lib/db/club-invites.ts`: `createEmailInvite`, `createLinkInvite` (returns the raw token once), `cancelInvite`, `listClubInvites`, `listMyPendingInvites`, `acceptEmailInvite`, `acceptLinkInvite`.
- Routes:
  - `/clubs`: my clubs, a create form, and pending email invites with an Accept button.
  - `/clubs/[id]`: members and roles, admin invite and cancel controls, read-only club positions.
  - `/join/[token]`: requires login, then redirects back via the existing `next` handling. It sets `Referrer-Policy: no-referrer`.
- Server actions use `requireUser` and zod. A dashboard link to `/clubs` comes last.
- Before building the routes, check where the dashboard lives so `/clubs` goes in the matching route group.

## TDD order

Each line is one behaviour with its own `test(red):` and `feat(green):` commit pair. For SQL, the red step adds the check to `supabase/tests/clubs-rls.sql` and it fails against the schema so far. The green step adds the migration part.

**SQL, in `supabase/tests/clubs-rls.sql`:**

1. Tables, constraints and grants exist, and `anon` has nothing.
2. `create_club` makes the caller the admin.
3. Members can read their club. Non-members and `anon` see nothing from `clubs`, `club_members`, `club_positions` or `club_invites`.
4. Only the admin can insert or cancel invites, and the invite constraints hold (exactly one of email or token hash).
5. Accepting an email invite: success, wrong email, unconfirmed email, expired, cancelled.
6. Accepting a link invite: success, single-use, replay by the same user is a no-op, hash only.
7. Accepting while already a member is a no-op and doesn't consume the invite.
8. Only the admin can remove members, and a member can leave.
9. The last admin can't leave or be removed.
10. `list_club_members` works for members only.
11. `club_positions`: members read, only the admin writes, non-members see nothing.

**TypeScript:**

12. `clubNameSchema` and the invite email schema.
13. `generateInviteToken` and `hashInviteToken`.
14. `inviteStatus`.
15. `canLeaveOrBeRemoved`.
16. `createClub` and `listMyClubs`.
17. `listMembers`.
18. `createEmailInvite`.
19. `createLinkInvite` (raw token returned once, hash stored).
20. `cancelInvite`.
21. `listClubInvites` and `listMyPendingInvites`.
22. `acceptEmailInvite` and `acceptLinkInvite` (generic error mapping).
23. `removeMember` and `leaveClub`.
24. Server actions: input validation and error messages.

The pages and the dashboard link are plain feat commits with no red/green pair, as in the import work (`e16b336`).

## Who runs what

- **Claude** runs `npm run test`, `npm run lint`, `npx tsc --noEmit` and `npm run build`. All must pass before the PR.
- **Dhanraj** runs `supabase/tests/clubs-rls.sql` in the Supabase dashboard (SQL Editor → New query → paste → Run). Claude can't reach the database from here. The script ends in `ROLLBACK`, like the existing RLS scripts. It has no output on failure other than the exception naming the failed check, and ends with the row "clubs RLS: all checks passed".
- Because of that, the SQL red and green commits are written but not executed by Claude. The PR description must say the SQL test is awaiting Dhanraj's run and record the result once it's run.

## Decisions

- Multiple admins are allowed by the schema. There is no promote feature, so in practice each club has one admin.
- Email invites also expire after 7 days.
- Re-inviting an email cancels the old pending invite and creates a new one.
- Deleting a club isn't in scope.

## Open questions

None are blocking.
