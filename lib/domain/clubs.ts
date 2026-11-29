import { z } from "zod";

// Same rule as the database check on clubs.name, after trimming.
export const clubNameSchema = z.string().trim().min(1).max(60);
