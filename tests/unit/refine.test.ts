import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import { sequelize, Counterparty, User, Metal, Purity, RefineEntry, RefinePLTransfer, StockMovement, Payment } from "../../src/lib/db";
import { saveRefine, listRefines, createRefinePLTransfer, cancelRefinePLTransfer } from "../../src/lib/services/refine-service";

describe("refine master", () => {
  let testUser: User;
  let party: Counterparty;
  let gold: Metal;
  let silver: Metal;
  let goldPurity: Purity;
  const ids: string[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();
    testUser = (await User.findOne({ where: { role: "ADMIN" } }))!;
    gold = (await Metal.findOne({ where: { code: "GOLD" } }))!;
    silver = (await Metal.findOne({ where: { code: "SILVER" } }))!;
    goldPurity = (await Purity.findOne({ where: { metalId: gold.id } }))!;
    party = await Counterparty.create({
      name: `Refine Party ${Date.now()}`,
      type: "BOTH",
      phone: "9111111111",
      isActive: true,
    });
  });

  afterAll(async () => {
    if (ids.length > 0) {
      await RefinePLTransfer.destroy({ where: { refineId: ids } });
      await RefineEntry.destroy({ where: { id: ids } });
    }
    await Counterparty.destroy({ where: { id: party.id } });
  });

  it("stores each refining field as entered and does not derive loss", async () => {
    const saved = await saveRefine(testUser.id, "ADMIN", {
      voucherNumber: `RF-G-${Date.now()}`,
      date: new Date("2026-11-20T10:00:00"),
      metalId: gold.id,
      counterpartyId: party.id,
      partyName: party.name,
      contactNumber: party.phone || "",
      itemCode: "RFG",
      itemName: "Gold lot",
      outWeight: "10.0000",
      outFine: "9.1600",
      touch: "91.6000",
      inFine: "9.0000",
      actualTouch: "90.0000",
      actualFine: "8.8000",
      loss: "0.4000",
      inputMetalId: gold.id,
      outputMetalId: gold.id,
      inputPurityId: goldPurity.id,
      outputPurityId: goldPurity.id,
      inputWeight: "10.2500",
      refiningCharge: "125.50",
      reference: "REF-CLIENT-01",
      notes: "Stored without posting",
    });
    ids.push(saved.id);
    expect(new Decimal(saved.outWeight).toFixed(4)).toBe("10.0000");
    expect(new Decimal(saved.outFine).toFixed(4)).toBe("9.1600");
    expect(new Decimal(saved.inFine).toFixed(4)).toBe("9.0000");
    expect(new Decimal(saved.touch).toFixed(4)).toBe("91.6000");
    expect(new Decimal(saved.actualTouch || 0).toFixed(4)).toBe("90.0000");
    expect(new Decimal(saved.actualFine || 0).toFixed(4)).toBe("8.8000");
    expect(new Decimal(saved.loss || 0).toFixed(4)).toBe("0.4000");
    expect(new Decimal(saved.loss || 0).equals(new Decimal(saved.outWeight).minus(saved.inFine))).toBe(false);
    expect(saved.inputMetalId).toBe(gold.id);
    expect(new Decimal(saved.inputWeight || 0).toFixed(4)).toBe("10.2500");
    expect(new Decimal(saved.refiningCharge || 0).toFixed(2)).toBe("125.50");
    expect(saved.reference).toBe("REF-CLIENT-01");
    expect(new Decimal(saved.actualTouch || 0).equals(saved.touch)).toBe(false);
    expect(await StockMovement.count({ where: { reference: saved.voucherNumber } })).toBe(0);

    const silverSaved = await saveRefine(testUser.id, "ADMIN", {
      voucherNumber: `RF-S-${Date.now()}`,
      date: new Date("2026-11-21T10:00:00"),
      metalId: silver.id,
      partyName: "Silver refiner",
      contactNumber: "9222222222",
      itemCode: "RFS",
      itemName: "Silver lot",
      outWeight: "100",
      outFine: "92.5",
      touch: "925",
      inFine: "90",
    });
    ids.push(silverSaved.id);
    expect(silverSaved.loss).toBeNull();
    expect(silverSaved.metalId).toBe(silver.id);

    const found = await listRefines({ search: "Gold lot", dateFrom: "2026-11-20", dateTo: "2026-11-20" });
    expect(found.some((row) => row.id === saved.id)).toBe(true);
    expect(found.some((row) => row.id === silverSaved.id)).toBe(false);
    const reopened = found.find((row) => row.id === saved.id)!;
    expect(reopened.contactNumber).toBe("9111111111");
    expect(new Decimal(reopened.actualFine || 0).toFixed(4)).toBe("8.8000");
  });

  it("keeps P/L transfer requests non-posting, historically reversible, and duplicate-safe", async () => {
    const refine = await saveRefine(testUser.id, "ADMIN", {
      voucherNumber: `RF-PL-${Date.now()}`, date: new Date(), metalId: gold.id, partyName: party.name,
      outWeight: "5", outFine: "4.5", touch: "90", inFine: "4.4",
    });
    ids.push(refine.id);
    const [stockBefore, paymentsBefore] = await Promise.all([
      StockMovement.count({ where: { reference: refine.voucherNumber } }),
      Payment.count({ where: { referenceNumber: "APPROVED-MANUAL" } }),
    ]);
    const transfer = await createRefinePLTransfer(testUser.id, "ADMIN", {
      refineId: refine.id, transferDate: new Date(), amount: "450.25", destinationAccount: "Refining P/L holding", reference: "APPROVED-MANUAL",
    });
    expect(transfer.status).toBe("PENDING_APPROVAL");
    expect(await StockMovement.count({ where: { reference: refine.voucherNumber } })).toBe(stockBefore);
    expect(await Payment.count({ where: { referenceNumber: "APPROVED-MANUAL" } })).toBe(paymentsBefore);
    await expect(createRefinePLTransfer(testUser.id, "ADMIN", {
      refineId: refine.id, transferDate: new Date(), amount: "451", destinationAccount: "Other",
    })).rejects.toThrow(/already exists/);
    await cancelRefinePLTransfer(testUser.id, "ADMIN", transfer.id, "Approval withdrawn");
    const historical = await RefinePLTransfer.findByPk(transfer.id);
    expect(historical?.status).toBe("CANCELLED");
    expect(historical?.cancelReason).toBe("Approval withdrawn");
    expect(await StockMovement.count({ where: { reference: refine.voucherNumber } })).toBe(stockBefore);
    expect(await Payment.count({ where: { referenceNumber: "APPROVED-MANUAL" } })).toBe(paymentsBefore);
  });
});
