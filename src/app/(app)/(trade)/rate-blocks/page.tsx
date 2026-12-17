import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { getRateBlocks } from "@/backend/services/rate-block-service";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { getAllMetals } from "@/backend/services/master-service";
import { requireUser } from "@/backend/auth/session";
import { RateBlocksClient } from "./rate-blocks-client";

export const metadata = {
  title: "Bookings — Bullion",
};

export default async function RateBlocksPage() {
  const user = await requireUser();

  const [rateBlocks, counterparties, metals] = await Promise.all([
    getRateBlocks({ status: "ALL" }),
    listCounterparties({ isActive: true }),
    getAllMetals(true),
  ]);

  const serializedBlocks = rateBlocks.map((b: any) => ({
    id: b.id,
    blockNumber: b.blockNumber,
    counterpartyId: b.counterpartyId,
    metalId: b.metalId,
    purityId: b.purityId,
    blockedWeightGrams: b.blockedWeightGrams.toString(),
    blockedRatePerGram: b.blockedRatePerGram.toString(),
    totalBlockedAmount: b.totalBlockedAmount.toString(),
    advanceAmount: b.advanceAmount ? b.advanceAmount.toString() : "0.00",
    fulfilledWeightGrams: String(b.fulfilledWeightGrams || 0),
    fulfillments: (b.fulfillments || []).map((f: any) => ({ saleId: f.saleId, fulfilledWeightGrams: String(f.fulfilledWeightGrams), status: f.status, invoiceNumber: f.sale?.invoiceNumber || "Sale" })),
    validUntil: new Date(b.validUntil).toISOString(),
    status: b.status,
    fulfilledSaleId: b.fulfilledSaleId,
    notes: b.notes,
    origin: b.origin || null,
    bookingSide: b.bookingSide || "SALE",
    deliveryLog: b.deliveryLog || null,
    createdAt: new Date(b.createdAt).toISOString(),
    counterparty: b.counterparty
      ? {
          id: b.counterparty.id,
          name: b.counterparty.name,
          phone: b.counterparty.phone,
          type: b.counterparty.type,
        }
      : null,
    metal: b.metal
      ? {
          id: b.metal.id,
          name: b.metal.name,
          code: b.metal.code,
        }
      : null,
    purity: b.purity
      ? {
          id: b.purity.id,
          label: b.purity.label,
          fineness: b.purity.fineness != null ? String(b.purity.fineness) : "0",
        }
      : null,
    fulfilledSale: b.fulfilledSale
      ? {
          id: b.fulfilledSale.id,
          invoiceNumber: b.fulfilledSale.invoiceNumber,
          totalAmount: b.fulfilledSale.totalAmount.toString(),
          status: b.fulfilledSale.status,
        }
      : null,
    createdBy: b.createdBy
      ? {
          id: b.createdBy.id,
          name: b.createdBy.name,
        }
      : null,
  }));

  const serializedCounterparties = counterparties.map((c: any) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    type: c.type,
    serialNumber: c.serialNumber,
    alias: c.alias,
  }));

  const serializedMetals = metals.map((m: any) => ({
    id: m.id,
    name: m.name,
    code: m.code,
    purities: (m.purities || []).map((p: any) => ({
      id: p.id,
      label: p.label,
      fineness: p.fineness != null ? String(p.fineness) : "0",
      isActive: p.isActive,
    })),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bookings"
        subtitle="Record a party, metal, purity, weight, and rate. An advance amount is stored on the booking. It does not post a payment or move stock."
      />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading bookings...</div>}>
        <RateBlocksClient
          initialBlocks={serializedBlocks}
          counterparties={serializedCounterparties}
          metals={serializedMetals}
          userRole={user.role}
        />
      </Suspense>
    </div>
  );
}
