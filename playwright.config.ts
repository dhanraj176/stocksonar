import { defineConfig, devices } from "@playwright/test";

const EDGAR_PORT = 4010;

export default defineConfig({
  testDir: "e2e",
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Serves saved SEC responses, so the test makes no request to sec.gov.
      command: "node e2e/edgar-fixture-server.mts",
      url: `http://127.0.0.1:${EDGAR_PORT}/files/company_tickers.json`,
      env: { EDGAR_FIXTURE_PORT: String(EDGAR_PORT) },
      // Piped so each served path shows in the CI log: that is the record of what the app asked for.
      stdout: "pipe",
      reuseExistingServer: !process.env.CI,
    },
    {
      // The production server: the build is a separate step, so Link prefetch happens.
      command: "npm run start",
      url: "http://localhost:3000",
      env: {
        SEC_USER_AGENT: "StockSonar e2e@example.com",
        EDGAR_BASE_URL: `http://127.0.0.1:${EDGAR_PORT}`,
      },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
