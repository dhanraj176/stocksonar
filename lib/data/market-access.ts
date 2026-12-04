import "server-only";

/**
 * Finnhub's free plan is for personal use, so market data is limited to an allowlist of Supabase
 * user ids in MARKET_DATA_USER_IDS (comma-separated). Empty or unset means nobody. The variable
 * is read on every call, and an id must match exactly (fail closed).
 */
export function canUseMarketData(userId: string): boolean {
  const allowed = (process.env.MARKET_DATA_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "");
  return userId !== "" && allowed.includes(userId);
}
