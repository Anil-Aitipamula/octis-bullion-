const testDatabaseUrl = "mysql://root:password@127.0.0.1:3306/bullion_test_db";

process.env.DATABASE_URL = testDatabaseUrl;
process.env.MYSQL_DATABASE = "bullion_test_db";
process.env.DB_POOL_MAX = process.env.DB_POOL_MAX || "2";

const databaseName = new URL(testDatabaseUrl).pathname.replace(/^\//, "");
if (databaseName === "bullion_db") {
  throw new Error("Refusing to run Vitest against the shop database bullion_db.");
}
