import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { listExchanges } from "@/backend/services/exchange-service";
import { getAllMetals } from "@/backend/services/master-service";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { listBankAccounts } from "@/backend/services/bank-account-service";
import { requireUser } from "@/backend/auth/session";
import { listItemNames } from "@/backend/services/item-name-service";
import { ExchangesClient } from "./exchanges-client";

export const metadata = { title: "Exchange — Bullion" };

export default async function ExchangesPage() {
  const user = await requireUser();
  const [entries, metals, parties, bankAccounts, itemNames] = await Promise.all([
    listExchanges(),
    getAllMetals(true),
    listCounterparties({ isActive: true }),
    listBankAccounts(false),
    listItemNames(true),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exchange"
        subtitle="Assay items → Ex. Fine Weight. Shortfall Sell · excess Purchase · equal Exchange."
      />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading exchanges...</div>}>
        <ExchangesClient
          role={user.role}
          customers={parties
            .filter((party) => party.type === "CUSTOMER" || party.type === "BOTH")
            .map((party) => ({
              id: party.id,
              name: party.name,
              phone: party.phone,
              serialNumber: party.serialNumber,
              alias: party.alias,
              city: party.city,
            }))}
          parties={parties
            .filter((party) => party.type === "SUPPLIER" || party.type === "BOTH")
            .map((party) => ({
              id: party.id,
              name: party.name,
              phone: party.phone,
              serialNumber: party.serialNumber,
              alias: party.alias,
              city: party.city,
            }))}
          metals={metals.map((metal) => ({
            id: metal.id,
            name: metal.name,
            code: metal.code,
            purities: (metal.purities || []).map((purity) => ({
              id: purity.id,
              label: purity.label,
              fineness: String(purity.fineness),
              isActive: purity.isActive,
            })),
          }))}
          bankAccounts={bankAccounts.map((account) => ({
            id: account.id,
            accountName: account.accountName,
            bankName: account.bankName,
            accountReference: account.accountReference,
          }))}
          initialItemNames={itemNames}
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
            targetFineWeight:
              (entry as { targetFineWeight?: string | number | null }).targetFineWeight != null
                ? String((entry as { targetFineWeight?: string | number | null }).targetFineWeight)
                : "",
            purchaseRate: entry.purchaseRate != null ? String(entry.purchaseRate) : "",
            purchaseDiscount: entry.purchaseDiscount != null ? String(entry.purchaseDiscount) : "",
            purchaseReceipt: entry.purchaseReceipt != null ? String(entry.purchaseReceipt) : "",
            sellRate: entry.sellRate != null ? String(entry.sellRate) : "",
            sellDiscount: entry.sellDiscount != null ? String(entry.sellDiscount) : "",
            sellCharges: entry.sellCharges != null ? String(entry.sellCharges) : "",
            sellReceipt: entry.sellReceipt != null ? String(entry.sellReceipt) : "",
            gstPct: (entry as { gstPct?: string | number | null }).gstPct != null
              ? String((entry as { gstPct?: string | number | null }).gstPct)
              : "",
            gstAmount: (entry as { gstAmount?: string | number | null }).gstAmount != null
              ? String((entry as { gstAmount?: string | number | null }).gstAmount)
              : "",
            paymentMode:
              ((entry as { paymentMode?: string | null }).paymentMode as
                | "CASH"
                | "BANK_TRANSFER"
                | "OTHER"
                | "UPI"
                | "RTGS_NEFT"
                | null) || "CASH",
            bankAccountId: (entry as { bankAccountId?: string | null }).bankAccountId || "",
            amountPaid: (entry as { amountPaid?: string }).amountPaid || "0",
            creditUsed: (entry as { creditUsed?: string }).creditUsed || "0",
            excessCredit: (entry as { excessCredit?: string }).excessCredit || "0",
            excessWaived: entry.excessWaived,
            settlementDue: (entry as { settlementDue?: string }).settlementDue || "0",
            paymentStatus: (entry as { paymentStatus?: "PENDING" | "PARTIAL" | "PAID" }).paymentStatus,
            pendingInvoice: entry.pendingInvoice,
            deliveryDone: entry.deliveryDone ?? null,
            status: entry.status,
            cancelReason: entry.cancelReason || "",
            items: (entry.items || []).map((item) => ({
              itemName: item.itemName || "",
              itemCount: item.itemCount != null ? String(item.itemCount) : "",
              metalId: item.metalId || "",
              purityId: item.purityId || "",
              grossWeight: String(item.grossWeight),
              touch: item.touch != null ? String(item.touch) : "",
              point: item.point != null ? String(item.point) : "",
              actualTouch: item.actualTouch != null ? String(item.actualTouch) : "",
              actualFine: "",
              fineWeight: item.fineWeight != null ? String(item.fineWeight) : "",
              applicableRate: item.applicableRate != null ? String(item.applicableRate) : "",
              metalValue: item.metalValue != null ? String(item.metalValue) : "",
              makingCharges: item.makingCharges != null ? String(item.makingCharges) : "",
              wastage: item.wastage != null ? String(item.wastage) : "",
              additionalCharges:
                item.additionalCharges != null ? String(item.additionalCharges) : "",
            })),
          }))}
        />
      </Suspense>
    </div>
  );
}
