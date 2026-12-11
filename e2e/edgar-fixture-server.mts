import { readFileSync } from "node:fs";
import { createServer } from "node:http";

// Serves saved SEC responses for the e2e run, so the test makes no live SEC calls. The app points
// at it through EDGAR_BASE_URL. Unknown paths return 404. No dependencies: node:http only.

const PORT = Number(process.env.EDGAR_FIXTURE_PORT ?? 4010);
const FIXTURES = new URL("../lib/data/fixtures/edgar/", import.meta.url);

const read = (name: string) => readFileSync(new URL(name, FIXTURES), "utf8");

const routes: Record<string, { type: string; body: string }> = {
  "/files/company_tickers.json": { type: "application/json", body: read("company-tickers.json") },
  "/files/company_tickers_mf.json": { type: "application/json", body: read("company-tickers-mf.json") },
  "/submissions/CIK0000320193.json": { type: "application/json", body: read("submissions-aapl.json") },
  "/Archives/edgar/data/320193/000114036126045775/form4.xml": { type: "application/xml", body: read("form4-sale.xml") },
  "/Archives/edgar/data/320193/000114036126040127/form4.xml": { type: "application/xml", body: read("form4-award.xml") },
};

createServer((request, response) => {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  const route = routes[path];
  console.log(`[edgar-fixture] ${request.method} ${path} ${route ? 200 : 404}`);
  if (!route) {
    response.writeHead(404).end("Not found");
    return;
  }
  response.writeHead(200, { "content-type": route.type }).end(route.body);
}).listen(PORT, "127.0.0.1", () => console.log(`[edgar-fixture] listening on http://127.0.0.1:${PORT}`));
