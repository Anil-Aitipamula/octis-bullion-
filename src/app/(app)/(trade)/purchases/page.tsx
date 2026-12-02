import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { listPurchases } from "@/backend/services/purchase-service";
import { getAllMetals } from "@/backend/services/master-service";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { requireUser } from "@/backend/auth/session";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { PurchasesClient } from "./purchases-client";

export const metadata = {
  title: "Purchase Register — Bullion",
};

export default async function PurchasesPage() {
  const user = await requireUser();
  await ensurePurchaseSchema();

  const [purchases, metals, counterparties] = await Promise.all([
    listPurchases(),
    getAllMetals(true),
    listCounterparties({ isActive: true }),
  ]);

  // Suppliers are counterparties with type SUPPLIER or BOTH
  const suppliers = counterparties
    .filter((c) => c.type === "SUPPLIER" || c.type === "BOTH")
    .map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      serialNumber: c.serialNumber,
      alias: c.alias,
    }));

  const serializedMetals = metals.map((m) => ({
    id: m.id,
    name: m.name,
    code: m.code,
    purities: (m.purities || []).map((p: any) => ({
      id: p.id,
      label: p.label,
      fineness: p.fineness.toString(),
      isActive: p.isActive,
    })),
  }));

  const serializedPurchases = purchases.map((p) => ({
    id: p.id,
    invoiceNumber: p.invoiceNumber,
    date: p.date.toISOString(),
    supplierName: p.supplierName,
    supplierContact: p.supplierContact,
    counterpartyId: p.counterpartyId,
    metalId: p.metalId,
    purityId: p.purityId,
    weightGrams: p.weightGrams.toString(),
    ratePerGram: p.ratePerGram.toString(),
    totalAmount: p.totalAmount.toString(),
    paymentMode: p.paymentMode,
    pendingInvoice: Boolean(p.pendingInvoice),
    paymentDone: Boolean((p as { paymentDone?: boolean }).paymentDone),
    deliveryDone: Boolean((p as { deliveryDone?: boolean }).deliveryDone),
    notes: p.notes,
    status: p.status,
    rateType: p.rateType || "FIXED",
    rateStatus: p.rateStatus || "FIXED",
    fixedAt: p.fixedAt ? p.fixedAt.toISOString() : null,
    provisionalRate: p.provisionalRate ? p.provisionalRate.toString() : null,
    fixingNotes: p.fixingNotes || null,
    cancelReason: p.cancelReason,
    cancelledAt: p.cancelledAt?.toISOString() || null,
    createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : new Date().toISOString(),
    metal: p.metal ? { id: p.metal.id, name: p.metal.name, code: p.metal.code } : { id: p.metalId, name: "", code: "" },
    purity: p.purity ? { id: p.purity.id, label: p.purity.label, fineness: p.purity.fineness.toString() } : { id: p.purityId, label: "", fineness: "0" },
    counterparty: p.counterparty ? { id: p.counterparty.id, name: p.counterparty.name, phone: p.counterparty.phone } : null,
    createdBy: p.createdBy ? { id: p.createdBy.id, name: p.createdBy.name, email: p.createdBy.email } : { id: p.createdById, name: "System", email: "" },
    fixedBy: (p as any).fixedBy ? { id: (p as any).fixedBy.id, name: (p as any).fixedBy.name, email: (p as any).fixedBy.email } : null,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchases"
        subtitle="Record orders with vendors, post inward stock, and track supplier invoices"
      />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading purchases...</div>}>
        <PurchasesClient
          initialPurchases={serializedPurchases}
          metals={serializedMetals}
          suppliers={suppliers}
          userRole={user.role}
        />
      </Suspense>
    </div>
  );
}
