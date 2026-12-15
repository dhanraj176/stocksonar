import { describe, expect, it } from "vitest";
import { EdgarError } from "@/lib/data/edgar-error";
import { failureCodeOf, readFailureCode, rejectionCode, ReportFailure } from "./report-failure";
import { ReportWriterError, type ReportWriterErrorKind } from "./report-writer-error";

describe("ReportFailure", () => {
  it("carries its code in the digest and the message, and keeps the cause", () => {
    const cause = new Error("upstream said no");
    const failure = new ReportFailure("busy", { cause });

    expect(failure).toBeInstanceOf(Error);
    expect(failure.code).toBe("busy");
    expect(failure.digest).toBe("stocksonar-report:busy");
    expect(failure.message).toBe("busy");
    expect(failure.cause).toBe(cause);
  });
});

describe("failureCodeOf", () => {
  it.each<[ReportWriterErrorKind, string]>([
    ["quota", "busy"],
    ["unavailable", "busy"],
    ["config", "failed"],
    ["refusal", "failed"],
    ["truncated", "failed"],
    ["invalid-input", "failed"],
    ["api", "failed"],
  ])("maps a ReportWriterError %s to %s", (kind, code) => {
    expect(failureCodeOf(new ReportWriterError(kind, "details"))).toBe(code);
  });

  it("maps an EDGAR http, timeout or response error to sec-unavailable", () => {
    expect(failureCodeOf(new EdgarError("http", "503 from sec.gov", { status: 503 }))).toBe("sec-unavailable");
    expect(failureCodeOf(new EdgarError("invalid-response", "bad shape"))).toBe("sec-unavailable");
    expect(failureCodeOf(new EdgarError("timeout", "SEC request timed out"))).toBe("sec-unavailable");
  });

  it("maps an EDGAR config error to failed, since EDGAR itself is fine", () => {
    expect(failureCodeOf(new EdgarError("config", "SEC_USER_AGENT is not set"))).toBe("failed");
  });

  it("maps anything else to failed", () => {
    expect(failureCodeOf(new Error("boom"))).toBe("failed");
    expect(failureCodeOf("boom")).toBe("failed");
    expect(failureCodeOf(undefined)).toBe("failed");
  });

  it("keeps the code of a ReportFailure", () => {
    expect(failureCodeOf(new ReportFailure("not-found"))).toBe("not-found");
  });
});

describe("rejectionCode", () => {
  it("gives not-found when nothing was fetched", () => {
    expect(rejectionCode([{ reason: "nothing-fetched" }])).toBe("not-found");
  });

  it.each([
    ["a malformed report", { reason: "malformed-report" as const, issues: ["bull: required"] }],
    ["a citation error", { section: "bull" as const, claim: 1, reason: "no-sources" as const }],
    ["an advice hit", { reason: "advice" as const, section: "bear" as const, claim: 2, phrase: "strong sell" }],
    ["malformed challenges", { reason: "malformed-challenges" as const, issues: ["challenges: too big"] }],
    ["a bad challenge", { section: "challenges" as const, challenge: 1, reason: "unknown-target" as const }],
  ])("gives rejected for %s", (_label, error) => {
    expect(rejectionCode([error])).toBe("rejected");
  });
});

describe("readFailureCode", () => {
  it("reads the code from a digest-only error, like the one Next hands back from a cache", () => {
    const fromCache = Object.assign(new Error("An error occurred in the Server Components render."), {
      digest: "stocksonar-report:not-found",
    });
    expect(readFailureCode(fromCache)).toBe("not-found");
  });

  it("reads the code from a ReportFailure", () => {
    expect(readFailureCode(new ReportFailure("sec-unavailable"))).toBe("sec-unavailable");
  });

  it.each([
    ["an unknown code", Object.assign(new Error("x"), { digest: "stocksonar-report:nope" })],
    ["another digest", Object.assign(new Error("x"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" })],
    ["no digest", new ReportWriterError("quota", "quota")],
    ["a non-string digest", Object.assign(new Error("x"), { digest: 42 })],
    ["null", null],
    ["a string", "stocksonar-report:busy"],
  ])("gives failed for %s", (_label, error) => {
    expect(readFailureCode(error)).toBe("failed");
  });

  it("never passes on the error's message", () => {
    const leaky = new Error("GET https://data.sec.gov/x?key=sk-secret-123 failed");
    const code = readFailureCode(leaky);
    expect(code).toBe("failed");
    expect(code).not.toContain("https://");
    expect(code).not.toContain("sk-secret-123");
  });
});
