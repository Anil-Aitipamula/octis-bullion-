import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { attachSalePaymentSummaries, listSales } from "@/backend/services/sale-service";
import { getAllMetals } from "@/backend/services/master-service";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { listBankAccounts } from "@/backend/services/bank-account-service";
import {
  listDenominations,
  seedStandardDenominations,
} from "@/backend/services/denomination-service";
import { requireUser } from "@/backend/auth/session";
import { ensureSaleSchema } from "@/backend/db/ensure-sale";
import { ensureSaleItemSchema } from "@/backend/db/ensure-sale-item";
import { listItemNames } from "@/backend/services/item-name-service";
import { Metal, Purity, RateBlock, Sale } from "@/backend/db";
import { SalesClient } from "./sales-client";

export const metadata = {
  title: "Sale Register — Bullion",
};

export default async function SalesPage() {
  const user = await requireUser();
  await Promise.all([ensureSaleSchema(), ensureSaleItemSchema()]);

  try {
    await seedStandardDenominations(user.id);
  } catch (err) {
    console.error("seedStandardDenominations failed", err);
  }

  const [salesRaw, metals, counterparties, rateBlocks, bankAccounts, denominations, itemNames] =
    await Promise.all([
      listSales(),
      getAllMetals(true),
      listCounterparties({ isActive: true }),
      RateBlock.findAll({
        include: [
          { model: Metal, as: "metal", attributes: ["name", "code"] },
          { model: Purity, as: "purity", attributes: ["label"] },
          { model: Sale, as: "fulfilledSale", attributes: ["weightGrams", "invoiceNumber"] },
        ],
        order: [["createdAt", "DESC"]],
      }),
      listBankAccounts(false),
      listDenominations({ isActive: true }).catch((err) => {
        console.error("listDenominations failed", err);
        return [];
      }),
      listItemNames(true),
    ]);
  const sales = await attachSalePaymentSummaries(salesRaw);

  const mapParty = (c: (typeof counterparties)[number]) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    serialNumber: c.serialNumber,
    alias: c.alias,
    city: c.city,
  });
  // Customers: CUSTOMER or BOTH · Parties: SUPPLIER or BOTH (exclude Owner/Partner)
  const buyers = counterparties
    .filter((c) => c.type === "CUSTOMER" || c.type === "BOTH")
    .map(mapParty);
  const parties = counterparties
    .filter((c) => {
      const role = String(c.vendorType || c.vendor_type || "VENDOR").toUpperCase();
      if (role === "OWNER" || role === "PARTNER") return false;
      return c.type === "SUPPLIER" || c.type === "BOTH";
    })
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

  const serializedSales = sales.map((s) => ({
    id: s.id,
    invoiceNumber: s.invoiceNumber,
    date: s.date.toISOString(),
    buyerName: s.buyerName,
    buyerContact: s.buyerContact,
    counterpartyId: s.counterpartyId,
    bookedForCounterpartyId: (s as { bookedForCounterpartyId?: string | null }).bookedForCounterpartyId || null,
    bookedForName: (s as { bookedForName?: string | null }).bookedForName || null,
    metalId: s.metalId,
    purityId: s.purityId,
    weightGrams: s.weightGrams.toString(),
    ratePerGram: s.ratePerGram.toString(),
    totalAmount: s.totalAmount.toString(),
    amountPaid: s.amountPaid,
    creditUsed: s.creditUsed,
    excessCredit: s.excessCredit,
    writeOffAmount: s.writeOffAmount,
    paymentStatus: s.paymentStatus,
    paymentMode: s.paymentMode,
    pendingInvoice: Boolean(s.pendingInvoice),
    paymentDone: Boolean((s as { paymentDone?: boolean }).paymentDone),
    deliveryDone: Boolean((s as { deliveryDone?: boolean }).deliveryDone),
    makingCharge: s.makingCharge != null ? String(s.makingCharge) : null,
    notes: s.notes,
    status: s.status,
    rateType: s.rateType || "FIXED",
    rateStatus: s.rateStatus || "FIXED",
    fixedAt: s.fixedAt ? s.fixedAt.toISOString() : null,
    provisionalRate: s.provisionalRate ? s.provisionalRate.toString() : null,
    fixingNotes: s.fixingNotes || null,
    cancelReason: s.cancelReason,
    cancelledAt: s.cancelledAt?.toISOString() || null,
    createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString(),
    metal: s.metal ? { id: s.metal.id, name: s.metal.name, code: s.metal.code } : { id: s.metalId, name: "", code: "" },
    purity: s.purity ? { id: s.purity.id, label: s.purity.label, fineness: s.purity.fineness.toString() } : { id: s.purityId, label: "", fineness: "0" },
    counterparty: s.counterparty ? { id: s.counterparty.id, name: s.counterparty.name, phone: s.counterparty.phone } : null,
    bookedForCounterparty: (s as { bookedForCounterparty?: { id: string; name: string; phone?: string | null } | null }).bookedForCounterparty
      ? {
          id: (s as { bookedForCounterparty: { id: string; name: string; phone?: string | null } }).bookedForCounterparty.id,
          name: (s as { bookedForCounterparty: { id: string; name: string; phone?: string | null } }).bookedForCounterparty.name,
          phone: (s as { bookedForCounterparty: { id: string; name: string; phone?: string | null } }).bookedForCounterparty.phone ?? null,
        }
      : null,
    createdBy: s.createdBy ? { id: s.createdBy.id, name: s.createdBy.name, email: s.createdBy.email } : { id: s.createdById, name: "System", email: "" },
    fixedBy: (s as any).fixedBy ? { id: (s as any).fixedBy.id, name: (s as any).fixedBy.name, email: (s as any).fixedBy.email } : null,
    items: (s.items || []).map((item) => ({
      id: item.id,
      lineNumber: item.lineNumber,
      itemCode: item.itemCode,
      itemName: item.itemName,
      denominationId: (item as { denominationId?: string | null }).denominationId || null,
      metalId: item.metalId,
      purityId: item.purityId,
      weightGrams: String(item.weightGrams),
      ratePerGram: String(item.ratePerGram),
      totalAmount: String(item.totalAmount),
      makingCharge: item.makingCharge != null ? String(item.makingCharge) : null,
      wastage: item.wastage != null ? String(item.wastage) : null,
      bookingRatePerGram: item.bookingRatePerGram != null ? String(item.bookingRatePerGram) : null,
      discountAmount: item.discountAmount != null ? String(item.discountAmount) : null,
      otherCharges: item.otherCharges != null ? String(item.otherCharges) : null,
      gstPct: item.gstPct != null ? String(item.gstPct) : null,
      gstAmount: item.gstAmount != null ? String(item.gstAmount) : null,
      metal: item.metal
        ? { id: item.metal.id, name: item.metal.name, code: item.metal.code }
        : { id: item.metalId, name: "", code: "" },
      purity: item.purity
        ? { id: item.purity.id, label: item.purity.label, fineness: String(item.purity.fineness) }
        : { id: item.purityId, label: "", fineness: "0" },
    })),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales"
        subtitle="Record customer sales, verify stock, and track invoices"
      />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading sales desk...</div>}>
        <SalesClient
          initialSales={serializedSales}
          metals={serializedMetals}
          buyers={buyers}
          parties={parties}
          bankAccounts={bankAccounts.map((a) => ({
            id: a.id,
            accountName: a.accountName,
            bankName: a.bankName,
            accountReference: a.accountReference,
          }))}
          bookings={rateBlocks.map((block) => {
            const plain = block.get({ plain: true }) as any;
            return {
              id: plain.id,
              blockNumber: plain.blockNumber,
              counterpartyId: plain.counterpartyId,
              date: new Date(plain.createdAt).toISOString(),
              status: plain.status,
              blockedWeightGrams: String(plain.blockedWeightGrams),
              blockedRatePerGram: String(plain.blockedRatePerGram),
              metalName: plain.metal?.name || "",
              purityLabel: plain.purity?.label || "",
              deliveryWeight: plain.fulfilledSale?.weightGrams != null ? String(plain.fulfilledSale.weightGrams) : null,
            };
          })}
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
