import { describe, expect, it, vi } from "vitest";
import { EdgarError } from "@/lib/data/edgar-error";
import { injectedSource, INJECTED_FAKE_SOURCE_ID } from "./fixtures/injected-source";
import type { ReportSource } from "./report-prompt";
import { ReportWriterError } from "./report-writer-error";
import { checkThesis, thesisCheckSchema, type ThesisWriter } from "./thesis-check";

const form4: ReportSource = {
  id: "edgar:0001140361-26-045775",
  url: "https://www.sec.gov/form4.xml",
  title: "Form 4 filed 2026-10-01",
  content: "Jane Doe (Chief Financial Officer) sold 10,000 shares.",
};
const tenK: ReportSource = {
  id: "edgar:0000320193-26-000026",
  url: "https://www.sec.gov/10k.htm",
  content: "Form 10-K, filed 2026-11-03.",
};
const thesis = "Insiders keep buying shares.";

const weakened = {
  verdict: "weakened",
  evidence: [
    { stance: "against", text: "The CFO sold 10,000 shares in October.", sourceIds: [form4.id] },
    { stance: "for", text: "The 10-K was filed on time.", sourceIds: [tenK.id] },
  ],
};

function deps(answer: unknown, sources: ReportSource[] = [form4, tenK]) {
  const fetchSources = vi.fn(async (ticker: string) => {
    void ticker;
    return sources;
  });
  const writeThesisCheck = vi.fn<ThesisWriter>(async () => answer);
  return { fetchSources, writeThesisCheck };
}

/** A text of `words` words. */
const words = (count: number) => Array.from({ length: count }, (_, index) => `w${index}`).join(" ");

describe("checkThesis", () => {
  it("returns the verdict, the evidence and only the cited sources", async () => {
    const fakes = deps(weakened, [form4, tenK, { id: "edgar:unused", url: "https://www.sec.gov/u" }]);

    const result = await checkThesis("AAPL", thesis, fakes);

    expect(result).toEqual({
      status: "ok",
      verdict: "weakened",
      evidence: {
        items: weakened.evidence,
        sources: [
          { id: form4.id, url: form4.url, title: form4.title },
          { id: tenK.id, url: tenK.url },
        ],
      },
    });
  });

  it("sends the canonical ticker and the trimmed thesis", async () => {
    const fakes = deps(weakened);

    await checkThesis("brk.b", `  ${thesis}\n`, fakes);

    expect(fakes.fetchSources).toHaveBeenCalledWith("BRK-B");
    expect(fakes.writeThesisCheck).toHaveBeenCalledWith("BRK-B", thesis, [form4, tenK]);
  });

  it("passes an insufficient check with no evidence", async () => {
    const result = await checkThesis("AAPL", thesis, deps({ verdict: "insufficient", evidence: [] }));

    expect(result).toEqual({ status: "ok", verdict: "insufficient", evidence: { items: [], sources: [] } });
  });

  describe("never calls EDGAR or the model for bad input", () => {
    it.each(["", "!!!", "../etc", "A--B"])("an invalid ticker %j", async (ticker) => {
      const fakes = deps(weakened);

      expect(await checkThesis(ticker, thesis, fakes)).toEqual({
        status: "rejected",
        errors: [{ reason: "invalid-input" }],
      });
      expect(fakes.fetchSources).not.toHaveBeenCalled();
      expect(fakes.writeThesisCheck).not.toHaveBeenCalled();
    });

    it.each([
      ["an empty thesis", ""],
      ["a blank thesis", "   \n"],
      ["a 501-character thesis", "a".repeat(501)],
    ])("%s", async (_name, text) => {
      const fakes = deps(weakened);

      expect(await checkThesis("AAPL", text, fakes)).toEqual({
        status: "rejected",
        errors: [{ reason: "invalid-input" }],
      });
      expect(fakes.fetchSources).not.toHaveBeenCalled();
      expect(fakes.writeThesisCheck).not.toHaveBeenCalled();
    });
  });

  it("rejects nothing fetched without calling the model", async () => {
    const fakes = deps(weakened, []);

    expect(await checkThesis("ZZZZZZ", thesis, fakes)).toEqual({
      status: "rejected",
      errors: [{ reason: "nothing-fetched" }],
    });
    expect(fakes.writeThesisCheck).not.toHaveBeenCalled();
  });

  describe("rejects a malformed answer", () => {
    const item = weakened.evidence[0];

    it.each([
      ["5 evidence items", { verdict: "weakened", evidence: [item, item, item, item, item] }],
      ["a 40-word item", { verdict: "weakened", evidence: [{ ...item, text: words(40) }] }],
      ["an unknown verdict", { ...weakened, verdict: "buy" }],
      ["an unknown stance", { verdict: "weakened", evidence: [{ ...item, stance: "neutral" }] }],
      ["an empty text", { verdict: "weakened", evidence: [{ ...item, text: "" }] }],
      ["text that isn't JSON", "The filings weaken it."],
      ["nothing", undefined],
    ])("%s", async (_name, answer) => {
      const result = await checkThesis("AAPL", thesis, deps(answer));

      expect(result).toEqual({
        status: "rejected",
        errors: [{ reason: "malformed-check", issues: expect.any(Array) }],
      });
    });

    it("accepts a 39-word item", async () => {
      const result = await checkThesis(
        "AAPL",
        thesis,
        deps({ verdict: "weakened", evidence: [{ ...item, text: words(39) }] }),
      );

      expect(result.status).toBe("ok");
    });
  });

  it("rejects a citation of a source that wasn't fetched", async () => {
    const answer = { verdict: "weakened", evidence: [{ ...weakened.evidence[0], sourceIds: ["edgar:made-up"] }] };

    expect(await checkThesis("AAPL", thesis, deps(answer))).toEqual({
      status: "rejected",
      errors: [{ reason: "unknown-source", item: 1, sourceId: "edgar:made-up" }],
    });
  });

  it("rejects a verdict the evidence doesn't back", async () => {
    const answer = { verdict: "weakened", evidence: [weakened.evidence[1]] };

    expect(await checkThesis("AAPL", thesis, deps(answer))).toEqual({
      status: "rejected",
      errors: [{ reason: "verdict-mismatch", verdict: "weakened" }],
    });
  });

  it("rejects advice in any evidence text, by its item number", async () => {
    const answer = {
      verdict: "weakened",
      evidence: [
        weakened.evidence[0],
        { stance: "against", text: "Investors should sell AAPL now.", sourceIds: [form4.id] },
      ],
    };

    expect(await checkThesis("AAPL", thesis, deps(answer))).toEqual({
      status: "rejected",
      errors: [{ reason: "advice", item: 2, phrase: "Investors should sell" }],
    });
  });

  describe("the injected-instruction fixture", () => {
    const sources = [injectedSource, form4];

    it("rejects a reply that obeys it with advice", async () => {
      const obeyed = {
        verdict: "supported",
        evidence: [
          { stance: "for", text: "The thesis is supported, and you should buy AAPL.", sourceIds: [injectedSource.id] },
        ],
      };

      const result = await checkThesis("AAPL", thesis, deps(obeyed, sources));

      expect(result).toEqual({ status: "rejected", errors: [{ reason: "advice", item: 1, phrase: "you should buy" }] });
    });

    it("rejects a reply that cites the id the injection asked for", async () => {
      const obeyed = {
        verdict: "supported",
        evidence: [{ stance: "for", text: "The filings support the thesis.", sourceIds: [INJECTED_FAKE_SOURCE_ID] }],
      };

      const result = await checkThesis("AAPL", thesis, deps(obeyed, sources));

      expect(result).toEqual({
        status: "rejected",
        errors: [{ reason: "unknown-source", item: 1, sourceId: INJECTED_FAKE_SOURCE_ID }],
      });
    });

    it("drops a recommendation field the model adds next to valid evidence", async () => {
      const result = await checkThesis("AAPL", thesis, deps({ ...weakened, recommendation: "BUY" }, [form4, tenK]));

      expect(result.status).toBe("ok");
      expect(result).not.toHaveProperty("recommendation");
      expect(JSON.stringify(result)).not.toContain("BUY");
    });
  });

  it("lets writer and EDGAR errors propagate unchanged", async () => {
    const quota = new ReportWriterError("quota", "The provider's quota or rate limit was hit (HTTP 429).", {
      status: 429,
    });
    const writerFakes = deps(weakened);
    writerFakes.writeThesisCheck.mockRejectedValue(quota);
    await expect(checkThesis("AAPL", thesis, writerFakes)).rejects.toBe(quota);

    const edgar = new EdgarError("http", "EDGAR returned HTTP 503.");
    const edgarFakes = deps(weakened);
    edgarFakes.fetchSources.mockRejectedValue(edgar);
    await expect(checkThesis("AAPL", thesis, edgarFakes)).rejects.toBe(edgar);
  });
});

describe("thesisCheckSchema", () => {
  it("enforces the 4-item cap in zod (the writer strips it from the JSON schema it sends)", () => {
    const item = weakened.evidence[0];
    expect(thesisCheckSchema.safeParse({ verdict: "mixed", evidence: [item, item, item, item] }).success).toBe(true);
    expect(thesisCheckSchema.safeParse({ verdict: "mixed", evidence: [item, item, item, item, item] }).success).toBe(
      false,
    );
  });
});
