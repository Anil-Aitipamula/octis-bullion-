import { PageHeader } from "@/components/page-header";
import { listExchanges } from "@/lib/services/exchange-service";
import { getAllMetals } from "@/lib/services/master-service";
import { listCounterparties } from "@/lib/services/counterparty-service";
import { requireUser } from "@/lib/auth/session";
import { ExchangesClient } from "./exchanges-client";

export const metadata = { title: "Exchange — Bullion" };

export default async function ExchangesPage() {
  const user = await requireUser();
  const [entries, metals, parties] = await Promise.all([
    listExchanges(),
    getAllMetals(true),
    listCounterparties({ isActive: true }),
  ]);

  return (
    <div>
      <PageHeader
        title="Exchange"
        subtitle="Record a gold or silver exchange. Purchase and sell modes can post gross weight into stock."
      />
      <ExchangesClient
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
          purities: (metal.purities || []).map((purity) => ({
            id: purity.id,
            label: purity.label,
            fineness: String(purity.fineness),
          })),
        }))}
        entries={entries.map((entry) => ({
          id: entry.id,
          voucherNumber: entry.voucherNumber,
          date: new Date(entry.date).toISOString(),
          metalId: entry.metalId,
          metalName: entry.metal?.name || "",
          metalCode: entry.metal?.code || "",
          purityId: entry.purityId || "",
          purityLabel: entry.purity?.label || "",
          counterpartyId: entry.counterpartyId || "",
          partyName: entry.partyName,
          contactNumber: entry.contactNumber || "",
          ledgerAction: entry.ledgerAction || "",
          mode: entry.mode,
          makingType: entry.makingType || "",
          makingAmount: entry.makingAmount != null ? String(entry.makingAmount) : "",
          grossWeight: String(entry.grossWeight),
          fineWeight: entry.fineWeight != null ? String(entry.fineWeight) : "",
          purchaseRate: entry.purchaseRate != null ? String(entry.purchaseRate) : "",
          purchaseDiscount: entry.purchaseDiscount != null ? String(entry.purchaseDiscount) : "",
          purchaseReceipt: entry.purchaseReceipt != null ? String(entry.purchaseReceipt) : "",
          sellRate: entry.sellRate != null ? String(entry.sellRate) : "",
          sellDiscount: entry.sellDiscount != null ? String(entry.sellDiscount) : "",
          sellCharges: entry.sellCharges != null ? String(entry.sellCharges) : "",
          sellReceipt: entry.sellReceipt != null ? String(entry.sellReceipt) : "",
          status: entry.status,
          cancelReason: entry.cancelReason || "",
          items: (entry.items || []).map((item) => ({
            itemCode: item.itemCode || "",
            itemName: item.itemName || "",
            metalId: item.metalId || "",
            purityId: item.purityId || "",
            grossWeight: String(item.grossWeight),
            touch: item.touch != null ? String(item.touch) : "",
            point: item.point != null ? String(item.point) : "",
            actualTouch: item.actualTouch != null ? String(item.actualTouch) : "",
            fineWeight: item.fineWeight != null ? String(item.fineWeight) : "",
            applicableRate: item.applicableRate != null ? String(item.applicableRate) : "",
            metalValue: item.metalValue != null ? String(item.metalValue) : "",
          })),
        }))}
      />
    </div>
  );
}
