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

// All invites of a club, newest first. RLS returns them to the club's admin
// only, so anyone else gets an empty list.
export async function listClubInvites(clubId: string): Promise<InviteRow[]> {
  const id = z.uuid().parse(clubId);
  await requireUser();
  const supabase = await createServerSupabase();

  const { data, error } = await supabase
    .from("club_invites")
    .select(INVITE_COLUMNS)
    .eq("club_id", id)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load the invites.", { cause: error });
  return (data ?? []).map((row) => inviteRowSchema.parse(row));
}

// Pending email invites addressed to the signed-in user. RLS matches the email
// in their token; the filter here states it again.
export async function listMyPendingInvites(): Promise<InviteRow[]> {
  const user = await requireUser();
  if (!user.email) return [];
  const supabase = await createServerSupabase();

  const { data, error } = await supabase
    .from("club_invites")
    .select(INVITE_COLUMNS)
    .eq("email", user.email.toLowerCase())
    .is("accepted_at", null)
    .is("cancelled_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load your invites.", { cause: error });
  return (data ?? []).map((row) => inviteRowSchema.parse(row));
}

// One message for every way an accept can fail (unknown, expired, cancelled,
// used by someone else, wrong email), so ids and tokens can't be probed.
const INVALID_INVITE = "This invite is invalid or has expired.";

// Accepts an email invite addressed to the signed-in user (the database checks
// the confirmed email). Returns the club id.
export async function acceptEmailInvite(inviteId: string): Promise<string> {
  const parsed = z.uuid().safeParse(inviteId);
  await requireUser();
  if (!parsed.success) throw new Error(INVALID_INVITE);

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("accept_email_invite", { p_invite_id: parsed.data });
  if (error) throw new Error(INVALID_INVITE, { cause: error });
  return z.uuid().parse(data);
}

// Accepts an invite link. Only the SHA-256 hash of the token goes to the
// database. Returns the club id.
export async function acceptLinkInvite(token: string): Promise<string> {
  const parsed = z.string().trim().min(1).max(200).safeParse(token);
  await requireUser();
  if (!parsed.success) throw new Error(INVALID_INVITE);

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("accept_link_invite", {
    p_token_hash: hashInviteToken(parsed.data),
  });
  if (error) throw new Error(INVALID_INVITE, { cause: error });
  return z.uuid().parse(data);
}
