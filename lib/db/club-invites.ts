import "server-only";
import { z } from "zod";
import {
  generateInviteToken,
  hashInviteToken,
  inviteEmailSchema,
  inviteRowSchema,
  type InviteRow,
} from "@/lib/domain/club-invites";
import { requireUser } from "./current-user";
import { createServerSupabase } from "./server";

// Never token_hash.
const INVITE_COLUMNS =
  "id, club_id, email, created_by, expires_at, accepted_at, accepted_by, cancelled_at, created_at";

// Invites an email address to a club. Inviting the same address again cancels
// the old pending invite first (the database allows one per club and address).
// Only the club's admin can do this; RLS refuses anyone else.
export async function createEmailInvite(clubId: string, email: string): Promise<InviteRow> {
  const id = z.uuid().parse(clubId);
  const address = inviteEmailSchema.parse(email);
  const user = await requireUser();
  const supabase = await createServerSupabase();

  const { error: cancelError } = await supabase
    .from("club_invites")
    .update({ cancelled_at: new Date().toISOString() })
    .eq("club_id", id)
    .eq("email", address)
    .is("accepted_at", null)
    .is("cancelled_at", null);
  if (cancelError) throw new Error("Could not create the invite.", { cause: cancelError });

  const { data, error } = await supabase
    .from("club_invites")
    .insert({ club_id: id, email: address, created_by: user.id })
    .select(INVITE_COLUMNS)
    .single();
  if (error) throw new Error("Could not create the invite.", { cause: error });
  return inviteRowSchema.parse(data);
}

// Creates a shareable invite link. The raw token is returned here, once, for
// the admin to copy; only its SHA-256 hash is stored, so it can't be shown again.
export async function createLinkInvite(clubId: string): Promise<{ invite: InviteRow; token: string }> {
  const id = z.uuid().parse(clubId);
  const user = await requireUser();
  const supabase = await createServerSupabase();
  const token = generateInviteToken();

  const { data, error } = await supabase
    .from("club_invites")
    .insert({ club_id: id, token_hash: hashInviteToken(token), created_by: user.id })
    .select(INVITE_COLUMNS)
    .single();
  if (error) throw new Error("Could not create the invite link.", { cause: error });
  return { invite: inviteRowSchema.parse(data), token };
}

// Cancels a pending invite. Throws when nothing changed: the caller isn't the
// club's admin (RLS hides the row), or the invite was already used or cancelled.
export async function cancelInvite(inviteId: string): Promise<void> {
  const id = z.uuid().parse(inviteId);
  await requireUser();
  const supabase = await createServerSupabase();

  const { data, error } = await supabase
    .from("club_invites")
    .update({ cancelled_at: new Date().toISOString() })
    .eq("id", id)
    .is("accepted_at", null)
    .is("cancelled_at", null)
    .select("id");
  if (error) throw new Error("Could not cancel the invite.", { cause: error });
  if (!data || data.length === 0) throw new Error("Could not cancel the invite.");
}
