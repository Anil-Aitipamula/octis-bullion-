import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

const testDatabaseUrl = "mysql://root:password@127.0.0.1:3306/bullion_test_db";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    globals: true,
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    globalSetup: ["./tests/global-setup.ts"],
    setupFiles: ["./tests/env-setup.ts", "./tests/vitest-setup.ts"],
    // Tests share one isolated MySQL ledger. Run files serially so a stock
    // assertion cannot observe another file's simultaneous ledger movement.
    maxWorkers: 1,
    env: {
      DATABASE_URL: testDatabaseUrl,
      MYSQL_DATABASE: "bullion_test_db",
      DB_POOL_MAX: "2",
    },
  },
});
