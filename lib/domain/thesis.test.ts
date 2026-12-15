import { describe, expect, it } from "vitest";
import {
  CHECK_COOLDOWN_MS,
  CHECK_DAY_MS,
  CHECK_RETRY_MS,
  MAX_CHECKS_PER_DAY,
  MAX_EVIDENCE_ITEMS,
  MAX_THESES_PER_USER,
  MAX_THESIS_CHARS,
  nextCheckAt,
  thesisBadge,
  thesisLength,
  thesisRowSchema,
  thesisTextSchema,
  verdictLine,
  VERDICTS,
} from "./thesis";

const evidence = {
  items: [{ stance: "against", text: "An officer sold shares.", sourceIds: ["edgar:1"] }],
  sources: [{ id: "edgar:1", url: "https://www.sec.gov/x", title: "Form 4 filed 2026-10-01" }],
};

/** Exactly what PostgREST returns for a checked row (timestamps with a +00:00 offset). */
const checkedRow = {
  user_id: "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11",
  ticker: "BRK-B",
  thesis: "Insiders keep buying.",
  verdict: "weakened",
  evidence,
  checked_at: "2026-12-12T14:00:20.123456+00:00",
  check_started_at: "2026-12-12T14:00:00.123456+00:00",
  dismissed_source_ids: ["edgar:9"],
  created_at: "2026-12-12T13:00:00.123456+00:00",
  updated_at: "2026-12-12T14:00:20.123456+00:00",
};

const uncheckedRow = {
  ...checkedRow,
  verdict: null,
  evidence: null,
  checked_at: null,
  check_started_at: null,
  dismissed_source_ids: [],
};

describe("VERDICTS", () => {
  it("lists the four verdicts the database allows", () => {
    expect(VERDICTS).toEqual(["supported", "mixed", "weakened", "insufficient"]);
  });
});

describe("thesisLength", () => {
  it("counts code points, like Postgres char_length", () => {
    expect(thesisLength("😀a")).toBe(2);
    expect(thesisLength("")).toBe(0);
  });
});

describe("thesisTextSchema", () => {
  it("trims the text", () => {
    expect(thesisTextSchema.parse("  Insiders keep buying.\n")).toBe("Insiders keep buying.");
  });

  it.each(["", "   ", "\n\t "])("refuses empty or blank text %j", (text) => {
    expect(thesisTextSchema.safeParse(text).success).toBe(false);
  });

  it("accepts 500 characters and 500 emoji", () => {
    expect(MAX_THESIS_CHARS).toBe(500);
    expect(thesisTextSchema.safeParse("a".repeat(500)).success).toBe(true);
    expect(thesisTextSchema.safeParse("😀".repeat(500)).success).toBe(true);
  });

  it("refuses 501 characters and 501 emoji", () => {
    expect(thesisTextSchema.safeParse("a".repeat(501)).success).toBe(false);
    expect(thesisTextSchema.safeParse("😀".repeat(501)).success).toBe(false);
  });

  it("measures after trimming", () => {
    expect(thesisTextSchema.safeParse(`  ${"a".repeat(500)}  `).success).toBe(true);
  });
});

describe("the per-user limits (mirrored from 20261212010000_thesis_limits.sql)", () => {
  it("allows 10 checks in 24 hours and 30 theses per user", () => {
    expect(MAX_CHECKS_PER_DAY).toBe(10);
    expect(CHECK_DAY_MS).toBe(24 * 60 * 60_000);
    expect(MAX_THESES_PER_USER).toBe(30);
  });
});

describe("thesisTextSchema and invisible characters", () => {
  it.each([
    ["U+202A left-to-right embedding", "‪"],
    ["U+202B right-to-left embedding", "‫"],
    ["U+202C pop directional formatting", "‬"],
    ["U+202D left-to-right override", "‭"],
    ["U+202E right-to-left override", "‮"],
    ["U+2066 left-to-right isolate", "⁦"],
    ["U+2067 right-to-left isolate", "⁧"],
    ["U+2068 first strong isolate", "⁨"],
    ["U+2069 pop directional isolate", "⁩"],
    ["U+200E left-to-right mark", "‎"],
    ["U+200F right-to-left mark", "‏"],
    ["U+061C Arabic letter mark", "؜"],
    ["U+200B zero-width space", "​"],
    ["U+200C zero-width non-joiner", "‌"],
    ["U+200D zero-width joiner", "‍"],
    ["U+2060 word joiner", "⁠"],
    ["U+FEFF zero-width no-break space", "﻿"],
  ])("refuses a thesis containing %s", (_name, char) => {
    const result = thesisTextSchema.safeParse(`Insiders keep ${char}buying.`);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Remove invisible or text-direction characters from your thesis.");
  });

  it("refuses a thesis that is only a zero-width space, which a blank check would miss", () => {
    expect(thesisTextSchema.safeParse("​").success).toBe(false);
  });

  it.each([
    "Revenue grows 8% (FY2026) — margins too.",
    "Ventas de café ↑",
    "半導体の需要が伸びる",
    "Strong 📈 quarter",
  ])("accepts ordinary text %j", (text) => {
    expect(thesisTextSchema.safeParse(text).success).toBe(true);
  });
});

describe("nextCheckAt", () => {
  it("uses 2 minutes after any attempt and 10 after a passing check", () => {
    expect(CHECK_RETRY_MS).toBe(2 * 60_000);
    expect(CHECK_COOLDOWN_MS).toBe(10 * 60_000);
  });

  it("gives 2 minutes after a failed attempt alone", () => {
    expect(nextCheckAt("2026-12-12T14:00:00+00:00", null)).toBe("2026-12-12T14:02:00.000Z");
  });

  it("gives 10 minutes after a passing check", () => {
    expect(nextCheckAt("2026-12-12T14:00:00+00:00", "2026-12-12T14:00:20+00:00")).toBe("2026-12-12T14:10:20.000Z");
  });

  it("gives the later limit when a newer attempt failed after an old passing check", () => {
    // The pass allows 14:10; the attempt at 14:09 then blocks until 14:11.
    expect(nextCheckAt("2026-12-12T14:09:00+00:00", "2026-12-12T14:00:00+00:00")).toBe("2026-12-12T14:11:00.000Z");
  });

  it("gives null when neither limit applies", () => {
    expect(nextCheckAt(null, null)).toBeNull();
  });
});

describe("verdictLine", () => {
  it.each([
    ["supported", "The filings support your thesis"],
    ["mixed", "The filings are mixed on your thesis"],
    ["weakened", "The filings weaken your thesis"],
    ["insufficient", "There isn't enough in the filings to judge it."],
  ] as const)("gives the fixed line for %s", (verdict, line) => {
    expect(verdictLine(verdict)).toBe(line);
  });
});

describe("thesisBadge", () => {
  it.each([
    ["weakened", "Thesis weakened", "danger"],
    ["mixed", "Thesis mixed", "muted"],
    ["supported", "Thesis supported", "success"],
    ["insufficient", "Not enough evidence", "muted"],
    [null, "Not checked", "muted"],
  ] as const)("gives %s the badge %j (%s)", (verdict, label, tone) => {
    expect(thesisBadge(verdict)).toEqual({ kind: "badge", label, tone });
  });

  it("asks for a thesis when there is none", () => {
    expect(thesisBadge("none")).toEqual({ kind: "add" });
  });
});

describe("thesisRowSchema", () => {
  it("accepts a checked row as PostgREST returns it", () => {
    expect(thesisRowSchema.parse(checkedRow)).toEqual(checkedRow);
  });

  it("accepts an unchecked row", () => {
    expect(thesisRowSchema.parse(uncheckedRow)).toEqual(uncheckedRow);
  });

  it("accepts a source with no title", () => {
    const row = {
      ...checkedRow,
      evidence: { ...evidence, sources: [{ id: "edgar:1", url: "https://www.sec.gov/x" }] },
    };
    expect(thesisRowSchema.safeParse(row).success).toBe(true);
  });

  it(`refuses more than ${MAX_EVIDENCE_ITEMS} evidence items`, () => {
    const items = Array.from({ length: MAX_EVIDENCE_ITEMS + 1 }, () => evidence.items[0]);
    expect(thesisRowSchema.safeParse({ ...checkedRow, evidence: { ...evidence, items } }).success).toBe(false);
  });

  it.each([
    ["an unknown stance", { ...evidence, items: [{ ...evidence.items[0], stance: "neutral" }] }],
    ["an item with no sources", { ...evidence, items: [{ ...evidence.items[0], sourceIds: [] }] }],
    ["missing sources", { items: evidence.items }],
    ["an array", [evidence.items[0]]],
  ])("refuses evidence with %s", (_name, bad) => {
    expect(thesisRowSchema.safeParse({ ...checkedRow, evidence: bad }).success).toBe(false);
  });

  it("refuses an unknown verdict", () => {
    expect(thesisRowSchema.safeParse({ ...checkedRow, verdict: "buy" }).success).toBe(false);
  });

  it.each(["BRK.B", "brk-b", "A--B"])("refuses the non-canonical ticker %j", (ticker) => {
    expect(thesisRowSchema.safeParse({ ...checkedRow, ticker }).success).toBe(false);
  });

  it.each([
    ["a verdict without evidence", { ...checkedRow, evidence: null }],
    ["a verdict without checked_at", { ...checkedRow, checked_at: null }],
    ["evidence without a verdict", { ...checkedRow, verdict: null }],
  ])("refuses %s", (_name, row) => {
    expect(thesisRowSchema.safeParse(row).success).toBe(false);
  });

  it("refuses a thesis over 500 characters", () => {
    expect(thesisRowSchema.safeParse({ ...uncheckedRow, thesis: "a".repeat(501) }).success).toBe(false);
  });
});
