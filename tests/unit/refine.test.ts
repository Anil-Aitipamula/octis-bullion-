import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import { Op } from "sequelize";
import {
  sequelize,
  Counterparty,
  User,
  Metal,
  Purity,
  RefineEntry,
  RefinePLTransfer,
  RefineSource,
  StockMovement,
  ExchangeEntry,
  ExchangeItem,
} from "../../src/backend/db";
import {
  saveRefine,
  listRefines,
  postRefine,
  cancelRefine,
  getAvailableUnrefinedStock,
  createRefinePLTransfer,
  cancelRefinePLTransfer,
} from "../../src/backend/services/refine-service";
import { saveExchange, postExchange } from "../../src/backend/services/exchange-service";
import { ensureRefineSchema } from "../../src/backend/db/ensure-refine";

describe("refine master", () => {
  let testUser: User;
  let party: Counterparty;
  let gold: Metal;
  let silver: Metal;
  let goldPurity: Purity;
  let gold24k: Purity | null;
  const ids: string[] = [];
  const exchangeIds: string[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();
    await ensureRefineSchema();
    testUser = (await User.findOne({ where: { role: "ADMIN" } }))!;
    gold = (await Metal.findOne({ where: { code: "GOLD" } }))!;
    silver = (await Metal.findOne({ where: { code: "SILVER" } }))!;
    goldPurity = (await Purity.findOne({ where: { metalId: gold.id } }))!;
    gold24k =
      (await Purity.findOne({ where: { metalId: gold.id, label: { [Op.like]: "%24%" } } })) ||
      goldPurity;
    party = await Counterparty.create({
      name: `Refine Party ${Date.now()}`,
      type: "BOTH",
      phone: "9111111111",
      isActive: true,
    });
  });

  afterAll(async () => {
    if (ids.length > 0) {
      await StockMovement.destroy({ where: { refineId: ids } });
      await RefinePLTransfer.destroy({ where: { refineId: ids } });
      await RefineSource.destroy({ where: { refineId: ids } });
      await RefineEntry.destroy({ where: { id: ids } });
    }
    if (exchangeIds.length > 0) {
      await StockMovement.destroy({ where: { exchangeId: exchangeIds } });
      await ExchangeItem.destroy({ where: { exchangeId: exchangeIds } });
      await ExchangeEntry.destroy({ where: { id: exchangeIds } });
    }
    await Counterparty.destroy({ where: { id: party.id } });
  });

  it("stores a draft without stock movements and lists it", async () => {
    const exchange = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-RF-SRC-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      purityId: goldPurity.id,
      counterpartyId: party.id,
      partyName: party.name,
      mode: "PURCHASE",
      items: [
        {
          itemName: "Scrap",
          grossWeight: "10.0000",
          touch: "90.0000",
          actualTouch: "91.0000",
          fineWeight: "9.1000",
          metalId: gold.id,
          purityId: goldPurity.id,
        },
      ],
    });
    exchangeIds.push(exchange.id);
    await postExchange(testUser.id, "ADMIN", exchange.id);

    const pool = await getAvailableUnrefinedStock(gold.id);
    expect(pool.sourceExchangeItemIds.length).toBeGreaterThan(0);

    const saved = await saveRefine(testUser.id, "ADMIN", {
      voucherNumber: `RF-G-${Date.now()}`,
      date: new Date("2026-11-20T10:00:00"),
      metalId: gold.id,
      counterpartyId: party.id,
      partyName: party.name,
      itemCode: pool.itemCode,
      itemName: pool.itemName,
      outWeight: pool.outWeight,
      outFine: pool.outFine,
      touch: pool.touch,
      inFine: new Decimal(pool.actualFine).plus(0.5).toFixed(4),
      actualTouch: pool.actualTouch,
      actualFine: pool.actualFine,
      outputMetalId: gold.id,
      outputPurityId: gold24k?.id || goldPurity.id,
      sourceExchangeItemIds: pool.sourceExchangeItemIds,
    });
    ids.push(saved.id);
    expect(saved.status).toBe("DRAFT");
    expect(await StockMovement.count({ where: { refineId: saved.id } })).toBe(0);
    expect(await RefineSource.count({ where: { refineId: saved.id } })).toBeGreaterThan(0);

    const found = await listRefines({ search: pool.itemName, dateFrom: "2026-11-20", dateTo: "2026-11-20" });
    expect(found.some((row) => row.id === saved.id)).toBe(true);
  });

  it("equal same-purity EXCHANGE refine posts IN only (no vault OUT)", async () => {
    const exchange = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-RF-EQ-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      purityId: goldPurity.id,
      counterpartyId: party.id,
      partyName: party.name,
      mode: "EXCHANGE",
      targetFineWeight: "5.0000",
      items: [
        {
          itemName: "Raw",
          grossWeight: "5.0000",
          touch: "100.0000",
          actualTouch: "100.0000",
          fineWeight: "5.0000",
          metalId: gold.id,
          purityId: goldPurity.id,
        },
      ],
    });
    exchangeIds.push(exchange.id);
    await postExchange(testUser.id, "ADMIN", exchange.id);

    const itemId = exchange.items?.[0]?.id;
    expect(itemId).toBeTruthy();

    const draft = await saveRefine(testUser.id, "ADMIN", {
      voucherNumber: `RF-EQ-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      partyName: party.name,
      itemCode: "RAW-GOLD",
      itemName: "Unrefined gold",
      outWeight: "5.0000",
      outFine: "5.0000",
      touch: "100.0000",
      inFine: "5.2000",
      actualTouch: "100.0000",
      actualFine: "5.0000",
      outputMetalId: gold.id,
      outputPurityId: gold24k?.id || goldPurity.id,
      sourceExchangeItemIds: [itemId!],
    });
    ids.push(draft.id);

    const posted = await postRefine(testUser.id, "ADMIN", draft.id);
    expect(posted.status).toBe("POSTED");
    const outs = await StockMovement.findAll({
      where: { refineId: draft.id, movementType: "REFINE_OUT" },
    });
    const ins = await StockMovement.findAll({
      where: { refineId: draft.id, movementType: "REFINE_IN" },
    });
    // Equal swap already netted vault; do not steal other 22K stock.
    expect(outs).toHaveLength(0);
    expect(ins).toHaveLength(1);
    expect(new Decimal(ins[0].weightGrams).toFixed(4)).toBe("5.2000");

    const poolAfter = await getAvailableUnrefinedStock(gold.id);
    expect(poolAfter.sourceExchangeItemIds).not.toContain(itemId);

    await cancelRefine(testUser.id, "ADMIN", draft.id, "Test reverse");
    const cancelled = await RefineEntry.findByPk(draft.id);
    expect(cancelled?.status).toBe("CANCELLED");
    expect(await RefineSource.count({ where: { refineId: draft.id } })).toBe(0);
    expect(
      await StockMovement.count({
        where: { refineId: draft.id, movementType: ["REFINE_IN_CANCEL"] },
      }),
    ).toBe(1);
  });

  it("posts, edits, and reverses a purchase refine without reversing the original movements twice", async () => {
    const exchange = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-RF-BUY-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      purityId: goldPurity.id,
      counterpartyId: party.id,
      partyName: party.name,
      mode: "PURCHASE",
      items: [
        {
          itemName: "Buy scrap",
          grossWeight: "8.0000",
          touch: "100.0000",
          actualTouch: "100.0000",
          fineWeight: "8.0000",
          metalId: gold.id,
          purityId: goldPurity.id,
        },
      ],
    });
    exchangeIds.push(exchange.id);
    await postExchange(testUser.id, "ADMIN", exchange.id);

    const itemId = exchange.items?.[0]?.id!;
    const refineInput = {
      voucherNumber: `RF-BUY-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      partyName: party.name,
      itemCode: "RAW-GOLD",
      itemName: "Unrefined gold",
      outWeight: "8.0000",
      outFine: "8.0000",
      touch: "100.0000",
      inFine: "7.8000",
      actualTouch: "100.0000",
      actualFine: "8.0000",
      outputMetalId: gold.id,
      outputPurityId: gold24k?.id || goldPurity.id,
      sourceExchangeItemIds: [itemId],
    };
    const draft = await saveRefine(testUser.id, "ADMIN", refineInput);
    ids.push(draft.id);

    const posted = await postRefine(testUser.id, "ADMIN", draft.id);
    expect(posted.status).toBe("POSTED");
    const outs = await StockMovement.findAll({
      where: { refineId: draft.id, movementType: "REFINE_OUT" },
    });
    const ins = await StockMovement.findAll({
      where: { refineId: draft.id, movementType: "REFINE_IN" },
    });
    expect(outs).toHaveLength(1);
    expect(ins).toHaveLength(1);
    expect(new Decimal(outs[0].weightGrams).toFixed(4)).toBe("-8.0000");
    expect(new Decimal(ins[0].weightGrams).toFixed(4)).toBe("7.8000");

    const edited = await saveRefine(testUser.id, "ADMIN", {
      ...refineInput,
      id: draft.id,
      inFine: "7.6000",
    });
    expect(edited.status).toBe("POSTED");
    expect(new Decimal(edited.inFine).toFixed(4)).toBe("7.6000");

    await cancelRefine(testUser.id, "ADMIN", draft.id, "Test reverse purchase refine");
    const movements = await StockMovement.findAll({ where: { refineId: draft.id } });
    for (const kinds of [["REFINE_OUT", "REFINE_OUT_CANCEL"], ["REFINE_IN", "REFINE_IN_CANCEL"]]) {
      const net = movements.filter((row) => kinds.includes(row.movementType))
        .reduce((sum, row) => sum.plus(row.weightGrams), new Decimal(0));
      expect(net.isZero()).toBe(true);
    }
    const pool = await getAvailableUnrefinedStock(gold.id);
    expect(pool.sourceExchangeItemIds).toContain(itemId);
  });

  it("keeps non-posting P/L transfer memos", async () => {
    const exchange = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-RF-PL-${Date.now()}`,
      date: new Date(),
      metalId: silver.id,
      purityId: (await Purity.findOne({ where: { metalId: silver.id } }))!.id,
      partyName: party.name,
      mode: "PURCHASE",
      items: [
        {
          itemName: "Ag",
          grossWeight: "2.0000",
          touch: "92.5000",
          fineWeight: "1.8500",
          metalId: silver.id,
          purityId: (await Purity.findOne({ where: { metalId: silver.id } }))!.id,
        },
      ],
    });
    exchangeIds.push(exchange.id);
    await postExchange(testUser.id, "ADMIN", exchange.id);
    const pool = await getAvailableUnrefinedStock(silver.id);
    const draft = await saveRefine(testUser.id, "ADMIN", {
      voucherNumber: `RF-PL-${Date.now()}`,
      date: new Date(),
      metalId: silver.id,
      partyName: party.name,
      outWeight: pool.outWeight,
      outFine: pool.outFine,
      touch: pool.touch,
      inFine: pool.actualFine,
      actualFine: pool.actualFine,
      actualTouch: pool.actualTouch,
      sourceExchangeItemIds: pool.sourceExchangeItemIds.slice(0, 1),
      outputMetalId: silver.id,
      outputPurityId: (await Purity.findOne({ where: { metalId: silver.id } }))!.id,
    });
    ids.push(draft.id);
    await postRefine(testUser.id, "ADMIN", draft.id);

    const transfer = await createRefinePLTransfer(testUser.id, "ADMIN", {
      refineId: draft.id,
      transferDate: new Date(),
      amount: "100.00",
      destinationAccount: "Shop cash",
    });
    expect(transfer.status).toBe("PENDING_APPROVAL");
    await cancelRefinePLTransfer(testUser.id, "ADMIN", transfer.id, "Not needed");
  });
});
