import { PageHeader } from "@/components/page-header";
import { listRefines } from "@/lib/services/refine-service";
import { getAllMetals } from "@/lib/services/master-service";
import { listCounterparties } from "@/lib/services/counterparty-service";
import { requireUser } from "@/lib/auth/session";
import { ExchangeItem, MetalDenomination, SaleItem } from "@/lib/db";
import { RefinesClient } from "./refines-client";

export const metadata = { title: "Refine Master — Bullion" };

export default async function RefinesPage() {
  await requireUser();
  const [entries, metals, parties, denominations, saleItems, exchangeItems] = await Promise.all([
    listRefines(),
    getAllMetals(true),
    listCounterparties({ isActive: true }),
    MetalDenomination.findAll({ where: { isActive: true }, attributes: ["metalId", "name"], raw: true }),
    SaleItem.findAll({ attributes: ["metalId", "itemCode", "itemName"], raw: true }),
    ExchangeItem.findAll({ attributes: ["itemCode", "itemName"], raw: true }),
  ]);

  const suggestions = [
    ...denominations.map((row) => ({
      metalId: row.metalId,
      itemCode: "",
      itemName: row.name,
    })),
    ...saleItems.map((row) => ({
      metalId: row.metalId,
      itemCode: row.itemCode || "",
      itemName: row.itemName || "",
    })),
    ...exchangeItems.map((row) => ({
      metalId: "",
      itemCode: row.itemCode || "",
      itemName: row.itemName || "",
    })),
  ].filter((row) => row.itemCode || row.itemName);

  return (
    <div>
      <PageHeader
        title="Refine Master"
        subtitle="Record a refining transaction. Loss is stored only when entered. Saving does not move vault stock."
      />
      <RefinesClient
        parties={parties.map((party) => ({
          id: party.id,
          name: party.name,
          phone: party.phone,
          serialNumber: party.serialNumber,
        }))}
        metals={metals.map((metal) => ({ id: metal.id, name: metal.name, code: metal.code }))}
        purities={metals.flatMap((metal) => (metal.purities || []).map((purity) => ({ id: purity.id, metalId: metal.id, label: purity.label })))}
        suggestions={suggestions}
        entries={entries.map((entry) => ({
          id: entry.id,
          voucherNumber: entry.voucherNumber,
          date: new Date(entry.date).toISOString(),
          metalId: entry.metalId,
          inputMetalId: entry.inputMetalId || "",
          outputMetalId: entry.outputMetalId || "",
          inputPurityId: entry.inputPurityId || "",
          outputPurityId: entry.outputPurityId || "",
          metalName: entry.metal?.name || "",
          metalCode: entry.metal?.code || "",
          counterpartyId: entry.counterpartyId || "",
          partyName: entry.partyName,
          contactNumber: entry.contactNumber || "",
          itemCode: entry.itemCode || "",
          itemName: entry.itemName || "",
          outWeight: String(entry.outWeight),
          outFine: String(entry.outFine),
          touch: String(entry.touch),
          inFine: String(entry.inFine),
          actualTouch: entry.actualTouch != null ? String(entry.actualTouch) : "",
          actualFine: entry.actualFine != null ? String(entry.actualFine) : "",
          loss: entry.loss != null ? String(entry.loss) : "",
          inputWeight: entry.inputWeight != null ? String(entry.inputWeight) : "",
          refiningCharge: entry.refiningCharge != null ? String(entry.refiningCharge) : "",
          reference: entry.reference || "",
          notes: entry.notes || "",
          plTransfers: (entry.plTransfers || []).map((transfer) => ({ id: transfer.id, transferDate: new Date(transfer.transferDate).toISOString(), amount: String(transfer.amount), destinationAccount: transfer.destinationAccount, status: transfer.status, reference: transfer.reference || "", cancelReason: transfer.cancelReason || "" })),
        }))}
      />
    </div>
  );
}
