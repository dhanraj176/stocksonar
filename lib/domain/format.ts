/**
 * Formats integer cents as dollars: 123456 -> "$1,234.56", -5 -> "-$0.05".
 * With `signed`, a positive amount gets a leading "+" (for gain/loss); zero never gets a sign.
 */
export function formatCents(cents: number, options: { signed?: boolean } = {}): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`Not an integer number of cents: ${cents}`);
  }
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const remainder = (abs % 100).toString().padStart(2, "0");
  const sign = cents < 0 ? "-" : options.signed && cents > 0 ? "+" : "";
  return `${sign}$${dollars}.${remainder}`;
}

/**
 * Formats integer basis points as a percentage: 1234 -> "12.34%". With `signed`, a positive
 * value gets a leading "+"; zero never gets a sign.
 */
export function formatBps(bps: number, options: { signed?: boolean } = {}): string {
  if (!Number.isSafeInteger(bps)) {
    throw new RangeError(`Not an integer number of basis points: ${bps}`);
  }
  const abs = Math.abs(bps);
  const whole = Math.floor(abs / 100);
  const remainder = (abs % 100).toString().padStart(2, "0");
  const sign = bps < 0 ? "-" : options.signed && bps > 0 ? "+" : "";
  return `${sign}${whole}.${remainder}%`;
}

/**
 * Formats non-negative integer basis points as a whole percent, rounding half up: 6000 -> "60%",
 * 4550 -> "46%". Integer math only. Throws RangeError for anything else.
 */
export function formatWholePercent(bps: number): string {
  if (!Number.isSafeInteger(bps) || bps < 0) {
    throw new RangeError(`Not a non-negative integer number of basis points: ${bps}`);
  }
  return `${Math.floor((bps + 50) / 100)}%`;
}

/** Formats a timestamp as UTC to the minute: "2026-12-02 14:31 UTC". Throws RangeError if invalid. */
export function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Not a timestamp: ${JSON.stringify(iso)}`);
  }
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/**
 * Trims trailing zeros and a dangling dot from a quantity string: "10.000000" -> "10",
 * "2.500000" -> "2.5". String operations only, so no float ever touches the digits.
 * Throws RangeError for anything but a plain non-negative decimal.
 */
export function formatShares(quantity: string): string {
  if (!/^\d+(\.\d+)?$/.test(quantity)) {
    throw new RangeError(`Not a plain quantity: ${JSON.stringify(quantity)}`);
  }
  return quantity.includes(".") ? quantity.replace(/0+$/, "").replace(/\.$/, "") : quantity;
}
