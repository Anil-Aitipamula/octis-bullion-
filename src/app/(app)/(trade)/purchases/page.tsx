import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import {
  attachPurchasePaymentSummaries,
  listPurchases,
} from "@/backend/services/purchase-service";
import { getAllMetals } from "@/backend/services/master-service";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { listBankAccounts } from "@/backend/services/bank-account-service";
import {
  listDenominations,
  seedStandardDenominations,
} from "@/backend/services/denomination-service";
import { requireUser } from "@/backend/auth/session";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { listItemNames } from "@/backend/services/item-name-service";
import { PurchasesClient } from "./purchases-client";

export const metadata = {
  title: "Purchase Register — Bullion",
};

export default async function PurchasesPage() {
  const user = await requireUser();
  await ensurePurchaseSchema();

  await seedStandardDenominations(user.id);

  const [purchasesRaw, metals, counterparties, bankAccounts, denominations, itemNames] = await Promise.all([
    listPurchases(),
    getAllMetals(true),
    listCounterparties({ isActive: true }),
    listBankAccounts(false),
    listDenominations({ isActive: true }),
    listItemNames(true),
  ]);
  const purchases = await attachPurchasePaymentSummaries(purchasesRaw);

  const mapParty = (c: (typeof counterparties)[number]) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    serialNumber: c.serialNumber,
    alias: c.alias,
    city: c.city,
  });
  // Parties/vendors: SUPPLIER or BOTH (exclude Owner/Partner capital parties)
  const suppliers = counterparties
    .filter((c) => {
      const role = String(c.vendorType || c.vendor_type || "VENDOR").toUpperCase();
      if (role === "OWNER" || role === "PARTNER") return false;
      return c.type === "SUPPLIER" || c.type === "BOTH";
    })
    .map(mapParty);
  const customers = counterparties
    .filter((c) => c.type === "CUSTOMER" || c.type === "BOTH")
    .map(mapParty);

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
    bookedForCounterpartyId: (p as { bookedForCounterpartyId?: string | null }).bookedForCounterpartyId || null,
    bookedForName: (p as { bookedForName?: string | null }).bookedForName || null,
    metalId: p.metalId,
    purityId: p.purityId,
    itemCode: (p as { itemCode?: string | null }).itemCode || null,
    itemName: (p as { itemName?: string | null }).itemName || null,
    denominationId: (p as { denominationId?: string | null }).denominationId || null,
    weightGrams: p.weightGrams.toString(),
    ratePerGram: p.ratePerGram.toString(),
    makingCharge: p.makingCharge != null ? String(p.makingCharge) : null,
    wastage: p.wastage != null ? String(p.wastage) : null,
    discountAmount: p.discountAmount != null ? String(p.discountAmount) : null,
    gstPct: p.gstPct != null ? String(p.gstPct) : null,
    gstAmount: p.gstAmount != null ? String(p.gstAmount) : null,
    totalAmount: p.totalAmount.toString(),
    amountPaid: p.amountPaid,
    creditUsed: p.creditUsed,
    excessCredit: p.excessCredit,
    writeOffAmount: p.writeOffAmount,
    paymentStatus: p.paymentStatus,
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
    bookedForCounterparty: (p as { bookedForCounterparty?: { id: string; name: string; phone?: string | null } | null }).bookedForCounterparty
      ? {
          id: (p as { bookedForCounterparty: { id: string; name: string; phone?: string | null } }).bookedForCounterparty.id,
          name: (p as { bookedForCounterparty: { id: string; name: string; phone?: string | null } }).bookedForCounterparty.name,
          phone: (p as { bookedForCounterparty: { id: string; name: string; phone?: string | null } }).bookedForCounterparty.phone ?? null,
        }
      : null,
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
          customers={customers}
          bankAccounts={bankAccounts.map((a) => ({
            id: a.id,
            accountName: a.accountName,
            bankName: a.bankName,
            accountReference: a.accountReference,
          }))}
          denominations={denominations.map((d) => ({
            id: d.id,
            metalId: d.metalId,
            purityId: d.purityId,
            type: d.type,
            name: d.name,
            weightGrams: String(d.weightGrams),
            premiumAmount: String(d.premiumAmount ?? "0"),
          }))}
          initialItemNames={itemNames}
          userRole={user.role}
        />
      </Suspense>
    </div>
  );
}
