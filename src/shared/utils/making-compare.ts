import Decimal from "decimal.js";

export function normalizeMakingCharge(value: string | number | null | undefined): string | null {
  if (value == null || String(value).trim() === "") return null;
  return new Decimal(value).toDecimalPlaces(2).toFixed(2);
}

/** A change exists only when this sale has an earlier sale of the same item to compare. */
export function makingChargeChanged(
  previous: string | number | null | undefined,
  current: string | number | null | undefined
) {
  return normalizeMakingCharge(previous) !== normalizeMakingCharge(current);
}

export interface MakingHistoryRow {
  id: string;
  saleId?: string;
  counterpartyId: string | null;
  partyName: string;
  invoiceNumber: string;
  date: string;
  metalId: string;
  metalName: string;
  purityId: string;
  purityLabel: string;
  makingCharge: string | null;
  ratePerGram: string;
  totalAmount: string;
  weightGrams: string;
}

export interface MakingChangeRow {
  partyName: string;
  counterpartyId: string;
  metalId: string;
  purityId: string;
  invoiceNumber: string;
  date: string;
  item: string;
  previousInvoice: string;
  previousDate: string;
  previousMaking: string | null;
  currentMaking: string | null;
  ratePerGram: string;
  totalAmount: string;
}

export function findMakingChanges(rows: MakingHistoryRow[]): MakingChangeRow[] {
  const byPartyItem = new Map<string, MakingHistoryRow[]>();

  for (const row of rows) {
    if (!row.counterpartyId) continue;
    const key = `${row.counterpartyId}|${row.metalId}|${row.purityId}`;
    const list = byPartyItem.get(key) ?? [];
    list.push(row);
    byPartyItem.set(key, list);
  }

  const changes: MakingChangeRow[] = [];
  for (const list of byPartyItem.values()) {
    const ordered = [...list].sort((a, b) =>
      a.date.localeCompare(b.date) || a.invoiceNumber.localeCompare(b.invoiceNumber) || a.id.localeCompare(b.id)
    );
    for (let index = 1; index < ordered.length; index += 1) {
      const current = ordered[index];
      const currentSale = current.saleId || current.invoiceNumber;
      let previous: MakingHistoryRow | undefined;
      for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
        const candidate = ordered[cursor];
        if ((candidate.saleId || candidate.invoiceNumber) !== currentSale) {
          previous = candidate;
          break;
        }
      }
      if (!previous) continue;
      if (!makingChargeChanged(previous.makingCharge, current.makingCharge)) continue;
      changes.push({
        partyName: current.partyName,
        counterpartyId: current.counterpartyId || "",
        metalId: current.metalId,
        purityId: current.purityId,
        invoiceNumber: current.invoiceNumber,
        date: current.date,
        item: `${current.metalName} ${current.purityLabel}`.trim(),
        previousInvoice: previous.invoiceNumber,
        previousDate: previous.date,
        previousMaking: normalizeMakingCharge(previous.makingCharge),
        currentMaking: normalizeMakingCharge(current.makingCharge),
        ratePerGram: current.ratePerGram,
        totalAmount: current.totalAmount,
      });
    }
  }

  return changes.sort((a, b) => b.date.localeCompare(a.date));
}
