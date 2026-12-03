import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import {
  sequelize,
  Counterparty,
  Metal,
  Purity,
  Payment,
  Purchase,
  Sale,
  SaleItem,
  SaleRateHistory,
  StockMovement,
  User,
} from "../../src/backend/db";
import { saleOutstandingTrail } from "../../src/shared/domain/sale-outstanding";
import { createPayment, cancelPayment, getPartyOutstanding } from "../../src/backend/services/payment-service";
import { createPurchase, postPurchase, cancelPurchase } from "../../src/backend/services/purchase-service";
import { createSale, postSale, cancelSale, fixSaleRate } from "../../src/backend/services/sale-service";

describe("sale outstanding trail", () => {
  it("adds a draft and removes a posted invoice from the current party balance", () => {
    const draft = saleOutstandingTrail({
      partyBalance: new Decimal("100"),
      invoiceAmount: new Decimal("40"),
      posted: false,
    });
    expect(draft).toEqual({ previous: "100.00", current: "40.00", resulting: "140.00" });

    const posted = saleOutstandingTrail({
      partyBalance: new Decimal("140"),
      invoiceAmount: new Decimal("40"),
      posted: true,
    });
    expect(posted).toEqual({ previous: "100.00", current: "40.00", resulting: "140.00" });
  });
});

describe("phase 2 sale fields", () => {
  let user: User;
  let customer: Counterparty;
  let supplier: Counterparty;
  let gold: Metal;
  let purity: Purity;
  const purchaseIds: string[] = [];
  const saleIds: string[] = [];
  const paymentIds: string[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();
    user = (await User.findOne({ where: { role: "ADMIN" } }))!;
    gold = (await Metal.findOne({ where: { code: "GOLD" } }))!;
    purity = (await Purity.findOne({ where: { metalId: gold.id, label: "24K" } }))!;
    supplier = await Counterparty.create({ name: `P2 Supplier ${Date.now()}`, type: "SUPPLIER", isActive: true });
    customer = await Counterparty.create({
      name: `P2 Customer ${Date.now()}`,
      type: "CUSTOMER",
      isActive: true,
      openingDebit: "25.00",
      openingCredit: "0.00",
    });
    const stock = await createPurchase(user.id, "ADMIN", {
      invoiceNumber: `PUR-P2-${Date.now()}`,
      date: new Date(),
      supplierName: supplier.name,
      counterpartyId: supplier.id,
      metalId: gold.id,
      purityId: purity.id,
      weightGrams: "5.0000",
      ratePerGram: "7000",
      paymentMode: "CASH",
      deliveryDone: true,
    });
    await postPurchase(user.id, "ADMIN", stock.id);
    purchaseIds.push(stock.id);
  });

  afterAll(async () => {
    for (const id of paymentIds) {
      const payment = await Payment.findByPk(id);
      if (payment?.status === "POSTED") await cancelPayment(id, user.id, "Phase 2 test reversal");
    }
    for (const id of saleIds) {
      const sale = await Sale.findByPk(id);
      if (sale?.status === "POSTED") await cancelSale(user.id, "ADMIN", id, "Phase 2 test reversal");
    }
    for (const id of purchaseIds) {
      const row = await Purchase.findByPk(id);
      if (row?.status === "POSTED") await cancelPurchase(user.id, "ADMIN", id, "Phase 2 test reversal");
    }
    if (saleIds.length) {
      await SaleRateHistory.destroy({ where: { saleId: saleIds } });
      await StockMovement.destroy({ where: { saleId: saleIds } });
      await SaleItem.destroy({ where: { saleId: saleIds } });
      await Sale.destroy({ where: { id: saleIds } });
    }
    if (paymentIds.length) await Payment.destroy({ where: { id: paymentIds } });
    if (purchaseIds.length) {
      await StockMovement.destroy({ where: { purchaseId: purchaseIds } });
      await Purchase.destroy({ where: { id: purchaseIds } });
    }
    await Counterparty.destroy({ where: { id: [customer.id, supplier.id] } });
  });

  it("stores booking rate, origin, discount, and charges and includes them in the bill total", async () => {
    const before = await getPartyOutstanding(customer.id);
    const sale = await createSale(user.id, "ADMIN", {
      invoiceNumber: `SAL-P2-${Date.now()}`,
      date: new Date(),
      buyerName: customer.name,
      counterpartyId: customer.id,
      paymentMode: "CASH",
      deliveryDone: true,
      items: [
        {
          itemCode: "GD",
          itemName: "Gold bar",
          metalId: gold.id,
          purityId: purity.id,
          weightGrams: "1.0000",
          ratePerGram: "1000",
          bookingRatePerGram: "900",
          makingCharge: "55",
          origin: "Counter",
          discountAmount: "10",
          otherCharges: "5",
        },
        {
          itemCode: "GD2",
          itemName: "Gold coin",
          metalId: gold.id,
          purityId: purity.id,
          weightGrams: "0.5000",
          ratePerGram: "1000",
          origin: "Booking",
        },
      ],
    });
    saleIds.push(sale.id);
    const items = await SaleItem.findAll({ where: { saleId: sale.id }, order: [["lineNumber", "ASC"]] });
    expect(items).toHaveLength(2);
    expect(items[0].origin).toBe("Counter");
    expect(new Decimal(items[0].bookingRatePerGram || 0).toFixed(4)).toBe("900.0000");
    expect(new Decimal(items[0].ratePerGram).toFixed(4)).toBe("1000.0000");
    expect(new Decimal(items[0].discountAmount || 0).toFixed(2)).toBe("10.00");
    expect(new Decimal(items[0].otherCharges || 0).toFixed(2)).toBe("5.00");
    // Line1: 1000 + 55 making + 5 other − 10 discount = 1050; Line2: 500; grand = 1550
    expect(new Decimal(sale.totalAmount).toFixed(2)).toBe("1550.00");
    expect(await Payment.count({ where: { linkedSaleId: sale.id } })).toBe(0);

    await postSale(user.id, "ADMIN", sale.id);
    const movement = await StockMovement.findAll({ where: { saleId: sale.id, movementType: "SALE" } });
    const sold = movement.reduce((sum, row) => sum.plus(row.weightGrams), new Decimal(0));
    expect(sold.toFixed(4)).toBe("-1.5000");

    const afterSale = await getPartyOutstanding(customer.id);
    expect(afterSale.netOutstanding.minus(before.netOutstanding).toFixed(2)).toBe("1550.00");

    const { saveBankAccount } = await import("../../src/backend/services/bank-account-service");
    const { BankAccount, BankLedger } = await import("../../src/backend/db");
    const account = await saveBankAccount({
      accountName: `P2 Bank ${Date.now()}`,
      bankName: "Test Bank",
      accountReference: `••••${Date.now().toString().slice(-4)}`,
      openingBalance: "0.00",
      isActive: true,
    });
    const receipt = await createPayment({
      type: "PAYMENT_RECEIVED",
      counterpartyId: customer.id,
      amount: "400.00",
      paymentMode: "BANK_TRANSFER",
      bankAccountId: account.id,
      linkedSaleId: sale.id,
      referenceNumber: `P2-${Date.now()}`,
      createdById: user.id,
    });
    paymentIds.push(receipt.id);
    const afterReceipt = await getPartyOutstanding(customer.id);
    expect(afterSale.netOutstanding.minus(afterReceipt.netOutstanding).toFixed(2)).toBe("400.00");
    const kept = await Sale.findByPk(sale.id);
    expect(new Decimal(kept!.totalAmount).toFixed(2)).toBe("1550.00");
    expect(kept!.status).toBe("POSTED");
    // Partial receipt (400 of 1550) must not mark the invoice fully paid.
    expect(kept!.paymentDone).toBe(false);

    await cancelSale(user.id, "ADMIN", sale.id, "Phase 2 reversal check");
    const reversal = await StockMovement.findAll({ where: { saleId: sale.id, movementType: "SALE_CANCEL" } });
    const restored = reversal.reduce((sum, row) => sum.plus(row.weightGrams), new Decimal(0));
    expect(restored.toFixed(4)).toBe("1.5000");
    const cancelledPayment = await Payment.findByPk(receipt.id);
    expect(cancelledPayment?.status).toBe("CANCELLED");
    await BankLedger.destroy({ where: { bankAccountId: account.id } });
    await BankAccount.destroy({ where: { id: account.id } });
  });

  it("keeps the previous unfixed rate when the shop rate is fixed", async () => {
    const sale = await createSale(user.id, "ADMIN", {
      invoiceNumber: `SAL-P2-FIX-${Date.now()}`,
      date: new Date(),
      buyerName: customer.name,
      counterpartyId: customer.id,
      paymentMode: "BANK_TRANSFER",
      rateType: "UNFIXED",
      deliveryDone: true,
      items: [{
        metalId: gold.id,
        purityId: purity.id,
        weightGrams: "1.0000",
        ratePerGram: "100",
        origin: "Unfixed",
      }],
    });
    saleIds.push(sale.id);
    await postSale(user.id, "ADMIN", sale.id);
    await fixSaleRate(user.id, "ADMIN", sale.id, "140", "Locked later");

    const current = await Sale.findByPk(sale.id);
    const history = await SaleRateHistory.findAll({ where: { saleId: sale.id } });
    expect(new Decimal(current!.ratePerGram).toFixed(4)).toBe("140.0000");
    expect(new Decimal(current!.totalAmount).toFixed(2)).toBe("140.00");
    expect(history).toHaveLength(1);
    expect(new Decimal(history[0].previousRatePerGram).toFixed(4)).toBe("100.0000");
    expect(new Decimal(history[0].previousTotalAmount).toFixed(2)).toBe("100.00");
    expect(new Decimal(history[0].newRatePerGram).toFixed(4)).toBe("140.0000");
  });
});
