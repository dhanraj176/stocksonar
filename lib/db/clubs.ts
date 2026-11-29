import "server-only";
import {
  clubNameSchema,
  clubPositionRowSchema,
  clubRowSchema,
  memberRowSchema,
  type ClubPositionRow,
  type ClubRow,
  type MemberRow,
} from "@/lib/domain/clubs";
import { z } from "zod";
import { requireUser } from "./current-user";
import { createServerSupabase } from "./server";

const CLUB_COLUMNS = "id, name, created_by, created_at, updated_at";

// Creates a club and makes the signed-in user its admin (one RPC, one
// transaction). Returns the new club's id.
export async function createClub(name: string): Promise<string> {
  const parsed = clubNameSchema.parse(name);
  await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("create_club", { p_name: parsed });

  if (error) throw new Error("Could not create the club.", { cause: error });
  return z.uuid().parse(data);
}

// The clubs the signed-in user belongs to. RLS already limits clubs to the
// user's own memberships.
export async function listMyClubs(): Promise<ClubRow[]> {
  await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("clubs").select(CLUB_COLUMNS).order("name");

  if (error) throw new Error("Could not load your clubs.", { cause: error });
  return (data ?? []).map((row) => clubRowSchema.parse(row));
}

// The members of a club with their display names. Empty unless the caller is a
// member: profiles RLS is own-row only, so the database function does the join.
export async function listMembers(clubId: string): Promise<MemberRow[]> {
  const id = z.uuid().parse(clubId);
  await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("list_club_members", { p_club_id: id });

  if (error) throw new Error("Could not load the members.", { cause: error });
  return (data ?? []).map((row: unknown) => memberRowSchema.parse(row));
}

const LAST_ADMIN_MESSAGE = "a club must keep at least one admin";

// Deletes one membership row and says why it failed. The database trigger
// raises LAST_ADMIN_MESSAGE when it would remove a club's last admin.
async function deleteMembership(clubId: string, userId: string, failure: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("club_members")
    .delete()
    .eq("club_id", clubId)
    .eq("user_id", userId)
    .select("user_id");

  if (error) {
    const message = error.message?.includes(LAST_ADMIN_MESSAGE)
      ? "A club must keep at least one admin."
      : failure;
    throw new Error(message, { cause: error });
  }
  // RLS hides rows the caller may not delete, so "nothing deleted" means refused.
  if (!data || data.length === 0) throw new Error(failure);
}

// Admin only: RLS lets the club's admin delete any member of that club.
export async function removeMember(clubId: string, userId: string): Promise<void> {
  const club = z.uuid().parse(clubId);
  const member = z.uuid().parse(userId);
  await requireUser();
  await deleteMembership(club, member, "Could not remove the member.");
}

// Always the signed-in user's own row, never one named by the caller.
export async function leaveClub(clubId: string): Promise<void> {
  const club = z.uuid().parse(clubId);
  const user = await requireUser();
  await deleteMembership(club, user.id, "Could not leave the club.");
}

// One club, or null when it doesn't exist or the user isn't a member: RLS makes
// the two look the same, which is what the page should show as "not found".
export async function getClub(clubId: string): Promise<ClubRow | null> {
  const id = z.uuid().safeParse(clubId);
  await requireUser();
  if (!id.success) return null;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("clubs")
    .select(CLUB_COLUMNS)
    .eq("id", id.data)
    .maybeSingle();

  if (error) throw new Error("Could not load the club.", { cause: error });
  return data ? clubRowSchema.parse(data) : null;
}

// quantity is numeric(18,6); ::text keeps it an exact decimal string.
const CLUB_POSITION_COLUMNS =
  "id, club_id, ticker, quantity::text, cost_basis_cents, source, created_at, updated_at";

// The club's shared portfolio, read-only for now. Members only, through RLS.
export async function listClubPositions(clubId: string): Promise<ClubPositionRow[]> {
  const id = z.uuid().parse(clubId);
  await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("club_positions")
    .select(CLUB_POSITION_COLUMNS)
    .eq("club_id", id)
    .order("ticker");

  if (error) throw new Error("Could not load the club's positions.", { cause: error });
  return (data ?? []).map((row) => clubPositionRowSchema.parse(row));
}
