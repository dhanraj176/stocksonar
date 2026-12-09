/**
 * Form 4 transaction codes in short plain words, from the SEC's list (General Instruction 8 of
 * Form 4). Short because they go into every Form 4 source line, and worded so a report can't
 * overstate a trade: S is "open-market or private", and F (shares withheld to pay tax or an
 * exercise price) is never called a sale.
 */
const TRANSACTION_CODES: Record<string, string> = {
  P: "open-market or private purchase",
  S: "open-market or private sale",
  V: "voluntary early report",
  A: "grant or award",
  D: "disposition to issuer",
  F: "tax/exercise withholding",
  I: "discretionary transaction",
  M: "derivative exercise/conversion",
  C: "derivative conversion",
  E: "short derivative expiration",
  H: "long derivative expiration/cancellation",
  O: "out-of-the-money derivative exercise",
  X: "in/at-the-money derivative exercise",
  G: "gift",
  L: "small acquisition",
  W: "will/inheritance",
  Z: "voting trust deposit/withdrawal",
  J: "other acquisition/disposition",
  K: "equity swap",
  U: "change-of-control tender",
};

export function describeTransactionCode(code: string): string {
  return Object.hasOwn(TRANSACTION_CODES, code) ? TRANSACTION_CODES[code] : "unlisted code";
}
