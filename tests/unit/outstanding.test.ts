import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import { sequelize, Counterparty, Payment, User } from "../../src/backend/db";
import { createPayment, cancelPayment, getPartyOutstanding } from "../../src/backend/services/payment-service";
import {
  buildOutstandingRows,
  listOutstandingMaster,
  type OutstandingSources,
} from "../../src/backend/services/outstanding-service";
import { cashDebitCredit, openingInRange, rawCashNet, sumOutstanding } from "../../src/shared/domain/outstanding-sign";

const gold = { id: "gold", type: "GOLD" as const };
const silver = { id: "silver", type: "SILVER" as const };

function party(id: string, name: string) {
  return { id, name, phone: "9000000000", type: "CUSTOMER" as const, isActive: true };
}

function sources(partial: Partial<OutstandingSources>): OutstandingSources {
  return {
    parties: partial.parties || [],
    metals: partial.metals || [gold, silver],
    sales: partial.sales || [],
    purchases: partial.purchases || [],
    payments: partial.payments || [],
    settlements: partial.settlements || [],
  };
}

describe("Debit Credit cash sides", () => {
  it("uses the existing receivable, payable, and outstanding balance", () => {
    const input = {
      sales: new Decimal("1000"),
      purchases: new Decimal("500"),
      received: new Decimal("100"),
      paid: new Decimal("200"),
    };
    const sides = cashDebitCredit(input);
    expect(sides.debit.toFixed(2)).toBe("900.00");
    expect(sides.credit.toFixed(2)).toBe("300.00");
    expect(sides.balance.toFixed(2)).toBe(rawCashNet(input).toFixed(2));
    expect(sides.balance.toFixed(2)).toBe("600.00");
  });

  it("adds opening debit to what the party owes and opening credit to what the business owes", () => {
    const sides = cashDebitCredit({
      sales: new Decimal("1000"),
      purchases: new Decimal("500"),
      received: new Decimal("100"),
      paid: new Decimal("200"),
      openingDebit: new Decimal("50"),
      openingCredit: new Decimal("20"),
    });
    expect(sides.debit.toFixed(2)).toBe("950.00");
    expect(sides.credit.toFixed(2)).toBe("320.00");
    expect(sides.balance.toFixed(2)).toBe("630.00");
  });
});

describe("Outstanding Master single sign", () => {
  it("shows a sale as a debit minus and a receipt as JAMA", () => {
    const rows = buildOutstandingRows(sources({
      parties: [party("buyer", "Buyer")],
      sales: [{
        id: "s1",
        counterpartyId: "buyer",
        invoiceNumber: "SAL-1",
        date: "2026-11-01",
        totalAmount: "1000.00",
        metalId: "gold",
        weightGrams: "2.0000",
        items: [{ metalId: "gold", weightGrams: "2.0000" }],
      }],
      payments: [{
        id: "p1",
        counterpartyId: "buyer",
        paymentNumber: "REC-1",
        date: "2026-11-02",
        amount: "100.00",
        type: "PAYMENT_RECEIVED",
      }],
    }));

    expect(rows).toHaveLength(1);
    expect(rows[0].cash).toBe("900.00");
    expect(rows[0].cashDebit).toBe("900.00");
    expect(rows[0].cashCredit).toBe("0.00");
    expect(rows[0].gold).toBe("-2.0000");
    expect(rows[0].silver).toBe("0.0000");
    expect(rawCashNet({
      sales: new Decimal(1000),
      purchases: new Decimal(0),
      received: new Decimal(100),
      paid: new Decimal(0),
    }).toFixed(2)).toBe("900.00");
  });

  it("includes a party opening balance without changing the sale amount", () => {
    const rows = buildOutstandingRows(sources({
      parties: [{
        ...party("buyer", "Buyer"),
        openingDebit: "40.00",
        openingCredit: "10.00",
        openingBalanceDate: "2026-01-01",
      }],
      sales: [{
        id: "s1",
        counterpartyId: "buyer",
        invoiceNumber: "SAL-1",
        date: "2026-11-01",
        totalAmount: "1000.00",
        metalId: "gold",
        weightGrams: "2.0000",
      }],
    }));
    expect(rows[0].cashDebit).toBe("1040.00");
    expect(rows[0].cashCredit).toBe("10.00");
    expect(rows[0].cash).toBe("1030.00");
    expect(rows[0].lines.some((line) => line.reference === "Opening")).toBe(true);
    const outside = openingInRange(
      { openingDebit: "40", openingCredit: "10", openingBalanceDate: "2026-01-01" },
      { dateFrom: "2026-11-01", dateTo: "2026-11-30" }
    );
    expect(outside.debit.toFixed(2)).toBe("0.00");
    expect(outside.credit.toFixed(2)).toBe("0.00");
  });

  it("shows a purchase balance as JAMA and does not count a party twice", () => {
    const rows = buildOutstandingRows(sources({
      parties: [party("supplier", "Supplier"), party("buyer", "Buyer")],
      purchases: [{
        id: "pu1",
        counterpartyId: "supplier",
        invoiceNumber: "PUR-1",
        date: "2026-11-01",
        totalAmount: "500.00",
        metalId: "silver",
        weightGrams: "1.0000",
      }],
      payments: [{
        id: "pay1",
        counterpartyId: "supplier",
        paymentNumber: "PAY-1",
        date: "2026-11-03",
        amount: "200.00",
        type: "PAYMENT_MADE",
      }],
      settlements: [{
        id: "set1",
        counterpartyId: "buyer",
        settlementNumber: "SET-1",
        date: "2026-11-04",
        metalId: "gold",
        metalSettledGrams: "0.5000",
        metalDirection: "DELIVER_TO_PARTY",
      }],
    }));

    const supplier = rows.find((row) => row.id === "supplier");
    const buyer = rows.find((row) => row.id === "buyer");
    expect(supplier?.cash).toBe("-300.00");
    expect(supplier?.cashDebit).toBe("0.00");
    expect(supplier?.cashCredit).toBe("300.00");
    expect(supplier?.silver).toBe("1.0000");
    expect(buyer?.gold).toBe("0.5000");
    const totals = sumOutstanding(rows);
    expect(totals.cash).toBe("-300.00");
    expect(totals.silver).toBe("1.0000");
    expect(totals.gold).toBe("0.5000");
  });
});

describe("Outstanding Master posted payments", () => {
  let user: User;
  let customer: Counterparty;
  let paymentId: string | null = null;

  beforeAll(async () => {
    await sequelize.authenticate();
    user = (await User.findOne())!;
    customer = await Counterparty.create({
      name: `Outstanding Test ${Date.now()}`,
      type: "CUSTOMER",
      phone: "9811112222",
      isActive: true,
    });
  });

  afterAll(async () => {
    if (paymentId) {
      const payment = await Payment.findByPk(paymentId);
      if (payment && payment.status === "POSTED") {
        await cancelPayment(paymentId, user.id, "Outstanding test cleanup");
      }
    }
    await Payment.destroy({ where: { counterpartyId: customer.id } });
    await Counterparty.destroy({ where: { id: customer.id } });
  });

  it("reflects a receipt, a date window, and a reversal without changing the cash formula", async () => {
    const payment = await createPayment({
      type: "PAYMENT_RECEIVED",
      counterpartyId: customer.id,
      amount: "150.00",
      paymentMode: "CASH",
      date: "2026-06-15",
      referenceNumber: "OUT-TEST-150",
      createdById: user.id,
    });
    paymentId = payment.id;

    const live = await getPartyOutstanding(customer.id);
    const listed = await listOutstandingMaster();
    const row = listed.rows.find((entry) => entry.id === customer.id);
    expect(row?.cash).toBe(live.netOutstanding.toFixed(2));
    expect(row?.cash).toBe("-150.00");

    const outside = await listOutstandingMaster({ dateFrom: "2026-07-01", dateTo: "2026-07-02" });
    expect(outside.rows.find((entry) => entry.id === customer.id)?.cash).toBe("0.00");

    await cancelPayment(payment.id, user.id, "Outstanding test reversal");
    const after = await listOutstandingMaster();
    expect(after.rows.find((entry) => entry.id === customer.id)?.cash).toBe("0.00");
    const kept = await Payment.findByPk(payment.id);
    expect(kept?.status).toBe("CANCELLED");
  });
});
