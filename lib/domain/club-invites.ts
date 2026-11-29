import { z } from "zod";

// Stored lowercase, so the pending-invite index and the accept check compare equal.
export const inviteEmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
