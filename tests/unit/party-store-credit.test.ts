import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import {
  sequelize,
  Counterparty,
  User,
  Metal,
  Purity,
  Payment,
  Sale,
  Purchase,
  PartyCreditEntry,
  StockMovement,
} from "../../src/backend/db";
import { ensurePartyCreditSchema } from "../../src/backend/db/ensure-party-credit";
import {
  createAndPostSale,
  updateSale,
  cancelSale,
  attachSalePaymentSummaries,
} from "../../src/backend/services/sale-service";
import {
  createAndPostPurchase,
  cancelPurchase,
  attachPurchasePaymentSummaries,
} from "../../src/backend/services/purchase-service";
import { getPartyOutstanding, cancelPayment } from "../../src/backend/services/payment-service";

describe("Customer Store Credit & Vendor Credit Lifecycle", () => {
  let admin: User;
  let customer: Counterparty;
  let vendor: Counterparty;
  let metal: Metal;
  let purity: Purity;
  const createdSaleIds: string[] = [];
  const createdPurchaseIds: string[] = [];
  let openingStockId: string | null = null;

  beforeAll(async () => {
    await sequelize.authenticate();
    await ensurePartyCreditSchema();

    admin =
      (await User.findOne({ where: { role: "ADMIN" } })) ||
      (await User.create({
        id: `usr_credit_${Date.now()}`,
        name: "Credit Tester",
        email: `credit_${Date.now()}@bullion.test`,
        role: "ADMIN",
      }));

    metal =
      (await Metal.findOne({ where: { code: "GOLD" } })) ||
      (await Metal.create({ code: "GOLD", name: "Gold", type: "GOLD", isActive: true }));

    purity =
      (await Purity.findOne({ where: { metalId: metal.id, label: "22K" } })) ||
      (await Purity.create({
        metalId: metal.id,
        label: "22K",
        fineness: "0.9160",
        isActive: true,
      }));

    // Ensure enough stock for sales
    const opening = await StockMovement.create({
      metalId: metal.id,
      purityId: purity.id,
      movementType: "OPENING",
      weightGrams: "1000.0000",
      createdById: admin.id,
      reference: "Store credit test opening",
    });
    openingStockId = opening.id;

    customer = await Counterparty.create({
      name: `Credit Customer ${Date.now()}`,
      type: "CUSTOMER",
      phone: "9900001111",
      isActive: true,
    });

    vendor = await Counterparty.create({
      name: `Credit Vendor ${Date.now()}`,
      type: "SUPPLIER",
      phone: "9900002222",
      isActive: true,
    });
  });

  afterAll(async () => {
    for (const id of createdSaleIds) {
      await PartyCreditEntry.destroy({ where: { saleId: id } }).catch(() => undefined);
      await Payment.destroy({ where: { linkedSaleId: id } }).catch(() => undefined);
      await StockMovement.destroy({ where: { saleId: id } }).catch(() => undefined);
      await Sale.destroy({ where: { id } }).catch(() => undefined);
    }
    for (const id of createdPurchaseIds) {
      await PartyCreditEntry.destroy({ where: { purchaseId: id } }).catch(() => undefined);
      await Payment.destroy({ where: { linkedPurchaseId: id } }).catch(() => undefined);
      await StockMovement.destroy({ where: { purchaseId: id } }).catch(() => undefined);
      await Purchase.destroy({ where: { id } }).catch(() => undefined);
    }
    await PartyCreditEntry.destroy({ where: { counterpartyId: [customer.id, vendor.id] } }).catch(() => undefined);
    await Counterparty.destroy({ where: { id: [customer.id, vendor.id] } }).catch(() => undefined);
    if (openingStockId) {
      await StockMovement.destroy({ where: { id: openingStockId } }).catch(() => undefined);
    }
  });

  it("moves customer overpayment to store credit and reduces next sale from store credit", async () => {
    // Sale 1: 10g @ 1000 = 10,000, partial 1,000 first then edit paying 11,500 -> excess 2,500
    const s1 = await createAndPostSale(admin.id, "ADMIN", {
      invoiceNumber: `SC-S1-${Date.now()}`,
      date: new Date(),
      buyerName: customer.name,
      counterpartyId: customer.id,
      paymentMode: "CASH",
      deliveryDone: true,
      cashAmount: "1000.00",
      items: [
        {
          metalId: metal.id,
          purityId: purity.id,
          weightGrams: "10.0000",
          ratePerGram: "1000.0000",
        },
      ],
    });
    createdSaleIds.push(s1.sale.id);

    await updateSale(admin.id, "ADMIN", s1.sale.id, {
      cashAmount: "11500.00",
    });

    const outAfter1 = await getPartyOutstanding(customer.id);
    expect(outAfter1.storeCreditBalance.toFixed(2)).toBe("2500.00");
    expect(outAfter1.netOutstanding.toFixed(2)).toBe("-2500.00");

    // Sale 2: 5g @ 1000 = 5,000, uses 2,500 store credit + 2,500 cash
    const s2 = await createAndPostSale(admin.id, "ADMIN", {
      invoiceNumber: `SC-S2-${Date.now()}`,
      date: new Date(),
      buyerName: customer.name,
      counterpartyId: customer.id,
      paymentMode: "CASH",
      deliveryDone: true,
      creditUsed: "2500.00",
      cashAmount: "2500.00",
      items: [
        {
          metalId: metal.id,
          purityId: purity.id,
          weightGrams: "5.0000",
          ratePerGram: "1000.0000",
        },
      ],
    });
    createdSaleIds.push(s2.sale.id);

    const outAfter2 = await getPartyOutstanding(customer.id);
    expect(outAfter2.storeCreditBalance.toFixed(2)).toBe("0.00");
    expect(outAfter2.netOutstanding.toFixed(2)).toBe("0.00");

    const [s1Row, s2Row] = await attachSalePaymentSummaries([
      (await Sale.findByPk(s1.sale.id))!.get({ plain: true }),
      (await Sale.findByPk(s2.sale.id))!.get({ plain: true }),
    ]);
    expect(s1Row.paymentStatus).toBe("PAID");
    expect(s1Row.excessCredit).toBe("2500.00");
    expect(s2Row.paymentStatus).toBe("PAID");
    expect(s2Row.creditUsed).toBe("2500.00");
    expect(s2Row.amountPaid).toBe("5000.00");

    // Cancelling Sale 1 while Sale 2 consumed its credit must be blocked
    await expect(
      cancelSale(admin.id, "ADMIN", s1.sale.id, "Attempt cancel spent credit"),
    ).rejects.toThrow(/already been applied/i);

    // Cancelling Sale 2 restores the 2,500 store credit
    await cancelSale(admin.id, "ADMIN", s2.sale.id, "Customer cancelled order 2");
    const outAfterCancel2 = await getPartyOutstanding(customer.id);
    expect(outAfterCancel2.storeCreditBalance.toFixed(2)).toBe("2500.00");
    expect(outAfterCancel2.netOutstanding.toFixed(2)).toBe("-2500.00");
  });

  it("moves vendor overpayment to vendor credit and reduces next purchase from vendor credit", async () => {
    // Purchase 1: 10g @ 1000 = 10,000, paid 13,000 -> vendor credit 3,000
    const p1 = await createAndPostPurchase(admin.id, "ADMIN", {
      invoiceNumber: `VC-P1-${Date.now()}`,
      date: new Date(),
      supplierName: vendor.name,
      counterpartyId: vendor.id,
      metalId: metal.id,
      purityId: purity.id,
      weightGrams: "10.0000",
      ratePerGram: "1000.0000",
      paymentMode: "CASH",
      deliveryDone: true,
      cashAmount: "13000.00",
    });
    createdPurchaseIds.push(p1.purchase.id);

    const outAfter1 = await getPartyOutstanding(vendor.id);
    expect(outAfter1.vendorCreditBalance.toFixed(2)).toBe("3000.00");
    expect(outAfter1.netOutstanding.toFixed(2)).toBe("3000.00");

    // Purchase 2: 5g @ 1000 = 5,000, apply 3,000 vendor credit + pay 2,000 cash
    const p2 = await createAndPostPurchase(admin.id, "ADMIN", {
      invoiceNumber: `VC-P2-${Date.now()}`,
      date: new Date(),
      supplierName: vendor.name,
      counterpartyId: vendor.id,
      metalId: metal.id,
      purityId: purity.id,
      weightGrams: "5.0000",
      ratePerGram: "1000.0000",
      paymentMode: "CASH",
      deliveryDone: true,
      creditUsed: "3000.00",
      cashAmount: "2000.00",
    });
    createdPurchaseIds.push(p2.purchase.id);

    const outAfter2 = await getPartyOutstanding(vendor.id);
    expect(outAfter2.vendorCreditBalance.toFixed(2)).toBe("0.00");
    expect(outAfter2.netOutstanding.toFixed(2)).toBe("0.00");

    const [p2Row] = await attachPurchasePaymentSummaries([
      (await Purchase.findByPk(p2.purchase.id))!.get({ plain: true }),
    ]);
    expect(p2Row.paymentStatus).toBe("PAID");
    expect(p2Row.creditUsed).toBe("3000.00");
    expect(p2Row.amountPaid).toBe("5000.00");

    // Cancel Purchase 2 restores vendor credit 3,000; then cancelling Purchase 1's payment reverses it
    await cancelPurchase(admin.id, "ADMIN", p2.purchase.id, "Vendor order 2 cancelled");
    const outRestored = await getPartyOutstanding(vendor.id);
    expect(outRestored.vendorCreditBalance.toFixed(2)).toBe("3000.00");

    const p1Payments = await Payment.findAll({
      where: { linkedPurchaseId: p1.purchase.id, status: "POSTED" },
    });
    expect(p1Payments.length).toBe(1);
    await cancelPayment(p1Payments[0].id, admin.id, "Mistake payment");
    const outFinal = await getPartyOutstanding(vendor.id);
    expect(new Decimal(outFinal.vendorCreditBalance).toFixed(2)).toBe("0.00");
  });

  it("credits customer storeCreditBalance (not vendorCreditBalance) when a customer is overpaid on Purchase", async () => {
    const before = await getPartyOutstanding(customer.id);
    const beforeStore = new Decimal(before.storeCreditBalance);

    const custPurchase = await createAndPostPurchase(admin.id, "ADMIN", {
      invoiceNumber: `SC-CP-${Date.now()}`,
      date: new Date(),
      supplierName: customer.name,
      counterpartyId: customer.id,
      metalId: metal.id,
      purityId: purity.id,
      weightGrams: "2.0000",
      ratePerGram: "1000.0000",
      paymentMode: "CASH",
      deliveryDone: true,
      cashAmount: "3500.00",
    });
    createdPurchaseIds.push(custPurchase.purchase.id);

    const out = await getPartyOutstanding(customer.id);
    expect(new Decimal(out.storeCreditBalance).toFixed(2)).toBe(beforeStore.plus("1500.00").toFixed(2));
    expect(new Decimal(out.vendorCreditBalance).toFixed(2)).toBe("0.00");

    await cancelPurchase(admin.id, "ADMIN", custPurchase.purchase.id, "Customer purchase reversed");
    const outReverted = await getPartyOutstanding(customer.id);
    expect(new Decimal(outReverted.storeCreditBalance).toFixed(2)).toBe(beforeStore.toFixed(2));
  });
});
