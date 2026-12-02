import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { sumStockByMetal } from "../../src/backend/services/dashboard-service";

describe("Dashboard stock totals", () => {
  it("sums gold and silver with decimal weights and ignores other metals", () => {
    const totals = sumStockByMetal([
      { metalCode: "GOLD", currentWeightGrams: "120.0000" },
      { metalCode: "GOLD", currentWeightGrams: new Decimal("0.2500") },
      { metalCode: "SILVER", currentWeightGrams: "1.5000" },
      { metalCode: "PLATINUM", currentWeightGrams: "3.0000" },
    ]);
    expect(totals.gold.toFixed(4)).toBe("120.2500");
    expect(totals.silver.toFixed(4)).toBe("1.5000");
  });
});
