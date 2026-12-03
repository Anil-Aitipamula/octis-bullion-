import "dotenv/config";
import { buildTestDatabaseUrl, TEST_DATABASE } from "./test-database-url";

const testDatabaseUrl = buildTestDatabaseUrl();

process.env.DATABASE_URL = testDatabaseUrl;
process.env.MYSQL_DATABASE = TEST_DATABASE;
process.env.DB_POOL_MAX = process.env.DB_POOL_MAX || "2";

const databaseName = new URL(testDatabaseUrl).pathname.replace(/^\//, "");
if (databaseName === "bullion_db") {
  throw new Error("Refusing to run Vitest against the shop database bullion_db.");
}
