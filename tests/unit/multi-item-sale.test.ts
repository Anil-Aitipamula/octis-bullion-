import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import {
  sequelize,
  Counterparty,
  Purchase,
  Sale,
  SaleItem,
  StockMovement,
  User,
  Metal,
  Purity,
} from "../../src/backend/db";
import { createPurchase, postPurchase, cancelPurchase } from "../../src/backend/services/purchase-service";
import {
  createSale,
  postSale,
  cancelSale,
  setSalePendingInvoice,
  listPendingInvoiceSales,
} from "../../src/backend/services/sale-service";

describe("multi-item sale invoices", () => {
  let testUser: User;
  let customer: Counterparty;
  let supplier: Counterparty;
  let gold: Metal;
  let silver: Metal;
  let goldPurity: Purity;
  let silverPurity: Purity;
  const purchaseIds: string[] = [];
  const saleIds: string[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();
    testUser = (await User.findOne({ where: { role: "ADMIN" } })) || (await User.create({
      id: `usr_multi_${Date.now()}`,
      name: "Multi Sale Tester",
      email: `multi_${Date.now()}@bullion.test`,
      role: "ADMIN",
    }));
    gold = (await Metal.findOne({ where: { code: "GOLD" } }))!;
    silver = (await Metal.findOne({ where: { code: "SILVER" } }))!;
    goldPurity = (await Purity.findOne({ where: { metalId: gold.id, label: "24K" } }))!;
    silverPurity = (await Purity.findOne({ where: { metalId: silver.id } }))!;
    supplier = await Counterparty.create({
      name: `Multi Supplier ${Date.now()}`,
      type: "SUPPLIER",
      isActive: true,
    });
    customer = await Counterparty.create({
      name: `Multi Customer ${Date.now()}`,
      type: "CUSTOMER",
      isActive: true,
    });

    for (const receipt of [
      { metal: gold, purity: goldPurity, invoice: `PUR-MG-${Date.now()}`, rate: "7000" },
      { metal: silver, purity: silverPurity, invoice: `PUR-MS-${Date.now()}`, rate: "90" },
    ]) {
      const draft = await createPurchase(testUser.id, "ADMIN", {
        invoiceNumber: receipt.invoice,
        date: new Date(),
        supplierName: supplier.name,
        counterpartyId: supplier.id,
        metalId: receipt.metal.id,
        purityId: receipt.purity.id,
        weightGrams: "2.0000",
        ratePerGram: receipt.rate,
        paymentMode: "CASH",
        deliveryDone: true,
      });
      await postPurchase(testUser.id, "ADMIN", draft.id);
      purchaseIds.push(draft.id);
    }
  });

  afterAll(async () => {
    for (const id of saleIds) {
      const sale = await Sale.findByPk(id);
      if (sale?.status === "POSTED") {
        await cancelSale(testUser.id, "ADMIN", id, "Multi-item test reversal");
      }
    }
    for (const id of purchaseIds) {
      const row = await Purchase.findByPk(id);
      if (row?.status === "POSTED") {
        await cancelPurchase(testUser.id, "ADMIN", id, "Multi-item test reversal");
      }
    }
    if (saleIds.length > 0) {
      await StockMovement.destroy({ where: { saleId: saleIds } });
      await SaleItem.destroy({ where: { saleId: saleIds } });
      await Sale.destroy({ where: { id: saleIds } });
    }
    if (purchaseIds.length > 0) {
      await StockMovement.destroy({ where: { purchaseId: purchaseIds } });
      await Purchase.destroy({ where: { id: purchaseIds } });
    }
    await Counterparty.destroy({ where: { id: [supplier.id, customer.id] } });
  });

  it("keeps a draft off the stock ledger and posts one movement per item", async () => {
    const draft = await createSale(testUser.id, "ADMIN", {
      invoiceNumber: `SAL-MIX-${Date.now()}`,
      date: new Date(),
      buyerName: customer.name,
      counterpartyId: customer.id,
      paymentMode: "BANK_TRANSFER",
      deliveryDone: true,
      items: [
        {
          itemCode: "GD24",
          itemName: "Gold 24K",
          metalId: gold.id,
          purityId: goldPurity.id,
          weightGrams: "0.5000",
          ratePerGram: "7000",
          makingCharge: "100",
        },
        {
          itemCode: "SV",
          itemName: "Fine silver",
          metalId: silver.id,
          purityId: silverPurity.id,
          weightGrams: "1.0000",
          ratePerGram: "90",
          makingCharge: "20",
        },
      ],
    });
    saleIds.push(draft.id);

    const stored = await SaleItem.findAll({ where: { saleId: draft.id }, order: [["lineNumber", "ASC"]] });
    expect(stored).toHaveLength(2);
    // (0.5×7000 + 100) + (1×90 + 20) = 3710
    expect(new Decimal(draft.totalAmount).toFixed(2)).toBe("3710.00");
    expect(new Decimal(draft.weightGrams).toFixed(4)).toBe("1.5000");
    expect(await StockMovement.count({ where: { saleId: draft.id } })).toBe(0);

    const posted = await postSale(testUser.id, "ADMIN", draft.id);
    const movements = await StockMovement.findAll({ where: { saleId: draft.id, movementType: "SALE" } });
    expect(movements).toHaveLength(2);
    const goldOut = movements
      .filter((row) => row.metalId === gold.id)
      .reduce((sum, row) => sum.plus(row.weightGrams), new Decimal(0));
    const silverOut = movements
      .filter((row) => row.metalId === silver.id)
      .reduce((sum, row) => sum.plus(row.weightGrams), new Decimal(0));
    expect(goldOut.toFixed(4)).toBe("-0.5000");
    expect(silverOut.toFixed(4)).toBe("-1.0000");
    await expect(postSale(testUser.id, "ADMIN", draft.id)).rejects.toThrow(/cannot be posted|already has stock/);

    await setSalePendingInvoice(testUser.id, "ADMIN", draft.id, true);
    const pending = await listPendingInvoiceSales({ search: posted.invoiceNumber });
    expect(pending).toHaveLength(1);
    expect(pending[0]?.id).toBe(draft.id);

    await cancelSale(testUser.id, "ADMIN", draft.id, "Multi-item test reversal");
    const reversals = await StockMovement.findAll({ where: { saleId: draft.id, movementType: "SALE_CANCEL" } });
    expect(reversals).toHaveLength(2);
    expect(reversals.filter((row) => row.metalId === gold.id).reduce((sum, row) => sum.plus(row.weightGrams), new Decimal(0)).toFixed(4)).toBe("0.5000");
    expect(reversals.filter((row) => row.metalId === silver.id).reduce((sum, row) => sum.plus(row.weightGrams), new Decimal(0)).toFixed(4)).toBe("1.0000");
    const cleared = await listPendingInvoiceSales({ search: posted.invoiceNumber });
    expect(cleared).toHaveLength(0);
  });

  it("still posts a single-item sale from the original fields", async () => {
    const draft = await createSale(testUser.id, "ADMIN", {
      invoiceNumber: `SAL-ONE-${Date.now()}`,
      date: new Date(),
      buyerName: customer.name,
      counterpartyId: customer.id,
      metalId: gold.id,
      purityId: goldPurity.id,
      weightGrams: "0.2500",
      ratePerGram: "7100",
      paymentMode: "CASH",
      makingCharge: "40",
      deliveryDone: true,
    });
    saleIds.push(draft.id);
    expect(await SaleItem.count({ where: { saleId: draft.id } })).toBe(1);
    // 0.25×7100 + 40 making = 1815
    expect(new Decimal(draft.totalAmount).toFixed(2)).toBe("1815.00");
    await postSale(testUser.id, "ADMIN", draft.id);
    const postedMovement = await StockMovement.findOne({ where: { saleId: draft.id, movementType: "SALE" } });
    expect(new Decimal(postedMovement?.weightGrams || 0).toFixed(4)).toBe("-0.2500");
    await cancelSale(testUser.id, "ADMIN", draft.id, "Single-item test reversal");
    const reversal = await StockMovement.findOne({ where: { saleId: draft.id, movementType: "SALE_CANCEL" } });
    expect(new Decimal(reversal?.weightGrams || 0).toFixed(4)).toBe("0.2500");
  });
});
