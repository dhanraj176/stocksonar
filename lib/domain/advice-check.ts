/** Words are separated by any whitespace, so a line break or a double space can't hide a phrase. */
const S = String.raw`\s+`;
const READER = String.raw`(?:you|investors)`;
const RATING = String.raw`(?:buy|sell|hold)`;

/**
 * Explicit buy/sell/hold advice. Each pattern is tied to the stock or its shares, or to a reader,
 * so evidence that only sounds like advice passes: "an interest rate hold", "the board recommended
 * selling the unit", "a strong sell-off in the shares".
 */
function advicePatterns(stock: string): string[] {
  return [
    // A reader told to act, or to consider acting.
    String.raw`${READER}${S}(?:should|must|ought${S}to|need${S}to)${S}(?:buy|sell|hold|short|accumulate|trim)`,
    String.raw`${READER}${S}(?:should|could|may${S}want${S}to)${S}consider${S}(?:buying|selling|holding|shorting)`,
    // A recommendation to a reader, or about the stock.
    String.raw`recommend(?:s|ed|ing)?${S}(?:that${S})?${READER}${S}(?:buy|sell|hold|short)`,
    String.raw`recommend(?:s|ed|ing)?${S}(?:buying|selling|holding|shorting)${S}${stock}`,
    // The stock called a rating. Only here does "it" stand for the stock: elsewhere it's too often a unit.
    String.raw`(?:${stock}|it)${S}(?:is|are|looks|remains)${S}(?:a${S})?${RATING}(?!-)`,
    // Rating terms, which are about a stock by definition. (?!-) keeps "sell-off" out.
    String.raw`strong${S}(?:buy|sell)(?!-)`,
    String.raw`(?:buy|sell|hold|outperform|underperform|overweight|underweight)${S}rating`,
    String.raw`price${S}target`,
    // Rating the stock, with the object required, so "rate hold" passes.
    String.raw`rat(?:e|ed|ing)${S}(?:it|${stock})${S}(?:as${S})?(?:a${S})?${RATING}`,
    // Timing advice.
    String.raw`(?:good|bad|right|best)${S}time${S}to${S}(?:buy|sell)${S}${stock}`,
    String.raw`(?:good|bad|right|best)${S}time${S}for${S}${READER}${S}to${S}(?:buy|sell)`,
  ];
}

/**
 * Returns the first advice phrase found in the text, or null. Case-insensitive and anchored on
 * word boundaries. The ticker counts as the stock, with "." and "-" interchangeable (BRK.B, BRK-B).
 */
export function findAdvice(text: string, ticker: string): string | null {
  const stock = stockPattern(ticker);
  const patterns = advicePatterns(stock).map((pattern) => String.raw`\b${pattern}\b`);
  const match = new RegExp(patterns.join("|"), "i").exec(text);
  return match ? match[0] : null;
}

function stockPattern(ticker: string): string {
  const shares = String.raw`(?:the${S})?(?:stock|shares)`;
  const symbol = ticker.trim();
  if (!symbol) return `(?:${shares})`;
  const escaped = Array.from(symbol)
    .map((char) => (char === "." || char === "-" ? "[.-]" : char.replace(/[\\^$*+?()[\]{}|/]/g, "\\$&")))
    .join("");
  return `(?:${shares}|${escaped})`;
}
