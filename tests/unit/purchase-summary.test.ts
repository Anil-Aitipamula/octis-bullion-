import { describe, expect, it } from "vitest";
import { paymentOptionLabel, summarizePurchases } from "@/shared/utils/purchase-summary";

describe("purchase list summary", () => {
  it("totals cash and bank separately and weights the average rate", () => {
    const summary = summarizePurchases([
      { totalAmount: "10000.00", weightGrams: "10", paymentMode: "CASH", status: "POSTED" },
      { totalAmount: "30000.00", weightGrams: "20", paymentMode: "BANK_TRANSFER", status: "POSTED" },
      { totalAmount: "5000.00", weightGrams: "5", paymentMode: "CASH", status: "CANCELLED" },
    ]);

    expect(summary.purchaseTotal).toBe("40000.00");
    expect(summary.cashTotal).toBe("10000.00");
    expect(summary.bankTotal).toBe("30000.00");
    expect(summary.averageRate).toBe("1333.33");
    expect(summary.cashCount).toBe(1);
    expect(summary.bankCount).toBe(1);
    expect(summary.activeCount).toBe(2);
  });

  it("labels the existing cash and bank payment modes", () => {
    expect(paymentOptionLabel("CASH")).toBe("Cash");
    expect(paymentOptionLabel("BANK_TRANSFER")).toBe("Bank");
    expect(paymentOptionLabel("UPI")).toBe("UPI");
  });
});
