import { sequelize } from "../src/backend/db/sequelize.ts";
import { getCurrentStockReport } from "../src/backend/services/report-service.ts";
import { Purchase, Sale, fn, col } from "../src/backend/db/index.ts";

try {
  const stockReport = await getCurrentStockReport();
  console.log("stock ok", stockReport.summary);
  const purchaseRows = await Purchase.findAll({
    attributes: [
      [fn("SUM", col("totalAmount")), "totalAmount"],
      [fn("SUM", col("weightGrams")), "weightGrams"],
    ],
    where: { status: "POSTED" },
    raw: true,
  });
  console.log("purchase agg ok", purchaseRows);
  const saleRows = await Sale.findAll({
    attributes: [
      [fn("SUM", col("totalAmount")), "totalAmount"],
      [fn("SUM", col("weightGrams")), "weightGrams"],
    ],
    where: { status: "POSTED" },
    raw: true,
  });
  console.log("sale agg ok", saleRows);
} catch (error) {
  console.error("FAIL", error.message || error);
  if (error.parent?.message) console.error("parent", error.parent.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
