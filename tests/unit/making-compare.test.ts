import { describe, expect, it } from "vitest";
import { findMakingChanges, makingChargeChanged, type MakingHistoryRow } from "@/shared/utils/making-compare";

function row(overrides: Partial<MakingHistoryRow>): MakingHistoryRow {
  return {
    id: "1",
    counterpartyId: "party",
    partyName: "Royal Jewelers",
    invoiceNumber: "SAL-1",
    date: "2026-11-01T00:00:00.000Z",
    metalId: "gold",
    metalName: "Gold",
    purityId: "24k",
    purityLabel: "24K",
    makingCharge: "100.00",
    ratePerGram: "7000",
    totalAmount: "70000",
    weightGrams: "10",
    ...overrides,
  };
}

describe("making charge comparison", () => {
  it("treats the same stored charge as unchanged", () => {
    expect(makingChargeChanged("100", "100.00")).toBe(false);
    expect(makingChargeChanged(null, null)).toBe(false);
  });

  it("reports a party only when the next same-item sale stores a different charge", () => {
    const changes = findMakingChanges([
      row({ invoiceNumber: "SAL-1", date: "2026-11-01T00:00:00.000Z", makingCharge: "100.00" }),
      row({ invoiceNumber: "SAL-2", date: "2026-11-02T00:00:00.000Z", makingCharge: "150.00" }),
      row({
        invoiceNumber: "SAL-3",
        date: "2026-11-03T00:00:00.000Z",
        metalId: "silver",
        metalName: "Silver",
        purityId: "999",
        purityLabel: "999",
        makingCharge: "40.00",
      }),
    ]);

    expect(changes).toHaveLength(1);
    expect(changes[0]?.partyName).toBe("Royal Jewelers");
    expect(changes[0]?.previousMaking).toBe("100.00");
    expect(changes[0]?.currentMaking).toBe("150.00");
    expect(changes[0]?.previousInvoice).toBe("SAL-1");
  });

  it("does not treat another row on the same invoice as the previous transaction", () => {
    const changes = findMakingChanges([
      row({ id: "a", saleId: "sale-1", invoiceNumber: "SAL-1", makingCharge: "100.00" }),
      row({ id: "b", saleId: "sale-2", invoiceNumber: "SAL-2", date: "2026-11-02T00:00:00.000Z", makingCharge: "100.00" }),
      row({ id: "c", saleId: "sale-2", invoiceNumber: "SAL-2", date: "2026-11-02T00:00:00.000Z", makingCharge: "180.00" }),
    ]);

    expect(changes).toHaveLength(1);
    expect(changes[0]?.invoiceNumber).toBe("SAL-2");
    expect(changes[0]?.previousInvoice).toBe("SAL-1");
    expect(changes[0]?.previousMaking).toBe("100.00");
    expect(changes[0]?.currentMaking).toBe("180.00");
  });
});
