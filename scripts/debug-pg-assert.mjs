import { getDashboardSnapshot } from "../src/backend/services/dashboard-service.ts";
import { sequelize } from "../src/backend/db/sequelize.ts";

try {
  const snap = await getDashboardSnapshot({});
  console.log("OK", {
    error: snap.error,
    activeParties: snap.activeParties,
    gold: snap.stock.goldGrams,
    purchases: snap.purchases.postedCount,
  });
} catch (error) {
  console.error("FAIL", error);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
