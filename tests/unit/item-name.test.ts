import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  sequelize,
  Counterparty,
  ExchangeEntry,
  ExchangeItem,
  ItemName,
  Metal,
  Purchase,
  Purity,
  Sale,
  SaleItem,
  StockMovement,
  User,
} from "../../src/backend/db";
import { ensureItemNameSchema } from "../../src/backend/db/ensure-item-name";
import {
  deactivateItemName,
  ensureItemName,
  listItemNames,
} from "../../src/backend/services/item-name-service";
import { createAndPostPurchase } from "../../src/backend/services/purchase-service";
import { createAndPostSale, updateSale } from "../../src/backend/services/sale-service";
import { saveExchange } from "../../src/backend/services/exchange-service";

describe("Global ItemName Service & Auto-Registration", () => {
  const stamp = Date.now();
  let admin: User;
  let customer: Counterparty;
  let vendor: Counterparty;
  let metal: Metal;
  let purity: Purity;
  let openingStockId: string | null = null;
  const createdItemNameIds: string[] = [];
  const createdSaleIds: string[] = [];
  const createdPurchaseIds: string[] = [];
  const createdExchangeIds: string[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();
    await ensureItemNameSchema();

    admin =
      (await User.findOne({ where: { role: "ADMIN" } })) ||
      (await User.create({
        id: `usr_item_${stamp}`,
        name: "Item Tester",
        email: `item_${stamp}@bullion.test`,
        role: "ADMIN",
      }));

    metal =
      (await Metal.findOne({ where: { code: "GOLD" } })) ||
      (await Metal.create({ code: "GOLD", name: "Gold", type: "GOLD", isActive: true }));

    purity =
      (await Purity.findOne({ where: { metalId: metal.id, isActive: true } })) ||
      (await Purity.create({
        metalId: metal.id,
        label: "22K",
        fineness: "0.9160",
        isActive: true,
      }));

    const opening = await StockMovement.create({
      metalId: metal.id,
      purityId: purity.id,
      movementType: "OPENING",
      weightGrams: "100.0000",
      createdById: admin.id,
      reference: "ItemName test opening",
    });
    openingStockId = opening.id;

    customer = await Counterparty.create({
      name: `Item Cust ${stamp}`,
      type: "CUSTOMER",
      isActive: true,
    });
    vendor = await Counterparty.create({
      name: `Item Vendor ${stamp}`,
      type: "SUPPLIER",
      isActive: true,
    });
  });

  afterAll(async () => {
    for (const id of createdExchangeIds) {
      await StockMovement.destroy({ where: { exchangeId: id } }).catch(() => undefined);
      await ExchangeItem.destroy({ where: { exchangeId: id } }).catch(() => undefined);
      await ExchangeEntry.destroy({ where: { id } }).catch(() => undefined);
    }
    for (const id of createdSaleIds) {
      await StockMovement.destroy({ where: { saleId: id } }).catch(() => undefined);
      await SaleItem.destroy({ where: { saleId: id } }).catch(() => undefined);
      await Sale.destroy({ where: { id } }).catch(() => undefined);
    }
    for (const id of createdPurchaseIds) {
      await StockMovement.destroy({ where: { purchaseId: id } }).catch(() => undefined);
      await Purchase.destroy({ where: { id } }).catch(() => undefined);
    }
    if (createdItemNameIds.length > 0) {
      await ItemName.destroy({ where: { id: createdItemNameIds } }).catch(() => undefined);
    }
    await Counterparty.destroy({ where: { id: [customer.id, vendor.id] } }).catch(() => undefined);
    if (openingStockId) {
      await StockMovement.destroy({ where: { id: openingStockId } }).catch(() => undefined);
    }
  });

  it("deduplicates names case-insensitively and returns them in listItemNames()", async () => {
    const rawName = `Heritage Haram ${stamp}`;
    const first = await ensureItemName(`  ${rawName}  `, admin.id);
    expect(first).not.toBeNull();
    createdItemNameIds.push(first!.id);

    const second = await ensureItemName(rawName.toLowerCase(), admin.id);
    expect(second?.id).toBe(first!.id);

    const rows = await listItemNames(true);
    expect(rows.some((r) => r.id === first!.id && r.name === rawName)).toBe(true);
  });

  it("hides a removed item name from the active list and restores it when added again", async () => {
    const rawName = `Removed Bangle ${stamp}`;
    const created = await ensureItemName(rawName, admin.id);
    expect(created).not.toBeNull();
    createdItemNameIds.push(created!.id);

    const removed = await deactivateItemName(rawName);
    expect(removed?.isActive).toBe(false);
    const hidden = await listItemNames(true);
    expect(hidden.some((row) => row.id === created!.id)).toBe(false);

    const restored = await ensureItemName(rawName, admin.id);
    expect(restored?.id).toBe(created!.id);
    expect(restored?.isActive).toBe(true);
    const visible = await listItemNames(true);
    expect(visible.some((row) => row.id === created!.id)).toBe(true);
  });

  it("registers saved item names from Purchase, Sale (including edits), and Exchange into global dropdown", async () => {
    const purItem = `Purchase Ingot ${stamp}`;
    const saleItem1 = `Sale Bracelet ${stamp}`;
    const saleItemEdited = `Edited Kada ${stamp}`;
    const exItem = `Exchange Old Ring ${stamp}`;

    const { purchase } = await createAndPostPurchase(admin.id, "ADMIN", {
      invoiceNumber: `IN-PUR-${stamp}`,
      date: new Date(),
      supplierName: vendor.name,
      counterpartyId: vendor.id,
      metalId: metal.id,
      purityId: purity.id,
      itemName: purItem,
      weightGrams: "2.0000",
      ratePerGram: "1000.00",
      paymentMode: "CASH",
    });
    createdPurchaseIds.push(purchase.id);

    const { sale } = await createAndPostSale(admin.id, "ADMIN", {
      invoiceNumber: `IN-SL-${stamp}`,
      date: new Date(),
      buyerName: customer.name,
      counterpartyId: customer.id,
      paymentMode: "CASH",
      items: [
        {
          metalId: metal.id,
          purityId: purity.id,
          itemName: saleItem1,
          weightGrams: "1.0000",
          ratePerGram: "1200.00",
        },
      ],
    });
    createdSaleIds.push(sale.id);

    const updated = await updateSale(admin.id, "ADMIN", sale.id, {
      itemName: saleItemEdited,
    });
    expect((updated.sale as { items?: Array<{ itemName?: string | null }> }).items?.[0]?.itemName).toBe(saleItemEdited);

    const ex = await saveExchange(admin.id, "ADMIN", {
      voucherNumber: `IN-EX-${stamp}`,
      date: new Date().toISOString().slice(0, 10),
      metalId: metal.id,
      purityId: purity.id,
      counterpartyId: customer.id,
      partyName: customer.name,
      mode: "PURCHASE",
      purchaseRate: "1000",
      purchaseReceipt: "1000",
      items: [
        {
          itemName: exItem,
          metalId: metal.id,
          purityId: purity.id,
          grossWeight: "1.0000",
          fineWeight: "0.9000",
        },
      ],
    });
    createdExchangeIds.push(ex.id);

    const all = await listItemNames(true);
    for (const name of [purItem, saleItem1, saleItemEdited, exItem]) {
      const found = all.find((row) => row.name === name);
      expect(found, `Expected ${name} in global item names`).toBeDefined();
      if (found) createdItemNameIds.push(found.id);
    }
  });
});
