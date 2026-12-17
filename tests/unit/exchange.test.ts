import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import { sequelize, Counterparty, StockMovement, User, Metal, Purity, ExchangeEntry, ExchangeItem } from "../../src/backend/db";
import { saveExchange, postExchange, cancelExchange } from "../../src/backend/services/exchange-service";
import { getExchangeReport } from "../../src/backend/services/exchange-report-service";
import { getCurrentStockReport } from "../../src/backend/services/report-service";

describe("exchange vouchers", () => {
  let testUser: User;
  let party: Counterparty;
  let gold: Metal;
  let silver: Metal;
  let goldPurity: Purity;
  let silverPurity: Purity;
  const ids: string[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();
    testUser = (await User.findOne({ where: { role: "ADMIN" } }))!;
    gold = (await Metal.findOne({ where: { code: "GOLD" } }))!;
    silver = (await Metal.findOne({ where: { code: "SILVER" } }))!;
    goldPurity = (await Purity.findOne({ where: { metalId: gold.id, label: "24K" } }))!;
    silverPurity = (await Purity.findOne({ where: { metalId: silver.id } }))!;
    party = await Counterparty.create({
      name: `Exchange Party ${Date.now()}`,
      type: "BOTH",
      phone: "9000000000",
      isActive: true,
    });
  });

  afterAll(async () => {
    for (const id of ids) {
      const row = await ExchangeEntry.findByPk(id);
      if (row?.status === "POSTED") {
        await cancelExchange(testUser.id, "ADMIN", id, "Exchange test reversal");
      }
    }
    if (ids.length > 0) {
      await StockMovement.destroy({ where: { exchangeId: ids } });
      await ExchangeItem.destroy({ where: { exchangeId: ids } });
      await ExchangeEntry.destroy({ where: { id: ids } });
    }
    await Counterparty.destroy({ where: { id: party.id } });
  });

  function lines() {
    return [
      {
        itemCode: "G1",
        itemName: "Old gold",
        grossWeight: "10.0000",
        touch: "91.6000",
        point: "0.5000",
        actualTouch: "80.0000",
        fineWeight: "1.5000",
      },
      {
        itemCode: "G2",
        itemName: "Second piece",
        grossWeight: "2.5000",
        touch: "99.9000",
        point: "0",
        actualTouch: "99.9000",
        fineWeight: "0.2500",
      },
    ];
  }

  it("stores entered touch values and does not derive fine weight", async () => {
    const saved = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-D-${Date.now()}`,
      date: new Date("2026-12-14T19:00:00Z"),
      metalId: gold.id,
      purityId: goldPurity.id,
      counterpartyId: party.id,
      partyName: party.name,
      contactNumber: "9000000000",
      mode: "EXCHANGE",
      makingType: "Per gram",
      makingAmount: "25",
      items: lines(),
    });
    ids.push(saved.id);
    expect(new Decimal(saved.grossWeight).toFixed(4)).toBe("12.5000");
    expect(new Decimal(saved.fineWeight || 0).toFixed(4)).toBe("1.7500");
    expect(new Decimal(saved.items?.[0].actualTouch || 0).toFixed(4)).toBe("80.0000");
    expect(new Decimal(saved.items?.[0].fineWeight || 0).toFixed(4)).toBe("1.5000");
    expect(new Decimal(saved.items![0].fineWeight!.toString()).equals(
      new Decimal(saved.items![0].grossWeight.toString()).times(saved.items![0].touch!.toString()).div(100)
    )).toBe(false);
    const movements = await StockMovement.count({ where: { exchangeId: saved.id } });
    expect(movements).toBe(0);

    const posted = await postExchange(testUser.id, "ADMIN", saved.id);
    expect(posted.status).toBe("POSTED");
    const postedMoves = await StockMovement.findAll({ where: { exchangeId: saved.id, movementType: "EXCHANGE_RECEIPT" } });
    expect(postedMoves.map((row) => new Decimal(row.weightGrams).toFixed(4)).sort()).toEqual(["0.2500", "1.5000"]);
    await expect(postExchange(testUser.id, "ADMIN", saved.id)).rejects.toThrow(/cannot be posted/);

    const nextDay = await getExchangeReport({ dateFrom: "2026-12-15", dateTo: "2026-12-15" });
    const previousDay = await getExchangeReport({ dateFrom: "2026-12-14", dateTo: "2026-12-14" });
    expect(nextDay.rows.filter((row) => row.voucherNumber === saved.voucherNumber)).toHaveLength(2);
    expect(previousDay.rows.some((row) => row.voucherNumber === saved.voucherNumber)).toBe(false);

    const stockReport = await getCurrentStockReport({
      dateFrom: "2099-01-01",
      dateTo: "2099-01-02",
      metalId: gold.id,
      purityId: goldPurity.id,
    });
    const bucket = stockReport.rows[0];
    expect(bucket.exchangeReceiptGrams.isZero()).toBe(true);
    expect(bucket.availableWeightGrams.eq(bucket.openingWeightGrams)).toBe(true);
  });

  it("stores item metal, purity, and rate without treating either value preview as a posted amount", async () => {
    const saved = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-I-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      purityId: goldPurity.id,
      counterpartyId: party.id,
      partyName: party.name,
      mode: "EXCHANGE",
      items: [{
        itemCode: "MIXED",
        itemName: "Captured per item",
        metalId: silver.id,
        purityId: silverPurity.id,
        grossWeight: "4.5000",
        touch: "88.0000",
        point: "0.2500",
        actualTouch: "87.7500",
        fineWeight: "3.9488",
        applicableRate: "95.5000",
      }],
    });
    ids.push(saved.id);
    const item = saved.items?.[0];
    expect(item?.metalId).toBe(silver.id);
    expect(item?.purityId).toBe(silverPurity.id);
    expect(new Decimal(item?.applicableRate || 0).toFixed(4)).toBe("95.5000");
    expect(item?.metalValue).toBeNull();
    await postExchange(testUser.id, "ADMIN", saved.id);
    const posted = await StockMovement.findOne({
      where: { exchangeId: saved.id, movementType: "EXCHANGE_RECEIPT" },
    });
    expect(new Decimal(posted?.weightGrams || 0).toFixed(4)).toBe("3.9488");
    expect(posted?.metalId).toBe(gold.id);
    expect(posted?.purityId).toBe(goldPurity.id);
  });

  it("posts each item to its own metal and purity bucket", async () => {
    const saved = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-M-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      purityId: goldPurity.id,
      partyName: party.name,
      mode: "PURCHASE",
      items: [
        { itemName: "Gold", metalId: gold.id, purityId: goldPurity.id, grossWeight: "1.0000", fineWeight: "1.0000" },
        { itemName: "Silver", metalId: silver.id, purityId: silverPurity.id, grossWeight: "2.0000", fineWeight: "2.0000" },
      ],
    });
    ids.push(saved.id);
    await postExchange(testUser.id, "ADMIN", saved.id);
    const movements = await StockMovement.findAll({ where: { exchangeId: saved.id }, order: [["weightGrams", "ASC"]] });
    expect(movements).toHaveLength(2);
    expect(movements.map((movement) => `${movement.metalId}:${movement.purityId}:${new Decimal(movement.weightGrams).toFixed(4)}`).sort())
      .toEqual([
        `${gold.id}:${goldPurity.id}:1.0000`,
        `${silver.id}:${silverPurity.id}:2.0000`,
      ].sort());
  });

  it("posts and reverses one gross movement per item for purchase and sell", async () => {
    const purchase = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-P-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      purityId: goldPurity.id,
      counterpartyId: party.id,
      partyName: party.name,
      mode: "PURCHASE",
      purchaseRate: "7000",
      purchaseDiscount: "10",
      purchaseReceipt: "100",
      items: lines(),
    });
    ids.push(purchase.id);
    expect(await StockMovement.count({ where: { exchangeId: purchase.id } })).toBe(0);
    await postExchange(testUser.id, "ADMIN", purchase.id);
    const receipts = await StockMovement.findAll({ where: { exchangeId: purchase.id, movementType: "EXCHANGE_RECEIPT" } });
    expect(receipts.map((row) => new Decimal(row.weightGrams).toFixed(4)).sort()).toEqual(["0.2500", "1.5000"]);
    await expect(postExchange(testUser.id, "ADMIN", purchase.id)).rejects.toThrow(/cannot be posted/);

    const sale = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-S-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      purityId: goldPurity.id,
      counterpartyId: party.id,
      partyName: party.name,
      mode: "SELL",
      sellRate: "7100",
      sellDiscount: "5",
      sellCharges: "15",
      sellReceipt: "50",
      items: [{ itemCode: "OUT", itemName: "Issue", grossWeight: "1.0000", fineWeight: "0.9000" }],
    });
    ids.push(sale.id);
    await postExchange(testUser.id, "ADMIN", sale.id);
    const issue = await StockMovement.findOne({ where: { exchangeId: sale.id, movementType: "EXCHANGE_ISSUE" } });
    expect(new Decimal(issue?.weightGrams || 0).toFixed(4)).toBe("-0.9000");

    const silverEntry = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-AG-${Date.now()}`,
      date: new Date(),
      metalId: silver.id,
      purityId: silverPurity.id,
      partyName: party.name,
      mode: "PURCHASE",
      items: [{ itemCode: "AG", itemName: "Silver", grossWeight: "3.0000", fineWeight: "2.0000" }],
    });
    ids.push(silverEntry.id);
    await postExchange(testUser.id, "ADMIN", silverEntry.id);
    const silverMove = await StockMovement.findOne({ where: { exchangeId: silverEntry.id } });
    expect(silverMove?.metalId).toBe(silver.id);
    expect(silverMove?.metalId).not.toBe(gold.id);

    await cancelExchange(testUser.id, "ADMIN", sale.id, "Exchange test reversal");
    await cancelExchange(testUser.id, "ADMIN", purchase.id, "Exchange test reversal");
    await cancelExchange(testUser.id, "ADMIN", silverEntry.id, "Exchange test reversal");
    const goldNet = await StockMovement.sum("weightGrams", { where: { exchangeId: [purchase.id, sale.id] } });
    const silverNet = await StockMovement.sum("weightGrams", { where: { exchangeId: silverEntry.id } });
    expect(new Decimal(goldNet || 0).toFixed(4)).toBe("0.0000");
    expect(new Decimal(silverNet || 0).toFixed(4)).toBe("0.0000");
  });

  it("refuses a sell when the purity bucket cannot cover the gross weight", async () => {
    const saved = await saveExchange(testUser.id, "ADMIN", {
      voucherNumber: `EX-SHORT-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      purityId: goldPurity.id,
      partyName: party.name,
      mode: "SELL",
      items: [{ itemCode: "BIG", itemName: "Too large", grossWeight: "999999", fineWeight: "999999" }],
    });
    ids.push(saved.id);
    await expect(postExchange(testUser.id, "ADMIN", saved.id)).rejects.toThrow(/Insufficient/);
    expect(await StockMovement.count({ where: { exchangeId: saved.id } })).toBe(0);
  });
});
