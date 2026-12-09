/**
 * Form 4 transaction codes in plain words, from the SEC's list (General Instruction 8 of Form 4).
 * Worded so a report can't overstate a trade: S is "open-market or private", and F, shares
 * withheld for tax, is never called a sale.
 */
const TRANSACTION_CODES: Record<string, string> = {
  P: "open-market or private purchase",
  S: "open-market or private sale",
  V: "transaction reported voluntarily, earlier than required",
  A: "grant or award",
  D: "disposition to the issuer",
  F: "shares withheld or delivered to pay tax or an exercise price",
  I: "discretionary transaction",
  M: "exercise or conversion of a derivative under Rule 16b-3",
  C: "conversion of a derivative",
  E: "expiration of a short derivative position",
  H: "expiration or cancellation of a long derivative position",
  O: "exercise of an out-of-the-money derivative",
  X: "exercise of an in-the-money or at-the-money derivative",
  G: "gift",
  L: "small acquisition",
  W: "acquisition or disposition by will or inheritance",
  Z: "deposit into or withdrawal from a voting trust",
  J: "other acquisition or disposition",
  K: "equity swap or similar transaction",
  U: "disposition in a tender of shares in a change of control",
};

export function describeTransactionCode(code: string): string {
  return Object.hasOwn(TRANSACTION_CODES, code) ? TRANSACTION_CODES[code] : "code not in the SEC's list";
}
