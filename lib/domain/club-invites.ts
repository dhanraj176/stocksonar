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
