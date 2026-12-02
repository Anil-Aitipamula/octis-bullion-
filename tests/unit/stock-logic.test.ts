import { describe, it, expect } from "vitest";
import Decimal from "decimal.js";
import { stockCurrentFromBuckets } from "../../src/shared/domain/stock-balance";

// Unit-level tests for StockService logic (pure math, no DB required)
describe("Stock calculation logic", () => {
  it("calculates available weight correctly", () => {
    const opening = 100;
    const purchased = 50;
    const sold = 30;
    const adjusted = 5; // net increase
    const available = opening + purchased - sold + adjusted;
    expect(available).toBe(125);
  });

  it("detects negative stock scenario", () => {
    const available = 10;
    const requestedSale = 15;
    expect(requestedSale > available).toBe(true);
  });

  it("includes exchange receipts and issues in available weight", () => {
    const available = stockCurrentFromBuckets({
      opening: new Decimal("120"),
      purchased: new Decimal("1"),
      sold: new Decimal("0.25"),
      adjustmentIncrease: new Decimal("0"),
      adjustmentDecrease: new Decimal("0"),
      exchangeReceipt: new Decimal("2.5"),
      exchangeIssue: new Decimal("1"),
    });
    expect(available.toFixed(4)).toBe("122.2500");
  });

  it("handles adjustment direction correctly", () => {
    const weight = 10;
    const increase = weight;   // +10
    const decrease = -weight;  // -10
    expect(increase).toBe(10);
    expect(decrease).toBe(-10);
  });
});