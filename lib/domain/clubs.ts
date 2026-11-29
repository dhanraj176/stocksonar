import { z } from "zod";

// Same rule as the database check on clubs.name, after trimming.
export const clubNameSchema = z.string().trim().min(1).max(60);

export const CLUB_ROLES = ["admin", "member"] as const;

export const clubRoleSchema = z.enum(CLUB_ROLES);

export type ClubRole = z.infer<typeof clubRoleSchema>;

// The last-admin rule, also enforced by a database trigger. Only a current
// member can leave or be removed, and an admin only while another admin remains.
export function canLeaveOrBeRemoved(
  members: readonly { user_id: string; role: ClubRole }[],
  userId: string,
): boolean {
  const target = members.find((member) => member.user_id === userId);
  if (!target) return false;
  if (target.role !== "admin") return true;
  return members.some((member) => member.role === "admin" && member.user_id !== userId);
}

// Exactly what the database returns (snake_case). PostgREST sends timestamps
// with a +00:00 offset.
export const clubRowSchema = z.object({
  id: z.uuid(),
  name: clubNameSchema,
  created_by: z.uuid(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
});

export type ClubRow = z.infer<typeof clubRowSchema>;

// One row of list_club_members: a member with their display name (if any).
export const memberRowSchema = z.object({
  user_id: z.uuid(),
  display_name: z.string().nullable(),
  role: clubRoleSchema,
  joined_at: z.iso.datetime({ offset: true }),
});

export type MemberRow = z.infer<typeof memberRowSchema>;
