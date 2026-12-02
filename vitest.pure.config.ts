import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

/**
 * CI-safe unit tests: no MySQL global setup, no Sequelize teardown.
 * Full DB suites: `npm test` (vitest.config.ts) on a machine with bullion_test_db.
 */
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    globals: true,
    include: [
      "tests/unit/helpers.test.ts",
      "tests/unit/shop-money.test.ts",
      "tests/unit/stock-logic.test.ts",
      "tests/unit/purchase-summary.test.ts",
      "tests/unit/making-compare.test.ts",
      "tests/unit/voucher-number.test.ts",
      "tests/unit/production-readiness.test.ts",
    ],
    maxWorkers: 2,
  },
});
