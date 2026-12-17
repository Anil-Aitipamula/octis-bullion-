process.env.DATABASE_SSL = process.env.DATABASE_SSL || "true";
process.env.VERCEL = "1";
process.env.VERCEL_ENV = "production";

import { sequelize } from "../src/backend/db/sequelize.ts";
import { getDetailedStockPositions, getAllStockPositions } from "../src/backend/services/stock-service.ts";
import { getCurrentStockReport } from "../src/backend/services/report-service.ts";
import { Metal, Purity } from "../src/backend/db/index.ts";
import { runtimeDatabaseUrl, poolMax } from "../src/backend/db/connection.ts";

console.log("url", runtimeDatabaseUrl().replace(/:[^:@/]+@/, ":***@"));
console.log("poolMax", poolMax());

async function timed(label, fn) {
  const start = Date.now();
  try {
    const value = await fn();
    console.log("OK", label, "ms=" + (Date.now() - start), Array.isArray(value) ? "rows=" + value.length : "");
    return value;
  } catch (error) {
    console.error("FAIL", label, "ms=" + (Date.now() - start), error.message || error);
    if (error.parent?.message) console.error(" parent", error.parent.message);
    throw error;
  }
}

try {
  await timed("detailed", () => getDetailedStockPositions());
  await timed("report", () => getCurrentStockReport());
  // Old path used by stock master historically
  await timed("allPositions", () => getAllStockPositions());
  const metals = await Metal.findAll({
    where: { isActive: true },
    include: [{ model: Purity, as: "purities", where: { isActive: true }, required: false }],
    order: [["name", "ASC"]],
  });
  console.log("OK metals", metals.length);
} catch {
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
