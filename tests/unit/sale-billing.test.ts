import Decimal from "decimal.js";
import {
  calculatePurchaseBilling,
  calculateSaleBill,
  calculateSaleLineBilling,
  resolveGstAmount,
  saleOutstandingFromBill,
} from "../../src/shared/utils/sale-billing";

describe("sale billing formula", () => {
  it("Metal Amount = weight × rate; Subtotal = metal + making + other − discount; Grand = subtotal + GST", () => {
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

  it("purchase total is metal plus making, and a zero rate leaves only the making charge", () => {
    const unfixed = calculatePurchaseBilling({
      weightGrams: "1900",
      ratePerGram: "0",
      makingCharge: "5850",
    });
    expect(unfixed.metalAmount.toFixed(2)).toBe("0.00");
    expect(unfixed.lineTotal.toFixed(2)).toBe("5850.00");

    const fixed = calculatePurchaseBilling({
      weightGrams: "1900",
      ratePerGram: "90",
      makingCharge: "5850",
    });
    expect(fixed.metalAmount.toFixed(2)).toBe("171000.00");
    expect(fixed.lineTotal.toFixed(2)).toBe("176850.00");
  });

  it("computes GST from percent on taxable when amount blank", () => {
    const line = calculateSaleLineBilling({
      weightGrams: "10",
      ratePerGram: "100",
      makingCharge: "0",
      gstPct: "3",
    });
    expect(line.subtotal.toFixed(2)).toBe("1000.00");
    expect(line.gstAmount.toFixed(2)).toBe("30.00");
    expect(line.lineTotal.toFixed(2)).toBe("1030.00");
  });

  it("allows GST ₹ override instead of percent-derived amount", () => {
    const line = calculateSaleLineBilling({
      weightGrams: "10",
      ratePerGram: "100",
      gstPct: "3",
      gstAmount: "25",
    });
    expect(line.gstPct.toFixed(2)).toBe("3.00");
    expect(line.gstAmount.toFixed(2)).toBe("25.00");
    expect(line.lineTotal.toFixed(2)).toBe("1025.00");
  });

  it("floors discount so subtotal never goes negative", () => {
    const line = calculateSaleLineBilling({
      weightGrams: "1",
      ratePerGram: "100",
      discountAmount: "500",
      gstPct: "3",
    });
    expect(line.subtotal.toFixed(2)).toBe("0.00");
    expect(line.gstAmount.toFixed(2)).toBe("0.00");
    expect(line.lineTotal.toFixed(2)).toBe("0.00");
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

  it("adds wastage rupees into the taxable subtotal before GST", () => {
    const line = calculateSaleLineBilling({
      weightGrams: "10",
      ratePerGram: "100",
      makingCharge: "50",
      wastage: "25",
      otherCharges: "10",
      discountAmount: "5",
      gstPct: "3",
    });
    expect(line.wastage.toFixed(2)).toBe("25.00");
    expect(line.subtotal.toFixed(2)).toBe("1080.00");
    expect(line.gstAmount.toFixed(2)).toBe("32.40");
    expect(line.lineTotal.toFixed(2)).toBe("1112.40");
  });

  it("treats empty making/other/discount as zero", () => {
    const line = calculateSaleLineBilling({
      weightGrams: "2",
      ratePerGram: "500",
    });
    expect(line.lineTotal.toFixed(2)).toBe("1000.00");
    expect(line.makingCharge.equals(0)).toBe(true);
  });

  it("purchase billing matches metal + making − discount + GST", () => {
    const bill = calculatePurchaseBilling({
      weightGrams: "5",
      ratePerGram: "200",
      makingCharge: "40",
      discountAmount: "20",
      gstPct: "3",
    });
    expect(bill.metalAmount.toFixed(2)).toBe("1000.00");
    expect(bill.subtotal.toFixed(2)).toBe("1020.00");
    expect(bill.gstAmount.toFixed(2)).toBe("30.60");
    expect(bill.lineTotal.toFixed(2)).toBe("1050.60");
  });

  it("resolveGstAmount returns zero when pct and amount blank", () => {
    const r = resolveGstAmount(new Decimal(1000), "", undefined);
    expect(r.gstAmount.toFixed(2)).toBe("0.00");
  });
});
