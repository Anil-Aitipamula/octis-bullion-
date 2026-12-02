import { describe, expect, it } from "vitest";
import { shopMoneyFromPayments } from "../../src/shared/domain/shop-money";

describe("shop cash and bank", () => {
  it("keeps cash, bank, and party money apart", () => {
    const balances = shopMoneyFromPayments([
      { amount: "1000", type: "PAYMENT_RECEIVED", paymentMode: "CASH", date: "2026-11-02" },
      { amount: "200", type: "PAYMENT_MADE", paymentMode: "CASH", date: "2026-11-03" },
      { amount: "500", type: "PAYMENT_RECEIVED", paymentMode: "UPI", date: "2026-11-02" },
      { amount: "50", type: "PAYMENT_MADE", paymentMode: "BANK_TRANSFER", date: "2026-11-04" },
    ], { closingDate: "2026-11-01", physicalBalance: "300" });

    expect(balances.cash).toBe("1100.00");
    expect(balances.bank).toBe("450.00");
    expect(balances.totalMoney).toBe("1550.00");
    expect(balances.bankModes).toEqual([
      { mode: "BANK_TRANSFER", balance: "-50.00" },
      { mode: "UPI", balance: "500.00" },
    ]);
  });

  it("does not count cash from the day already closed", () => {
    const balances = shopMoneyFromPayments([
      { amount: "80", type: "PAYMENT_RECEIVED", paymentMode: "CASH", date: "2026-11-01" },
      { amount: "20", type: "PAYMENT_RECEIVED", paymentMode: "CASH", date: "2026-11-02" },
    ], { closingDate: "2026-11-01", physicalBalance: "80" });

    expect(balances.cash).toBe("100.00");
    expect(balances.bank).toBe("0.00");
  });
});
