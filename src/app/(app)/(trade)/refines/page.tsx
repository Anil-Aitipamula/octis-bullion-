import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { listRefines } from "@/backend/services/refine-service";
import { getAllMetals } from "@/backend/services/master-service";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { requireUser } from "@/backend/auth/session";
import { listItemNames } from "@/backend/services/item-name-service";
import { RefinesClient } from "./refines-client";

export const metadata = { title: "Refine Master — Bullion" };

export default async function RefinesPage() {
  const user = await requireUser();
  const [entries, metals, parties, itemNames] = await Promise.all([
    listRefines(),
    getAllMetals(true),
    listCounterparties({ isActive: true }),
    listItemNames(true),
  ]);

  return (
    <div>
      <PageHeader
        title="Refine Master"
        subtitle="Autofill unrefined Exchange stock · enter In Fine · Save & Post moves vault (Out A.Fine → In Fine)."
      />
      <Suspense
        fallback={
          <div className="p-8 text-center text-xs text-muted-foreground">Loading refines...</div>
        }
      >
        <RefinesClient
          role={user.role}
          parties={parties.map((party) => ({
            id: party.id,
            name: party.name,
            phone: party.phone,
            serialNumber: party.serialNumber,
          }))}
          metals={metals.map((metal) => ({
            id: metal.id,
            name: metal.name,
            code: metal.code,
          }))}
          purities={metals.flatMap((metal) =>
            (metal.purities || []).map((purity) => ({
              id: purity.id,
              metalId: metal.id,
              label: purity.label,
              fineness: purity.fineness?.toString?.() ?? String(purity.fineness ?? ""),
              isActive: purity.isActive,
            })),
          )}
          initialItemNames={itemNames}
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
            cancelReason: entry.cancelReason || "",
            status: entry.status || "DRAFT",
            sourceExchangeItemIds: (entry.sources || []).map((s) => s.exchangeItemId),
            plTransfers: (entry.plTransfers || []).map((transfer) => ({
              id: transfer.id,
              transferDate: new Date(transfer.transferDate).toISOString(),
              amount: String(transfer.amount),
              destinationAccount: transfer.destinationAccount,
              status: transfer.status,
              reference: transfer.reference || "",
              cancelReason: transfer.cancelReason || "",
            })),
          }))}
        />
      </Suspense>
    </div>
  );
}
