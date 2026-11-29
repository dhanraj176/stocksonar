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
