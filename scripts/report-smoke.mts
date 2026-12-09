/**
 * Live smoke test for the reviewed report: EDGAR -> the chosen provider's report writer -> the
 * devil's advocate, for one ticker. Hits the real SEC (about 8 requests) and makes TWO model calls
 * (Gemini spends free quota or developer credits; Claude costs money), so it is NOT part of
 * `npm run test` (Vitest only picks up *.test.ts). Run by hand:
 *
 *   node --env-file=.env.local scripts/report-smoke.mts [TICKER]
 *
 * .env.local needs SEC_USER_AGENT and GEMINI_API_KEY (the default provider), or REPORT_PROVIDER=claude
 * and ANTHROPIC_API_KEY. GEMINI_MODEL and GEMINI_BASE_URL are optional. The writers log one
 * report-usage and one challenge-usage JSON line with tokens and latency. An unknown ticker is
 * rejected as nothing-fetched, with no model calls.
 *
 * Uses Node's built-in TypeScript support, so no extra dependencies (see register-ts-hooks.mjs).
 */
import "./register-ts-hooks.mjs";

const { getEdgarClient } = await import("../lib/data/edgar");
const { EdgarError } = await import("../lib/data/edgar-error");
const { generateReviewedReport } = await import("../lib/agents/report-pipeline");
const { checkReportProvider, getAgentWriters } = await import("../lib/agents/report-provider");
const { getReportSources } = await import("../lib/agents/report-sources");
const { ReportWriterError } = await import("../lib/agents/report-writer-error");

/** SEC data and model output are untrusted: strip control characters so they can't send escape codes. */
function clean(value: string | null): string {
  return value === null ? "-" : value.replace(/[\u0000-\u001f\u007f-\u009f]/g, "");
}

const ticker = process.argv[2] ?? "AAPL";

try {
  getEdgarClient(); // Fails fast on a missing SEC_USER_AGENT.
  const { provider, model } = checkReportProvider(); // Fails fast on missing config, before any SEC requests.
  console.log(`Provider: ${provider} (${clean(model)})`);
  // The same path the report page takes: writers pinned to this provider and model.
  const { writeReport, writeChallenges } = getAgentWriters(provider, model);
  const getSources = getReportSources();

  console.log(`\nAsking ${provider} for the report on ${clean(ticker)}, then the devil's advocate (two calls)...`);
  const result = await generateReviewedReport(ticker, {
    fetchSources: async (symbol) => {
      const sources = await getSources(symbol);
      console.log(`${sources.length} sources fetched`);
      return sources;
    },
    writeReport,
    writeChallenges,
  });

  if (result.status === "rejected") {
    console.log("\nStatus: rejected");
    for (const error of result.errors) console.log(`  - ${clean(JSON.stringify(error))}`);
    process.exit(1);
  }

  const urlById = new Map(result.sources.map((source) => [source.id, source.url]));
  const printSources = (ids: string[]) => {
    for (const id of ids) console.log(`       [${clean(id)}] ${urlById.get(id) ?? "-"}`);
  };

  console.log("\nStatus: ok");
  for (const [label, claims] of [
    ["Bull case", result.report.bull],
    ["Bear case", result.report.bear],
  ] as const) {
    console.log(`\n${label}`);
    claims.forEach((claim, index) => {
      console.log(`  ${index + 1}. ${clean(claim.text)}`);
      printSources(claim.sourceIds);
    });
  }
  console.log("\nChallenges");
  result.challenges.forEach((challenge, index) => {
    console.log(`  ${index + 1}. (${challenge.target.section} claim ${challenge.target.claim}) ${clean(challenge.text)}`);
    printSources(challenge.sourceIds);
  });
  console.log();
} catch (error) {
  if (error instanceof EdgarError) {
    console.error(`\nEdgarError (${error.kind})${error.status ? ` HTTP ${error.status}` : ""}: ${error.message}`);
    for (const issue of error.issues ?? []) console.error(`  - ${issue}`);
    process.exit(1);
  }
  if (error instanceof ReportWriterError) {
    const status = error.status ? ` HTTP ${error.status}` : "";
    console.error(`\nReportWriterError (${error.kind})${status}: ${clean(error.message)}`);
    process.exit(1);
  }
  const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message || error.cause.name})` : "";
  console.error(`\nRequest failed: ${error instanceof Error ? clean(error.message) : String(error)}${cause}`);
  process.exit(1);
}
