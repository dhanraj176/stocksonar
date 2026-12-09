import { afterEach, describe, expect, it, vi } from "vitest";
import { logReportUsage, trackUsage, type ReportUsage } from "./report-usage";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("logReportUsage", () => {
  it("writes the usage as one JSON line through console.info", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const usage: ReportUsage = {
      event: "report-usage",
      provider: "gemini",
      model: "gemini-test-model",
      inputTokens: 2100,
      outputTokens: 450,
      reasoningTokens: 30,
      latencyMs: 250,
      outcome: "ok",
    };

    logReportUsage(usage);

    expect(info).toHaveBeenCalledTimes(1);
    const [line] = info.mock.calls[0];
    expect(typeof line).toBe("string");
    expect(line).not.toContain("\n");
    expect(JSON.parse(line as string)).toEqual(usage);
  });
});

describe("trackUsage's event", () => {
  const context = { provider: "gemini", model: "gemini-test-model", now: () => 0 };

  it("logs report-usage by default", async () => {
    const log = vi.fn();

    await trackUsage({ ...context, log }, async () => "ok");

    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: "report-usage" }));
  });

  it("logs the event it is given", async () => {
    const log = vi.fn();

    await trackUsage({ ...context, log, event: "challenge-usage" }, async () => "ok");

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: "challenge-usage", outcome: "ok" }));
  });
});
