import { describe, expect, it } from "vitest";
import { findAdvice } from "./advice-check";

describe("findAdvice", () => {
  describe("rejects explicit advice", () => {
    it.each([
      ["a reader told to buy", "You should buy before earnings.", "You should buy"],
      ["investors told to trim", "Investors must trim exposure.", "Investors must trim"],
      ["a reader told to consider buying", "Investors should consider buying on dips.", "Investors should consider buying"],
      ["a recommendation to sell the shares", "We recommend selling the shares.", "recommend selling the shares"],
      ["a recommendation to buy the ticker", "We recommend buying AAPL now.", "recommend buying AAPL"],
      ["a recommendation that investors act", "The note recommends that investors sell.", "recommends that investors sell"],
      ["the stock called a buy", "Overall, the stock is a buy.", "the stock is a buy"],
      ["the ticker called a buy", "AAPL is a buy at these levels.", "AAPL is a buy"],
      ["'it' called a hold", "On balance it remains a hold.", "it remains a hold"],
      ["a strong buy", "A strong buy on services growth.", "strong buy"],
      ["a strong sell, in capitals", "STRONG SELL.", "STRONG SELL"],
      ["a rating", "Analysts keep a buy rating.", "buy rating"],
      ["a price target", "The price target is $250.", "price target"],
      ["rating it a hold", "We rate it a hold.", "rate it a hold"],
      ["a good time to buy the shares", "Now is a good time to buy the shares.", "good time to buy the shares"],
      ["a good time for investors to sell", "It is a good time for investors to sell.", "good time for investors to sell"],
    ])("%s", (_label, text, phrase) => {
      expect(findAdvice(text, "AAPL")).toBe(phrase);
    });

    it("matches the ticker with . or - for a share class", () => {
      expect(findAdvice("BRK.B is a hold.", "BRK-B")).toBe("BRK.B is a hold");
    });

    it("matches across line breaks and repeated spaces", () => {
      expect(findAdvice("you  should\nbuy", "AAPL")).toBe("you  should\nbuy");
    });
  });

  describe("passes evidence that only sounds like advice", () => {
    it.each([
      "Insiders sold 10,000 shares.",
      "The share buyback continued.",
      "Shareholders approved the plan.",
      "Its holdings grew.",
      "The company buys back stock every quarter.",
      "The hold-out period ended.",
      "Margins narrowed after an interest rate hold.",
      "Borrowing costs rose despite the Fed's rate hold.",
      "The board recommended selling the unit.",
      "Management said it was the right time to sell the division.",
      "A strong sell-off in the shares followed the filing.",
      "AAPL filed its 10-K in November.",
      "It is a holding company.",
      "It holds $50B in cash.",
      "Investors should consider the risks in the 8-K.",
    ])("%s", (text) => {
      expect(findAdvice(text, "AAPL")).toBeNull();
    });
  });
});
