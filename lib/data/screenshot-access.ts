import "server-only";

/**
 * Screenshot import sends a user's image to a model provider, so it is limited to an allowlist of
 * Supabase user ids in SCREENSHOT_IMPORT_USER_IDS (comma-separated) until the provider's data-use
 * terms are confirmed and a rate limit exists. Empty or unset means nobody. The variable is read
 * on every call, and an id must match exactly (fail closed).
 */
export function canImportScreenshots(userId: string): boolean {
  const allowed = (process.env.SCREENSHOT_IMPORT_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "");
  return userId !== "" && allowed.includes(userId);
}
