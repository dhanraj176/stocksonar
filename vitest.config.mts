import { configDefaults, defineConfig } from "vitest/config";

// e2e/ holds Playwright specs, which Vitest's default include would also match.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: { exclude: [...configDefaults.exclude, "e2e/**"] },
});
