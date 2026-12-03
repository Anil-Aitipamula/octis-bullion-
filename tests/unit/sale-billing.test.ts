import {
  calculateSaleBill,
  calculateSaleLineBilling,
  saleOutstandingFromBill,
} from "../../src/shared/utils/sale-billing";

describe("sale billing formula", () => {
  it("Metal Amount = weight × rate; Subtotal = metal + making + other − discount; Grand = subtotal + tax", () => {
    const line = calculateSaleLineBilling({
      weightGrams: "10",
      ratePerGram: "100",
      makingCharge: "50",
      otherCharges: "20",
      discountAmount: "15",
      taxAmount: "0",
    });
    expect(line.metalAmount.toFixed(2)).toBe("1000.00");
    expect(line.subtotal.toFixed(2)).toBe("1055.00");
    expect(line.lineTotal.toFixed(2)).toBe("1055.00");
  });

  it("sums multi-line bills and floors outstanding at zero", () => {
    const bill = calculateSaleBill([
      { weightGrams: "0.5", ratePerGram: "7000", makingCharge: "100" },
      { weightGrams: "1", ratePerGram: "90", makingCharge: "20" },
    ]);
    expect(bill.metalAmount.toFixed(2)).toBe("3590.00");
    expect(bill.makingCharge.toFixed(2)).toBe("120.00");
    expect(bill.grandTotal.toFixed(2)).toBe("3710.00");
    expect(saleOutstandingFromBill(bill.grandTotal, "400").toFixed(2)).toBe("3310.00");
    expect(saleOutstandingFromBill(bill.grandTotal, "99999").toFixed(2)).toBe("0.00");
  });

  it("treats empty making/other/discount as zero", () => {
    const line = calculateSaleLineBilling({
      weightGrams: "2",
      ratePerGram: "500",
    });
    expect(line.lineTotal.toFixed(2)).toBe("1000.00");
    expect(line.makingCharge.equals(0)).toBe(true);
  });
});
