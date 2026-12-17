import { describe, expect, it } from "vitest";
import {
  calculateCashBankSettlement,
  validateCashBankSettlement,
} from "../../src/shared/utils/cash-bank-settlement";
import {
  partyCreditLabels,
  resolvePartyCreditBook,
} from "../../src/shared/utils/party-credit-book";
import {
  filterPartyOptions,
  formatPartySecondaryLine,
} from "../../src/shared/utils/party-search";

describe("cash/bank settlement with store & vendor credit", () => {
  it("allows overpayment beyond balance due and routes excess to credit", () => {
    const settlement = validateCashBankSettlement({
      invoiceTotal: "1448000.00",
      alreadyPaid: "14480.00",
      cashAmount: "1462480.00",
      bankAmount: "0",
    });

    expect(settlement.appliedToInvoice.toFixed(2)).toBe("1433520.00");
    expect(settlement.excessCredit.toFixed(2)).toBe("28960.00");
    expect(settlement.balanceDue.toFixed(2)).toBe("0.00");
    expect(settlement.paymentStatus).toBe("PAID");
    expect(settlement.statusLabel).toBe("Paid + Credit");
  });

  it("applies store/vendor credit before cash and bank", () => {
    const settlement = validateCashBankSettlement({
      invoiceTotal: "50000.00",
      creditUsed: "28960.00",
      cashAmount: "21040.00",
      bankAmount: "0",
    });

    expect(settlement.creditUsed.toFixed(2)).toBe("28960.00");
    expect(settlement.appliedToInvoice.toFixed(2)).toBe("21040.00");
    expect(settlement.excessCredit.toFixed(2)).toBe("0.00");
    expect(settlement.balanceDue.toFixed(2)).toBe("0.00");
    expect(settlement.paymentStatus).toBe("PAID");
  });

  it("handles applying credit plus overpaying in the same settlement", () => {
    const settlement = calculateCashBankSettlement({
      invoiceTotal: "50000.00",
      creditUsed: "20000.00",
      cashAmount: "35000.00",
    });

    expect(settlement.appliedToInvoice.toFixed(2)).toBe("30000.00");
    expect(settlement.excessCredit.toFixed(2)).toBe("5000.00");
    expect(settlement.balanceDue.toFixed(2)).toBe("0.00");
  });

  it("rejects applied credit exceeding remaining invoice due", () => {
    expect(() =>
      validateCashBankSettlement({
        invoiceTotal: "1000.00",
        alreadyPaid: "400.00",
        creditUsed: "700.00",
      }),
    ).toThrow(/cannot exceed remaining balance due/i);
  });

  it("uses Store credit when a customer is selected on Purchase and respects Customer vs Party for BOTH", () => {
    const customers = [{ id: "cust-1" }, { id: "both-1" }];
    const parties = [{ id: "supp-1" }, { id: "both-1" }];

    const custBook = resolvePartyCreditBook({
      partyId: "cust-1",
      customers,
      parties,
      fallbackBook: "VENDOR",
    });
    expect(custBook).toBe("CUSTOMER");
    expect(partyCreditLabels(custBook)).toEqual({
      creditLabel: "Store credit",
      excessLabel: "Excess → Store credit",
    });

    const bothAsCustomer = resolvePartyCreditBook({
      partyId: "both-1",
      selectedSide: "customer",
      customers,
      parties,
      fallbackBook: "VENDOR",
    });
    expect(bothAsCustomer).toBe("CUSTOMER");

    const suppBook = resolvePartyCreditBook({
      partyId: "supp-1",
      customers,
      parties,
      fallbackBook: "CUSTOMER",
    });
    expect(suppBook).toBe("VENDOR");
    expect(partyCreditLabels(suppBook).excessLabel).toBe("Excess → Vendor credit");
  });

  it("ranks Customer/Party search matches with name/phone prefix first like Gold Shop POS", () => {
    const rows = [
      { id: "1", name: "Mohan Jewels", phone: "9988776655", serialNumber: "C-10", city: "Jaipur" },
      { id: "2", name: "Ramesh Kumar", phone: "9811122233", serialNumber: "C-02", alias: "Ram" },
      { id: "3", name: "Sridhar Ravi Furniture", phone: "9811199999", city: "Hyderabad" },
    ];

    expect(filterPartyOptions(rows, "ram").map((r) => r.id)).toEqual(["2"]);
    expect(filterPartyOptions(rows, "98111").map((r) => r.id)).toEqual(["2", "3"]);
    expect(filterPartyOptions(rows, "rat").length).toBe(0);
    expect(filterPartyOptions(rows, "jaipur").map((r) => r.id)).toEqual(["1"]);
    expect(formatPartySecondaryLine(rows[0])).toBe("9988776655 · C-10 · Jaipur");
  });

  it("writes off remaining unpaid invoice balance without cash/bank movement", () => {
    const settlement = validateCashBankSettlement({
      invoiceTotal: "26333.16",
      cashAmount: "26300.00",
      writeOffAmount: "33.16",
    });

    expect(settlement.writeOff.toFixed(2)).toBe("33.16");
    expect(settlement.balanceDue.toFixed(2)).toBe("0.00");
    expect(settlement.totalPaid.toFixed(2)).toBe("26333.16");
    expect(settlement.excessCredit.toFixed(2)).toBe("0.00");
    expect(settlement.paymentStatus).toBe("PAID");
    expect(settlement.statusLabel).toBe("Paid (Write-off)");
  });

  it("waives unwanted overpayment excess (e.g. +199.84 on 26,333.16 bill) instead of crediting", () => {
    const settlement = validateCashBankSettlement({
      invoiceTotal: "26333.16",
      cashAmount: "26533.00",
      waiveExcess: true,
    });

    expect(settlement.excessCredit.toFixed(2)).toBe("0.00");
    expect(settlement.excessWaived.toFixed(2)).toBe("199.84");
    expect(settlement.balanceDue.toFixed(2)).toBe("0.00");
    expect(settlement.paymentStatus).toBe("PAID");
    expect(settlement.statusLabel).toBe("Paid (Write-off)");
  });

  it("rejects write-off exceeding remaining unpaid balance", () => {
    expect(() =>
      validateCashBankSettlement({
        invoiceTotal: "100.00",
        cashAmount: "80.00",
        writeOffAmount: "25.00",
      }),
    ).toThrow(/cannot exceed remaining unpaid balance/i);
  });

  it("writes off overpayment excess via writeOffAmount (full or partial) without crediting store credit", () => {
    const exactWaive = validateCashBankSettlement({
      invoiceTotal: "1000.00",
      cashAmount: "1001.00",
      writeOffAmount: "1.00",
    });
    expect(exactWaive.writeOff.toFixed(2)).toBe("0.00");
    expect(exactWaive.excessWaived.toFixed(2)).toBe("1.00");
    expect(exactWaive.excessCredit.toFixed(2)).toBe("0.00");
    expect(exactWaive.appliedWriteOff.toFixed(2)).toBe("1.00");
    expect(exactWaive.paymentStatus).toBe("PAID");
    expect(exactWaive.statusLabel).toBe("Paid (Write-off)");

    const partialWaive = validateCashBankSettlement({
      invoiceTotal: "1000.00",
      cashAmount: "1050.00",
      writeOffAmount: "20.00",
    });
    expect(partialWaive.excessWaived.toFixed(2)).toBe("20.00");
    expect(partialWaive.excessCredit.toFixed(2)).toBe("30.00");
    expect(partialWaive.statusLabel).toBe("Paid + Credit");

    expect(() =>
      validateCashBankSettlement({
        invoiceTotal: "1000.00",
        cashAmount: "1001.00",
        writeOffAmount: "5.00",
      }),
    ).toThrow(/cannot exceed overpayment excess/i);

    expect(() =>
      validateCashBankSettlement({
        invoiceTotal: "1000.00",
        cashAmount: "1000.00",
        writeOffAmount: "1.00",
      }),
    ).toThrow(/no unpaid balance or overpayment excess/i);
  });
});
