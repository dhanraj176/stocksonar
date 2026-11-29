import "server-only";
import { clubNameSchema, clubRowSchema, type ClubRow } from "@/lib/domain/clubs";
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
