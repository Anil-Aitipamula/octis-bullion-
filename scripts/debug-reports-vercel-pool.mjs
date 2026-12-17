process.env.VERCEL = "1";
process.env.VERCEL_ENV = "production";
process.env.DATABASE_SSL = "true";
process.env.DB_POOL_MAX = "1";

import { runtimeDatabaseUrl } from "../src/backend/db/connection.ts";
import { sequelize } from "../src/backend/db/sequelize.ts";
import { getCurrentStockReport } from "../src/backend/services/report-service.ts";
import { Purchase, Sale, fn, col } from "../src/backend/db/index.ts";

console.log("url", runtimeDatabaseUrl().replace(/:[^:@/]+@/, ":***@"));
console.log("pool", sequelize.config.pool);

try {
  const [stockReport, purchaseRows, saleRows] = await Promise.all([
    getCurrentStockReport(),
    Purchase.findAll({
      attributes: [
        [fn("SUM", col("totalAmount")), "totalAmount"],
        [fn("SUM", col("weightGrams")), "weightGrams"],
      ],
      where: { status: "POSTED" },
      raw: true,
    }),
    Sale.findAll({
      attributes: [
        [fn("SUM", col("totalAmount")), "totalAmount"],
        [fn("SUM", col("weightGrams")), "weightGrams"],
      ],
      where: { status: "POSTED" },
      raw: true,
    }),
  ]);
  console.log("OK", {
    gold: String(stockReport.summary.totalGoldGrams),
    purchase: purchaseRows[0],
    sale: saleRows[0],
  });
} catch (error) {
  console.error("FAIL", error.message || error);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
