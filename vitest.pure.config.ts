import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * CI-safe unit tests: no MySQL global setup, no Sequelize teardown.
 * Full DB suites: `npm test` (vitest.config.ts) on a machine with bullion_test_db.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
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
      "tests/unit/connection-routing.test.ts",
      "tests/unit/sale-billing.test.ts",
      "tests/unit/cash-bank-settlement.test.ts",
      "tests/unit/dates-range.test.ts",
      "tests/unit/date-range-calendar.test.ts",
      "tests/unit/item-name-helpers.test.ts",
      "tests/unit/daybook-balance.test.ts",
      "tests/unit/table-filters.test.ts",
    ],
    maxWorkers: 2,
  },
});
