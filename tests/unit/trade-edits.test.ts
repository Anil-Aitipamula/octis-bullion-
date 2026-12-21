import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AuditLog,
  Counterparty,
  ExchangeEntry,
  ExchangeItem,
  Metal,
  Payment,
  Purchase,
  Purity,
  RateBlock,
  RateBlockFulfillment,
  Sale,
  SaleItem,
  StockMovement,
  User,
} from "../../src/backend/db";
import {
  cancelExchange,
  getRecordedExchangeSettlement,
  listExchanges,
  listPendingInvoiceExchanges,
  postExchange,
  saveExchange,
  recordExchangePayment,
  setExchangeDelivery,
  setExchangePendingInvoice,
} from "../../src/backend/services/exchange-service";
import { ExchangeCashBankSchema } from "../../src/backend/validations/exchange";
import { createPayment } from "../../src/backend/services/payment-service";
import { createAndPostPurchase, createPurchase, deletePurchaseDraft, listPendingInvoicePurchases, postPurchase, setPurchasePendingInvoice, updatePurchase } from "../../src/backend/services/purchase-service";
import { createRateBlock, fulfillRateBlock } from "../../src/backend/services/rate-block-service";
import { cancelSale, createAndPostSale, createSale, deleteSaleDraft, listPendingInvoiceSales, postSale, setSalePendingInvoice, updateSale } from "../../src/backend/services/sale-service";

describe("trade register changes", () => {
  let admin: User;
  let gold: Metal;
  let original: Purity;
  let corrected: Purity;
  let party: Counterparty;
  const saleIds: string[] = [];
  const purchaseIds: string[] = [];
  const exchangeIds: string[] = [];
  const fixtureMovementIds: string[] = [];
  const bookingIds: string[] = [];
  const paymentIds: string[] = [];

  beforeAll(async () => {
    admin = (await User.findOne({ where: { role: "ADMIN" } }))!;
    gold = (await Metal.findOne({ where: { code: "GOLD" } }))!;
    const fixture = randomUUID();
    party = await Counterparty.create({ name: `Trade edit ${fixture}`, type: "BOTH" });
    [original, corrected] = await Purity.bulkCreate([
      { id: randomUUID(), metalId: gold.id, label: `Edit original ${fixture}`, fineness: "0.9160" },
      { id: randomUUID(), metalId: gold.id, label: `Edit corrected ${fixture}`, fineness: "0.9990" },
    ]);
  });

  afterAll(async () => {
    await AuditLog.destroy({ where: { entityId: [...saleIds, ...purchaseIds, ...exchangeIds, ...bookingIds, ...paymentIds] } });
    await RateBlockFulfillment.destroy({ where: { rateBlockId: bookingIds } });
    await RateBlock.destroy({ where: { id: bookingIds } });
    await Payment.destroy({ where: { id: paymentIds } });
    await StockMovement.destroy({ where: { id: fixtureMovementIds } });
    await StockMovement.destroy({ where: { saleId: saleIds } });
    await StockMovement.destroy({ where: { purchaseId: purchaseIds } });
    await StockMovement.destroy({ where: { exchangeId: exchangeIds } });
    await SaleItem.destroy({ where: { saleId: saleIds } });
    await ExchangeItem.destroy({ where: { exchangeId: exchangeIds } });
    await Sale.destroy({ where: { id: saleIds } });
    await Purchase.destroy({ where: { id: purchaseIds } });
    await ExchangeEntry.destroy({ where: { id: exchangeIds } });
    await Purity.destroy({ where: { id: [original.id, corrected.id] } });
    await party.destroy();
  });

  async function stock(purity: Purity) {
    const grams = await StockMovement.sum("weightGrams", {
      where: { metalId: gold.id, purityId: purity.id },
    });
    return new Decimal(grams || 0).toFixed(4);
  }

  it("delivers a posted sale from the corrected purity even if the old bucket is empty", async () => {
    const fixture = await StockMovement.create({
      metalId: gold.id,
      purityId: corrected.id,
      movementType: "ADJUSTMENT_INCREASE",
      weightGrams: "3",
      createdById: admin.id,
    });
    fixtureMovementIds.push(fixture.id);
    const { sale } = await createAndPostSale(admin.id, "ADMIN", {
      invoiceNumber: "",
      date: new Date(),
      buyerName: "Trade edit fixture",
      metalId: gold.id,
      purityId: original.id,
      weightGrams: "2",
      ratePerGram: "5000",
      paymentMode: "CASH",
      deliveryDone: false,
    });
    saleIds.push(sale.id);

    const updated = await updateSale(admin.id, "ADMIN", sale.id, {
      purityId: corrected.id,
      deliveryDone: true,
    });
    expect(updated.sale.purityId).toBe(corrected.id);
    expect(updated.sale.deliveryDone).toBe(true);
    expect((await SaleItem.findOne({ where: { saleId: sale.id } }))?.purityId).toBe(corrected.id);
    expect(await stock(original)).toBe("0.0000");
    expect(await stock(corrected)).toBe("1.0000");

    await expect(updateSale(admin.id, "ADMIN", sale.id, { purityId: original.id }))
      .rejects.toThrow(/Insufficient stock/);
    expect((await Sale.findByPk(sale.id))?.purityId).toBe(corrected.id);
    expect(await stock(corrected)).toBe("1.0000");

    await updateSale(admin.id, "ADMIN", sale.id, { weightGrams: "1" });
    await cancelSale(admin.id, "ADMIN", sale.id, "Trade edit fixture");
    expect(await stock(corrected)).toBe("3.0000");
    await fixture.destroy();
  });

  it("corrects the stock bucket on a legacy posted purchase with a stale delivery flag", async () => {
    const { purchase } = await createAndPostPurchase(admin.id, "ADMIN", {
      invoiceNumber: "",
      date: new Date(),
      supplierName: "Trade edit fixture",
      metalId: gold.id,
      purityId: original.id,
      weightGrams: "2",
      ratePerGram: "5000",
      paymentMode: "CASH",
      deliveryDone: true,
    });
    purchaseIds.push(purchase.id);
    await expect(deletePurchaseDraft(admin.id, "ADMIN", purchase.id, "Duplicate"))
      .rejects.toThrow(/Only draft purchases/);
    await Purchase.update({ deliveryDone: false }, { where: { id: purchase.id } });

    const updated = await updatePurchase(admin.id, "ADMIN", purchase.id, { purityId: corrected.id });
    expect(updated.purchase.purityId).toBe(corrected.id);
    expect(updated.purchase.deliveryDone).toBe(true);
    expect(await stock(original)).toBe("0.0000");
    expect(await stock(corrected)).toBe("2.0000");
  });

  it("edits and cancels a posted weight-for-weight exchange with an empty vault bucket", async () => {
    const purchaseStock = await stock(corrected);
    const input = {
      date: new Date(),
      metalId: gold.id,
      purityId: original.id,
      partyName: "Trade edit fixture",
      mode: "EXCHANGE" as const,
      targetFineWeight: "2",
      items: [{ grossWeight: "4", touch: "50", fineWeight: "2" }],
    };
    const draft = await saveExchange(admin.id, "ADMIN", input);
    exchangeIds.push(draft.id);
    await postExchange(admin.id, "ADMIN", draft.id);

    const updated = await saveExchange(admin.id, "ADMIN", {
      ...input,
      id: draft.id,
      voucherNumber: draft.voucherNumber,
      purityId: corrected.id,
      items: [{ grossWeight: "5", touch: "40", fineWeight: "2" }],
    });
    expect(updated.status).toBe("POSTED");
    expect(updated.purityId).toBe(corrected.id);
    expect(new Decimal(updated.items![0].touch!).toFixed(4)).toBe("40.0000");

    await cancelExchange(admin.id, "ADMIN", draft.id, "Trade edit fixture");
    expect(await stock(original)).toBe("0.0000");
    expect(await stock(corrected)).toBe(purchaseStock);
    const movements = await StockMovement.findAll({ where: { exchangeId: draft.id } });
    const oldReceipts = movements.filter((row) =>
      row.purityId === original.id && row.movementType === "EXCHANGE_RECEIPT_CANCEL",
    );
    expect(oldReceipts).toHaveLength(1);
  });

  it("lets staff delete a sale draft and releases its rate booking without moving stock", async () => {
    const draft = await createSale(admin.id, "STAFF", {
      invoiceNumber: "",
      date: new Date(),
      buyerName: party.name,
      counterpartyId: party.id,
      metalId: gold.id,
      purityId: original.id,
      weightGrams: "1",
      ratePerGram: "5000",
      paymentMode: "CASH",
    });
    saleIds.push(draft.id);
    const booking = await createRateBlock(admin.id, "ADMIN", {
      counterpartyId: party.id,
      metalId: gold.id,
      purityId: original.id,
      blockedWeightGrams: "1",
      blockedRatePerGram: "5000",
    });
    bookingIds.push(booking.id);
    await fulfillRateBlock(admin.id, "STAFF", booking.id, draft.id);

    const deleted = await deleteSaleDraft(admin.id, "STAFF", draft.id, "Duplicate invoice");

    expect(deleted.status).toBe("CANCELLED");
    expect(deleted.cancelReason).toBe("Deleted before posting: Duplicate invoice");
    expect(await StockMovement.count({ where: { saleId: draft.id } })).toBe(0);
    expect(await AuditLog.count({ where: { saleId: draft.id, action: "CANCEL" } })).toBe(1);
    await booking.reload();
    expect(booking.status).toBe("ACTIVE");
    expect(new Decimal(booking.fulfilledWeightGrams || 0).isZero()).toBe(true);
    expect(booking.fulfilledSaleId).toBeNull();
    await expect(postSale(admin.id, "STAFF", draft.id)).rejects.toThrow(/CANCELLED/);
    await expect(fulfillRateBlock(admin.id, "STAFF", booking.id, draft.id)).rejects.toThrow(/cancelled sale/);
  });

  it("requires an admin to delete a purchase draft with a posted payment", async () => {
    const draft = await createPurchase(admin.id, "STAFF", {
      invoiceNumber: "",
      date: new Date(),
      supplierName: party.name,
      counterpartyId: party.id,
      metalId: gold.id,
      purityId: original.id,
      weightGrams: "1",
      ratePerGram: "5000",
      paymentMode: "CASH",
    });
    purchaseIds.push(draft.id);
    const paymentInput = {
      type: "PAYMENT_MADE" as const,
      counterpartyId: party.id,
      amount: "100",
      paymentMode: "CASH" as const,
      linkedPurchaseId: draft.id,
      createdById: admin.id,
    };
    const payment = await createPayment(paymentInput);
    paymentIds.push(payment.id);

    await expect(deletePurchaseDraft(admin.id, "STAFF", draft.id, "Duplicate"))
      .rejects.toThrow(/not authorized/);
    expect((await Purchase.findByPk(draft.id))?.status).toBe("DRAFT");
    expect((await payment.reload()).status).toBe("POSTED");

    const deleted = await deletePurchaseDraft(admin.id, "ADMIN", draft.id, "Duplicate");
    expect(deleted.status).toBe("CANCELLED");
    expect((await payment.reload()).status).toBe("CANCELLED");
    expect(await StockMovement.count({ where: { purchaseId: draft.id } })).toBe(0);
    await expect(createPayment(paymentInput)).rejects.toThrow(/cancelled purchase/);
    await expect(postPurchase(admin.id, "STAFF", draft.id)).rejects.toThrow(/CANCELLED/);
  });

  it("tracks pending bills for cash trades independently of delivery and payments", async () => {
    const input = {
      invoiceNumber: "",
      date: new Date(),
      counterpartyId: party.id,
      metalId: gold.id,
      purityId: original.id,
      weightGrams: "1",
      ratePerGram: "5000",
      paymentMode: "CASH" as const,
      pendingInvoice: true,
    };
    const draft = await createSale(admin.id, "STAFF", { ...input, buyerName: party.name });
    saleIds.push(draft.id);
    const sale = await postSale(admin.id, "STAFF", draft.id);
    const { purchase } = await createAndPostPurchase(admin.id, "STAFF", {
      ...input,
      supplierName: party.name,
    });
    purchaseIds.push(purchase.id);

    expect(sale.pendingInvoice).toBe(true);
    expect(purchase.pendingInvoice).toBe(true);
    expect(await listPendingInvoiceSales({ search: sale.invoiceNumber })).toHaveLength(1);
    expect(await listPendingInvoicePurchases({ search: purchase.invoiceNumber })).toHaveLength(1);

    const updatedSale = await updateSale(admin.id, "STAFF", sale.id, { pendingInvoice: false });
    const updatedPurchase = await setPurchasePendingInvoice(admin.id, "STAFF", purchase.id, false);
    expect(updatedSale.sale.pendingInvoice).toBe(false);
    expect(updatedPurchase.pendingInvoice).toBe(false);
    expect(await listPendingInvoiceSales({ search: sale.invoiceNumber })).toHaveLength(0);
    expect(await listPendingInvoicePurchases({ search: purchase.invoiceNumber })).toHaveLength(0);

    const pendingSale = await setSalePendingInvoice(admin.id, "STAFF", sale.id, true);
    const pendingPurchase = await updatePurchase(admin.id, "STAFF", purchase.id, { pendingInvoice: true });
    for (const row of [pendingSale, pendingPurchase.purchase]) {
      expect(row.pendingInvoice).toBe(true);
      expect(row.paymentMode).toBe("CASH");
      expect(row.paymentDone).toBe(false);
      expect(row.deliveryDone).toBe(false);
    }
    expect(await StockMovement.count({ where: { saleId: sale.id } })).toBe(0);
    expect(await StockMovement.count({ where: { purchaseId: purchase.id } })).toBe(0);
  });

  it("keeps exchange bill status independent of posting, stock, and payments", async () => {
    const input = {
      date: new Date(),
      metalId: gold.id,
      purityId: original.id,
      partyName: party.name,
      mode: "EXCHANGE" as const,
      targetFineWeight: "1",
      items: [{ grossWeight: "1", touch: "100", fineWeight: "1" }],
    };
    const draft = await saveExchange(admin.id, "STAFF", { ...input, pendingInvoice: true });
    exchangeIds.push(draft.id);
    const edited = await saveExchange(admin.id, "STAFF", {
      ...input,
      id: draft.id,
      voucherNumber: draft.voucherNumber,
    });
    expect(edited.pendingInvoice).toBe(true);
    const posted = await postExchange(admin.id, "STAFF", draft.id);
    expect(posted.pendingInvoice).toBe(true);
    const filters = { search: posted.voucherNumber, metalId: gold.id, purityId: original.id };
    const pending = await listPendingInvoiceExchanges(filters);
    expect(pending).toHaveLength(1);
    expect(pending[0].totalAmount).toBe("0.00");

    const movements = await StockMovement.count({ where: { exchangeId: draft.id } });
    await setExchangePendingInvoice(admin.id, draft.id, false);
    expect(await listPendingInvoiceExchanges(filters)).toHaveLength(0);
    expect(await StockMovement.count({ where: { exchangeId: draft.id } })).toBe(movements);
    expect(await Payment.count({ where: { referenceNumber: `EX-${draft.id}` } })).toBe(0);

    await setExchangePendingInvoice(admin.id, draft.id, true);
    await cancelExchange(admin.id, "ADMIN", draft.id, "Trade edit fixture");
    expect(await listPendingInvoiceExchanges(filters)).toHaveLength(0);
    await expect(setExchangePendingInvoice(admin.id, draft.id, true)).rejects.toThrow(/cancelled exchange/);
  });
  it("keeps Exchange delivery independent and can correct a payment and apply a write-off", async () => {
    const input = {
      date: new Date(), metalId: gold.id, purityId: original.id,
      counterpartyId: party.id, partyName: party.name, mode: "PURCHASE" as const,
      items: [{ metalId: gold.id, purityId: original.id, grossWeight: "10", fineWeight: "10" }],
    };
    const draft = await saveExchange(admin.id, "ADMIN", {
      ...input, purchaseRate: "10000", purchaseReceipt: "100000", deliveryDone: false,
    });
    exchangeIds.push(draft.id);
    const posted = await postExchange(admin.id, "ADMIN", draft.id, { cashAmount: "100000" });
    expect(posted.deliveryDone).toBe(false);
    expect(await StockMovement.count({ where: { exchangeId: posted.id } })).toBe(0);
    const paymentWhere = { referenceNumber: `EX-${posted.id}` };
    paymentIds.push(...(await Payment.findAll({ where: paymentWhere })).map((payment) => payment.id));

    const recorded = await getRecordedExchangeSettlement(posted.id);
    const corrected = await saveExchange(admin.id, "ADMIN", {
      ...input, id: posted.id, voucherNumber: posted.voucherNumber, purchaseRate: "1000",
      purchaseReceipt: "10000", cashAmount: "9500", settlementRevision: recorded.revision,
    });
    expect(corrected.deliveryDone).toBe(false);
    expect(corrected.items?.[0].id).toBe(posted.items?.[0].id);
    const payments = await Payment.findAll({ where: { ...paymentWhere, status: "POSTED" } });
    paymentIds.push(...payments.map((payment) => payment.id));
    expect(payments.map((payment) => new Decimal(payment.amount).toFixed(2))).toEqual(["9500.00"]);

    const writeOff = ExchangeCashBankSchema.parse({ exchangeId: posted.id, writeOffAmount: "500" });
    await recordExchangePayment(admin.id, "STAFF", posted.id, writeOff);
    await setExchangePendingInvoice(admin.id, posted.id, true);
    await setExchangeDelivery(admin.id, "STAFF", posted.id, true);
    const listed = (await listExchanges()).find((row) => row.id === posted.id);
    expect(listed).toMatchObject({ pendingInvoice: true, deliveryDone: true, paymentStatus: "PAID", writeOffAmount: "500.00" });
    expect(await StockMovement.count({ where: { exchangeId: posted.id } })).toBe(1);

    await saveExchange(admin.id, "ADMIN", {
      ...input, id: posted.id, voucherNumber: posted.voucherNumber,
      purchaseRate: "990", purchaseReceipt: "9900",
    });
    expect(await StockMovement.count({ where: { exchangeId: posted.id } })).toBe(1);
    expect((await listExchanges()).find((row) => row.id === posted.id)?.writeOffAmount).toBe("400.00");

    await cancelExchange(admin.id, "ADMIN", posted.id, "Wrong voucher", true);
    expect((await listExchanges()).some((row) => row.id === posted.id)).toBe(false);
    expect(await Payment.count({ where: { ...paymentWhere, status: "POSTED" } })).toBe(0);
    expect(await StockMovement.count({ where: { exchangeId: posted.id } })).toBe(2);
  });
});
