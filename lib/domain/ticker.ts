const MAX_TICKER_LENGTH = 10;

// Letters and digits in groups split by single "-" (after "." becomes "-"): BRK-B, BF-B, AAPL.
const EDGAR_TICKER = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

/**
 * A ticker typed by a user or taken from a URL, in EDGAR's form: trimmed, upper-cased, with
 * "." mapped to "-" (BRK.B and BRK-B both give BRK-B). Null for anything that isn't one.
 */
export function parseTicker(input: string): string | null {
  const ticker = input.trim().toUpperCase().replaceAll(".", "-");
  if (ticker.length > MAX_TICKER_LENGTH || !EDGAR_TICKER.test(ticker)) return null;
  return ticker;
}
