import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

// Stored lowercase, so the pending-invite index and the accept check compare equal.
export const inviteEmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

// 32 random bytes as base64url: the secret in an invite link.
export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

// SHA-256 hex digest. Only this is stored or sent to the database.
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type InviteStatus = "pending" | "expired" | "accepted" | "cancelled";

// The fields of a club_invites row that decide its status.
export type InviteTiming = {
  expires_at: string;
  accepted_at: string | null;
  cancelled_at: string | null;
};

// Accepted and cancelled are final and win over expiry. An invite is pending
// only while expires_at is still in the future, as in the database functions.
export function inviteStatus(invite: InviteTiming, now: Date): InviteStatus {
  if (invite.accepted_at !== null) return "accepted";
  if (invite.cancelled_at !== null) return "cancelled";
  return Date.parse(invite.expires_at) > now.getTime() ? "pending" : "expired";
}

// A club_invites row as the app reads it. token_hash is never selected, so a
// stored hash can't leak through the app.
export const inviteRowSchema = z.object({
  id: z.uuid(),
  club_id: z.uuid(),
  email: z.string().nullable(),
  created_by: z.uuid(),
  expires_at: z.iso.datetime({ offset: true }),
  accepted_at: z.iso.datetime({ offset: true }).nullable(),
  accepted_by: z.uuid().nullable(),
  cancelled_at: z.iso.datetime({ offset: true }).nullable(),
  created_at: z.iso.datetime({ offset: true }),
});

export type InviteRow = z.infer<typeof inviteRowSchema>;
