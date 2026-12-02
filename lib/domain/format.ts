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
