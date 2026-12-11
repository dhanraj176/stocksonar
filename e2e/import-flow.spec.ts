import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("sign up, import a CSV and see the positions on the dashboard", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

  const runId = process.env.GITHUB_RUN_ID ?? "local";
  const email = `e2e-${runId}-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomUUID();

  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("No positions yet")).toBeVisible();

  await page.getByRole("link", { name: "Import holdings from a CSV" }).click();
  await page.getByLabel("CSV file").setInputFiles("public/holdings-template.csv");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByText("2 ready to import")).toBeVisible();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Imported 2 positions.")).toBeVisible();

  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const aapl = page.getByRole("row", { name: /AAPL/ });
  await expect(aapl).toContainText("10");
  await expect(aapl).toContainText("$1,500.00");
  const brk = page.getByRole("row", { name: /BRK\.B/ });
  await expect(brk).toContainText("2.5");
  await expect(brk).toContainText("$1,000.50");

  expect(errors).toEqual([]);
});
