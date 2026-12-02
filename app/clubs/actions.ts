"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import {
  acceptEmailInvite,
  acceptLinkInvite,
  cancelInvite,
  createEmailInvite,
  createLinkInvite,
} from "@/lib/db/club-invites";
import { createClub, leaveClub, removeMember } from "@/lib/db/clubs";
import { inviteEmailSchema } from "@/lib/domain/club-invites";
import { clubNameSchema } from "@/lib/domain/clubs";

// What a club form shows: an error, or a short confirmation. `path` carries a
// one-time invite link path ("/join/<token>").
export type ClubFormState = { error: string } | { message: string; path?: string } | undefined;

const INVALID_INVITE = "This invite is invalid or has expired.";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

// Turns a thrown error into form state. Redirects (for example to /login when
// there is no session) must still happen, so they are rethrown. The database
// layer throws friendly messages; a ZodError is an internal failure, so its
// details are not shown.
function failure(error: unknown): { error: string } {
  unstable_rethrow(error);
  if (error instanceof Error && !(error instanceof z.ZodError)) return { error: error.message };
  return { error: "Something went wrong. Try again." };
}

export async function createClubAction(_state: ClubFormState, formData: FormData): Promise<ClubFormState> {
  const name = clubNameSchema.safeParse(field(formData, "name"));
  if (!name.success) return { error: "Club name must be 1 to 60 characters." };

  let clubId: string;
  try {
    clubId = await createClub(name.data);
  } catch (error) {
    return failure(error);
  }
  redirect(`/clubs/${clubId}`);
}

export async function inviteByEmailAction(_state: ClubFormState, formData: FormData): Promise<ClubFormState> {
  const clubId = z.uuid().safeParse(field(formData, "club_id"));
  if (!clubId.success) return { error: "Club not found." };
  const email = inviteEmailSchema.safeParse(field(formData, "email"));
  if (!email.success) return { error: "Enter a valid email address." };

  try {
    await createEmailInvite(clubId.data, email.data);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/clubs/${clubId.data}`);
  return {
    message: `Invite created for ${email.data}. They will see it on their Clubs page when they sign in with that email.`,
  };
}

export async function createInviteLinkAction(_state: ClubFormState, formData: FormData): Promise<ClubFormState> {
  const clubId = z.uuid().safeParse(field(formData, "club_id"));
  if (!clubId.success) return { error: "Club not found." };

  let token: string;
  try {
    ({ token } = await createLinkInvite(clubId.data));
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/clubs/${clubId.data}`);
  return { message: "Copy this link now. It is shown only once.", path: `/join/${token}` };
}

export async function cancelInviteAction(_state: ClubFormState, formData: FormData): Promise<ClubFormState> {
  const clubId = z.uuid().safeParse(field(formData, "club_id"));
  const inviteId = z.uuid().safeParse(field(formData, "invite_id"));
  if (!clubId.success || !inviteId.success) return { error: "Invite not found." };

  try {
    await cancelInvite(inviteId.data);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/clubs/${clubId.data}`);
  return { message: "Invite cancelled." };
}

export async function acceptInviteAction(_state: ClubFormState, formData: FormData): Promise<ClubFormState> {
  const inviteId = z.uuid().safeParse(field(formData, "invite_id"));
  if (!inviteId.success) return { error: INVALID_INVITE };

  let clubId: string;
  try {
    clubId = await acceptEmailInvite(inviteId.data);
  } catch (error) {
    return failure(error);
  }
  redirect(`/clubs/${clubId}`);
}

// Joining through a link is a button press (a POST), never a plain page load,
// so link previews and prefetching can't use up an invite.
export async function joinWithLinkAction(_state: ClubFormState, formData: FormData): Promise<ClubFormState> {
  const token = z.string().trim().min(1).max(200).safeParse(field(formData, "token"));
  if (!token.success) return { error: INVALID_INVITE };

  let clubId: string;
  try {
    clubId = await acceptLinkInvite(token.data);
  } catch (error) {
    return failure(error);
  }
  redirect(`/clubs/${clubId}`);
}

export async function removeMemberAction(_state: ClubFormState, formData: FormData): Promise<ClubFormState> {
  const clubId = z.uuid().safeParse(field(formData, "club_id"));
  const userId = z.uuid().safeParse(field(formData, "user_id"));
  if (!clubId.success || !userId.success) return { error: "Member not found." };

  try {
    await removeMember(clubId.data, userId.data);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/clubs/${clubId.data}`);
  return { message: "Member removed." };
}

export async function leaveClubAction(_state: ClubFormState, formData: FormData): Promise<ClubFormState> {
  const clubId = z.uuid().safeParse(field(formData, "club_id"));
  if (!clubId.success) return { error: "Club not found." };

  try {
    await leaveClub(clubId.data);
  } catch (error) {
    return failure(error);
  }
  redirect("/clubs");
}
