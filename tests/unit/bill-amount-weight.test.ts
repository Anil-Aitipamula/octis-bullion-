import { describe, expect, it } from "vitest";
import { splitRupeesPaise, splitWeightGrams } from "../../src/shared/print/bill-amount-weight";
import { DEFAULT_INVOICE_HSN } from "../../src/shared/print/tax-invoice";

describe("bill weight and amount splits", () => {
  it("splits grams into Gr and M.Gr", () => {
    expect(splitWeightGrams("118.250")).toEqual({
      grams: 118,
      milligrams: 250,
      label: "118g 250mg",
    });
    expect(splitWeightGrams(10)).toEqual({ grams: 10, milligrams: 0, label: "10g" });
  });

  it("splits amount into Rs and Ps", () => {
    expect(splitRupeesPaise("12500.75")).toEqual({
      rupees: 12500,
      paise: 75,
      label: "12500.75",
    });
    expect(splitRupeesPaise(100)).toEqual({ rupees: 100, paise: 0, label: "100.00" });
  });

  it("defaults invoice HSN to jewellery 7113", () => {
    expect(DEFAULT_INVOICE_HSN).toBe("7113");
  });
});
