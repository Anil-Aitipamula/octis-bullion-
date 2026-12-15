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
  PartyWriteOff,
  ExchangeEntry,
  ExchangeItem,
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
  updatePurchase,
  cancelPurchase,
  attachPurchasePaymentSummaries,
} from "../../src/backend/services/purchase-service";
import { saveExchange, postExchange, cancelExchange } from "../../src/backend/services/exchange-service";
import { getPartyOutstanding, cancelPayment, editPayment } from "../../src/backend/services/payment-service";
import { createPartyWriteOff, cancelPartyWriteOff } from "../../src/backend/services/party-writeoff-service";
import { listOutstandingMaster } from "../../src/backend/services/outstanding-service";

describe("Customer Store Credit & Vendor Credit Lifecycle", () => {
  let admin: User;
  let customer: Counterparty;
  let vendor: Counterparty;
  let metal: Metal;
  let purity: Purity;
  let purityAlt: Purity;
  const createdSaleIds: string[] = [];
  const createdPurchaseIds: string[] = [];
  const createdExchangeIds: string[] = [];
  const openingStockIds: string[] = [];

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

    purityAlt =
      (await Purity.findOne({ where: { metalId: metal.id, label: "24K" } })) ||
      (await Purity.create({
        metalId: metal.id,
        label: "24K",
        fineness: "0.9990",
        isActive: true,
      }));

    // Ensure enough stock for sales in both purities
    const opening = await StockMovement.create({
      metalId: metal.id,
      purityId: purity.id,
      movementType: "OPENING",
      weightGrams: "1000.0000",
      createdById: admin.id,
      reference: "Store credit test opening",
    });
    openingStockIds.push(opening.id);
    const openingAlt = await StockMovement.create({
      metalId: metal.id,
      purityId: purityAlt.id,
      movementType: "OPENING",
      weightGrams: "1000.0000",
      createdById: admin.id,
      reference: "Store credit test opening alt purity",
    });
    openingStockIds.push(openingAlt.id);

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
    for (const id of createdExchangeIds) {
      await PartyWriteOff.destroy({ where: { exchangeId: id } }).catch(() => undefined);
      await PartyCreditEntry.destroy({ where: { exchangeId: id } }).catch(() => undefined);
      await StockMovement.destroy({ where: { exchangeId: id } }).catch(() => undefined);
      await ExchangeItem.destroy({ where: { exchangeId: id } }).catch(() => undefined);
      await ExchangeEntry.destroy({ where: { id } }).catch(() => undefined);
    }
    for (const id of createdSaleIds) {
      await PartyWriteOff.destroy({ where: { saleId: id } }).catch(() => undefined);
      await PartyCreditEntry.destroy({ where: { saleId: id } }).catch(() => undefined);
      await Payment.destroy({ where: { linkedSaleId: id } }).catch(() => undefined);
      await StockMovement.destroy({ where: { saleId: id } }).catch(() => undefined);
      await Sale.destroy({ where: { id } }).catch(() => undefined);
    }
    for (const id of createdPurchaseIds) {
      await PartyWriteOff.destroy({ where: { purchaseId: id } }).catch(() => undefined);
      await PartyCreditEntry.destroy({ where: { purchaseId: id } }).catch(() => undefined);
      await Payment.destroy({ where: { linkedPurchaseId: id } }).catch(() => undefined);
      await StockMovement.destroy({ where: { purchaseId: id } }).catch(() => undefined);
      await Purchase.destroy({ where: { id } }).catch(() => undefined);
    }
    await PartyWriteOff.destroy({ where: { counterpartyId: [customer.id, vendor.id] } }).catch(() => undefined);
    await PartyCreditEntry.destroy({ where: { counterpartyId: [customer.id, vendor.id] } }).catch(() => undefined);
    await Counterparty.destroy({ where: { id: [customer.id, vendor.id] } }).catch(() => undefined);
    for (const stockId of openingStockIds) {
      await StockMovement.destroy({ where: { id: stockId } }).catch(() => undefined);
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

  it("preserves a linked receipt's vendor credit book when replacing the voucher", async () => {
    const before = await getPartyOutstanding(vendor.id);
    const { sale } = await createAndPostSale(admin.id, "ADMIN", {
      invoiceNumber: "",
      date: new Date("2026-11-12"),
      buyerName: vendor.name,
      counterpartyId: vendor.id,
      metalId: metal.id,
      purityId: purity.id,
      weightGrams: "1",
      ratePerGram: "100",
      paymentMode: "CASH",
      cashAmount: "150",
    });
    createdSaleIds.push(sale.id);
    const original = (await Payment.findOne({ where: { linkedSaleId: sale.id } }))!;
    await editPayment(admin.id, "ADMIN", original.id, original.updatedAt, "Correct receipt amount", {
      type: "PAYMENT_RECEIVED",
      counterpartyId: vendor.id,
      linkedSaleId: sale.id,
      amount: "140",
      paymentMode: "CASH",
    });
    const after = await getPartyOutstanding(vendor.id);
    expect(after.vendorCreditBalance.minus(before.vendorCreditBalance).toFixed(2)).toBe("40.00");
    expect(after.storeCreditBalance.eq(before.storeCreditBalance)).toBe(true);
    expect(new Decimal((await Sale.findByPk(sale.id))!.excessCredit).toFixed(2)).toBe("40.00");
  });

  it("writes off excess overpayment or unpaid balance cleanly and supports standalone write-off reversal", async () => {
    const woCustomer = await Counterparty.create({
      name: `WO Customer ${Date.now()}`,
      type: "CUSTOMER",
      phone: "9900003333",
      isActive: true,
    });

    try {
      // Case A: Excess waived (photo: 26,333.16 bill paid 26,533.00 cash with waiveExcess=true)
      const { sale: sWaive } = await createAndPostSale(admin.id, "ADMIN", {
        invoiceNumber: `WO-EX-${Date.now()}`,
        date: new Date(),
        buyerName: woCustomer.name,
        counterpartyId: woCustomer.id,
        paymentMode: "CASH",
        deliveryDone: true,
        cashAmount: "26533.00",
        waiveExcess: true,
        items: [
          {
            metalId: metal.id,
            purityId: purity.id,
            weightGrams: "1.0000",
            ratePerGram: "26333.16",
          },
        ],
      });
      createdSaleIds.push(sWaive.id);

      const outAfterWaive = await getPartyOutstanding(woCustomer.id);
      expect(outAfterWaive.storeCreditBalance.toFixed(2)).toBe("0.00");
      expect(outAfterWaive.netOutstanding.toFixed(2)).toBe("0.00");
      expect(new Decimal(sWaive.excessCredit).toFixed(2)).toBe("0.00");
      const woRow = await PartyWriteOff.findOne({ where: { saleId: sWaive.id, status: "POSTED" } });
      expect(woRow).not.toBeNull();
      expect(new Decimal(woRow!.amount).toFixed(2)).toBe("199.84");

      // Case B: Invoice write-off of unpaid balance (1000 bill, 990 cash, 10 write-off)
      const { sale: sInvWo } = await createAndPostSale(admin.id, "ADMIN", {
        invoiceNumber: `WO-BAL-${Date.now()}`,
        date: new Date(),
        buyerName: woCustomer.name,
        counterpartyId: woCustomer.id,
        paymentMode: "CASH",
        deliveryDone: true,
        cashAmount: "990.00",
        writeOffAmount: "10.00",
        items: [
          {
            metalId: metal.id,
            purityId: purity.id,
            weightGrams: "1.0000",
            ratePerGram: "1000.00",
          },
        ],
      });
      createdSaleIds.push(sInvWo.id);
      const [sInvWoRow] = await attachSalePaymentSummaries([
        (await Sale.findByPk(sInvWo.id))!.get({ plain: true }),
      ]);
      expect(sInvWoRow.paymentStatus).toBe("PAID");
      expect(new Decimal(sInvWoRow.amountPaid).toFixed(2)).toBe("1000.00");

      // Case C: Standalone receivable write-off + cancellation
      const { sale: sUnpaid } = await createAndPostSale(admin.id, "ADMIN", {
        invoiceNumber: `WO-ST-${Date.now()}`,
        date: new Date(),
        buyerName: woCustomer.name,
        counterpartyId: woCustomer.id,
        paymentMode: "CASH",
        deliveryDone: true,
        items: [
          {
            metalId: metal.id,
            purityId: purity.id,
            weightGrams: "1.0000",
            ratePerGram: "500.00",
          },
        ],
      });
      createdSaleIds.push(sUnpaid.id);

      const outBeforeStandalone = await getPartyOutstanding(woCustomer.id);
      const createdWo = await createPartyWriteOff(admin.id, "ADMIN", {
        counterpartyId: woCustomer.id,
        book: "RECEIVABLE",
        amount: "50.00",
        reason: "Test write-off",
      });
      const outAfterStandalone = await getPartyOutstanding(woCustomer.id);
      expect(
        outBeforeStandalone.customerReceivableOutstanding
          .minus(outAfterStandalone.customerReceivableOutstanding)
          .toFixed(2),
      ).toBe("50.00");

      const master = await listOutstandingMaster();
      const custMaster = master.rows.find((r) => r.id === woCustomer.id);
      expect(custMaster).toBeDefined();
      expect(new Decimal(custMaster!.cash).toFixed(2)).toBe(
        outAfterStandalone.netOutstanding.toFixed(2),
      );

      await cancelPartyWriteOff(admin.id, "ADMIN", createdWo.id, "Reverse test write-off");
      const outReverted = await getPartyOutstanding(woCustomer.id);
      expect(outReverted.customerReceivableOutstanding.toFixed(2)).toBe(
        outBeforeStandalone.customerReceivableOutstanding.toFixed(2),
      );
    } finally {
      const woSales = await Sale.findAll({
        where: { counterpartyId: woCustomer.id },
        attributes: ["id"],
      });
      const woSaleIds = woSales.map((s) => s.id);
      if (woSaleIds.length > 0) {
        await PartyWriteOff.destroy({ where: { saleId: woSaleIds } }).catch(() => undefined);
        await PartyCreditEntry.destroy({ where: { saleId: woSaleIds } }).catch(() => undefined);
        await Payment.destroy({ where: { linkedSaleId: woSaleIds } }).catch(() => undefined);
        await StockMovement.destroy({ where: { saleId: woSaleIds } }).catch(() => undefined);
        await Sale.destroy({ where: { id: woSaleIds } }).catch(() => undefined);
      }
      await PartyWriteOff.destroy({ where: { counterpartyId: woCustomer.id } }).catch(() => undefined);
      await PartyCreditEntry.destroy({ where: { counterpartyId: woCustomer.id } }).catch(() => undefined);
      await Payment.destroy({ where: { counterpartyId: woCustomer.id } }).catch(() => undefined);
      await Counterparty.destroy({ where: { id: woCustomer.id } }).catch(() => undefined);
    }
  });

  it("saves purity edits on posted purchase, sale, and exchange", async () => {
    const { purchase } = await createAndPostPurchase(admin.id, "ADMIN", {
      invoiceNumber: `PUR-EDIT-${Date.now()}`,
      date: new Date(),
      supplierName: vendor.name,
      counterpartyId: vendor.id,
      metalId: metal.id,
      purityId: purity.id,
      weightGrams: "5.0000",
      ratePerGram: "1000.00",
      paymentMode: "CASH",
      deliveryDone: true,
    });
    createdPurchaseIds.push(purchase.id);

    const updatedPurchase = await updatePurchase(admin.id, "ADMIN", purchase.id, {
      purityId: purityAlt.id,
    });
    expect(updatedPurchase.purchase.purityId).toBe(purityAlt.id);

    const { sale } = await createAndPostSale(admin.id, "ADMIN", {
      invoiceNumber: `SALE-EDIT-${Date.now()}`,
      date: new Date(),
      buyerName: customer.name,
      counterpartyId: customer.id,
      paymentMode: "CASH",
      deliveryDone: true,
      items: [
        {
          metalId: metal.id,
          purityId: purity.id,
          weightGrams: "3.0000",
          ratePerGram: "1000.00",
        },
      ],
    });
    createdSaleIds.push(sale.id);

    const updatedSale = await updateSale(admin.id, "ADMIN", sale.id, {
      purityId: purityAlt.id,
    });
    expect(updatedSale.sale.purityId).toBe(purityAlt.id);

    const ex = await saveExchange(admin.id, "ADMIN", {
      voucherNumber: `EX-EDIT-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      metalId: metal.id,
      purityId: purity.id,
      counterpartyId: customer.id,
      partyName: customer.name,
      mode: "PURCHASE",
      purchaseRate: "1000",
      purchaseReceipt: "2000.00",
      items: [
        {
          itemName: "Old Gold",
          metalId: metal.id,
          purityId: purity.id,
          grossWeight: "2.0000",
          fineWeight: "2.0000",
        },
      ],
    });
    createdExchangeIds.push(ex.id);
    await postExchange(admin.id, "ADMIN", ex.id, {});

    const updatedEx = await saveExchange(admin.id, "ADMIN", {
      id: ex.id,
      voucherNumber: ex.voucherNumber,
      date: new Date().toISOString().slice(0, 10),
      metalId: metal.id,
      purityId: purityAlt.id,
      counterpartyId: customer.id,
      partyName: customer.name,
      mode: "PURCHASE",
      purchaseRate: "1000",
      purchaseReceipt: "2000.00",
      items: [
        {
          itemName: "Old Gold",
          metalId: metal.id,
          purityId: purityAlt.id,
          grossWeight: "2.0000",
          fineWeight: "2.0000",
        },
      ],
    });
    expect(updatedEx.purityId).toBe(purityAlt.id);
    await cancelExchange(admin.id, "ADMIN", ex.id, "Cleanup");
  });
});
