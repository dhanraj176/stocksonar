import { configDefaults, defineConfig } from "vitest/config";

// e2e/ holds Playwright specs, which Vitest's default include would also match.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    exclude: [...configDefaults.exclude, "e2e/**"],
    coverage: {
      provider: "v8",
      include: ["lib/**/*.{ts,tsx}", "app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"],
      // Only tests, e2e specs, fixtures, type declarations, config and generated files are left out.
      exclude: [
        "**/*.test.{ts,tsx}",
        "e2e/**",
        "**/fixtures/**",
        "**/*.d.ts",
        "**/*.config.{ts,mts}",
        ".next/**",
        "next-env.d.ts",
      ],
      // json-summary writes coverage/coverage-summary.json, which CI uploads.
      reporter: ["text", "json-summary", "html"],
      // The CI gate (#66): the run fails if any total drops below 70%.
      thresholds: { lines: 70, statements: 70, functions: 70, branches: 70 },
    },
  },
});
