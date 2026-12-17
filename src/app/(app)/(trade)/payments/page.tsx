import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { getPaymentsList } from "@/backend/services/payment-service";
import { listCounterparties } from "@/backend/services/counterparty-service";
import {
  attachPurchasePaymentSummaries,
  listPurchases,
} from "@/backend/services/purchase-service";
import { attachSalePaymentSummaries, listSales } from "@/backend/services/sale-service";
import { requireUser } from "@/backend/auth/session";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { ensureSaleItemSchema } from "@/backend/db/ensure-sale-item";
import { PaymentsClient } from "./payments-client";
import { listBankAccounts } from "@/backend/services/bank-account-service";

export const metadata = {
  title: "Payments & Receipts — Bullion",
};

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    receive?: string;
    pay?: string;
    party?: string;
    sale?: string;
    purchase?: string;
    amount?: string;
    mode?: string;
  }>;
}) {
  const user = await requireUser();
  const query = await searchParams;

  // Hosted Postgres may lag migrations; ensure item/denomination columns before listSales/listPurchases.
  await Promise.all([ensureSaleItemSchema(), ensurePurchaseSchema(), ensurePaymentSchema()]);

  const [{ payments }, counterparties, purchases, sales, bankAccounts] = await Promise.all([
    getPaymentsList(),
    listCounterparties({ isActive: true }),
    listPurchases(),
    listSales(),
    listBankAccounts(false),
  ]);

  const serializedPayments = payments.map((p) => {
    const raw = p.toJSON() as any;
    return {
      id: raw.id,
      paymentNumber: raw.paymentNumber,
      type: raw.type,
      counterpartyId: raw.counterpartyId,
      partyName: raw.partyName,
      date: new Date(raw.date).toISOString(),
      amount: raw.amount.toString(),
      paymentMode: raw.paymentMode,
      bankAccountId: raw.bankAccountId || null,
      bankAccount: raw.bankAccount ? { id: raw.bankAccount.id, accountName: raw.bankAccount.accountName, bankName: raw.bankAccount.bankName, accountReference: raw.bankAccount.accountReference } : null,
      referenceNumber: raw.referenceNumber,
      linkedPurchaseId: raw.linkedPurchaseId,
      linkedSaleId: raw.linkedSaleId,
      writeOffAmount: raw.writeOffAmount != null ? String(raw.writeOffAmount) : "0.00",
      excessWriteOffAmount:
        raw.excessWriteOffAmount != null ? String(raw.excessWriteOffAmount) : "0.00",
      cashDenominations: raw.cashDenominations,
      voucherKind: raw.voucherKind,
      expenseCategory: raw.expenseCategory,
      expenseSubcategory: raw.expenseSubcategory,
      status: raw.status,
      cancelReason: raw.cancelReason,
      cancelledAt: raw.cancelledAt ? new Date(raw.cancelledAt).toISOString() : null,
      notes: raw.notes,
      createdAt: raw.createdAt ? new Date(raw.createdAt).toISOString() : new Date().toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      counterparty: raw.counterparty ? {
        id: raw.counterparty.id,
        name: raw.counterparty.name,
        phone: raw.counterparty.phone,
        type: raw.counterparty.type,
      } : null,
      purchase: raw.purchase ? {
        id: raw.purchase.id,
        invoiceNumber: raw.purchase.invoiceNumber,
        totalAmount: raw.purchase.totalAmount.toString(),
        weightGrams: raw.purchase.weightGrams != null ? String(raw.purchase.weightGrams) : undefined,
      } : null,
      sale: raw.sale ? {
        id: raw.sale.id,
        invoiceNumber: raw.sale.invoiceNumber,
        totalAmount: raw.sale.totalAmount.toString(),
        weightGrams: raw.sale.weightGrams != null ? String(raw.sale.weightGrams) : undefined,
      } : null,
      createdBy: raw.createdBy ? {
        id: raw.createdBy.id,
        name: raw.createdBy.name,
        email: raw.createdBy.email,
      } : null,
    };
  });

  const serializedCounterparties = counterparties.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone || null,
    type: c.type,
    serialNumber: c.serialNumber || null,
    alias: c.alias || null,
    vendorType: c.vendorType || c.vendor_type || null,
    vendor_type: c.vendorType || c.vendor_type || null,
  }));

  const postedPurchases = purchases
    .filter((p) => p.status === "POSTED")
    .map((p) => ({
      id: p.id,
      invoiceNumber: p.invoiceNumber,
      counterpartyId: p.counterpartyId || null,
      supplierName: p.supplierName,
      totalAmount: p.totalAmount.toString(),
      weightGrams: p.weightGrams != null ? String(p.weightGrams) : undefined,
      creditUsed: String((p as { creditUsed?: string | number }).creditUsed || 0),
      excessCredit: String((p as { excessCredit?: string | number }).excessCredit || 0),
      writeOffAmount: String((p as { writeOffAmount?: string | number }).writeOffAmount || 0),
      paymentDone: Boolean(p.paymentDone),
    }));
  const postedSales = sales
    .filter((s) => s.status === "POSTED")
    .map((s) => ({
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      counterpartyId: s.counterpartyId || null,
      buyerName: s.buyerName,
      totalAmount: s.totalAmount.toString(),
      weightGrams: s.weightGrams != null ? String(s.weightGrams) : undefined,
      creditUsed: String((s as { creditUsed?: string | number }).creditUsed || 0),
      excessCredit: String((s as { excessCredit?: string | number }).excessCredit || 0),
      writeOffAmount: String((s as { writeOffAmount?: string | number }).writeOffAmount || 0),
      paymentDone: Boolean(s.paymentDone),
    }));

  const [openPurchases, openSales] = await Promise.all([
    attachPurchasePaymentSummaries(postedPurchases),
    attachSalePaymentSummaries(postedSales),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Receipts"
        subtitle="Manage supplier payments, customer collections, cash denominations, and party balance ledgers"
      />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading payments...</div>}>
        <PaymentsClient
          initialPayments={serializedPayments}
          counterparties={serializedCounterparties}
          purchases={openPurchases}
          sales={openSales}
          currentUser={{
            id: user.id,
            name: user.name,
            role: user.role,
          }}
          bankAccounts={bankAccounts.map((account) => ({ id: account.id, accountName: account.accountName, bankName: account.bankName, accountReference: account.accountReference, currentBalance: account.currentBalance }))}
          prefill={
            query.receive === "1" || query.pay === "1"
              ? {
                  type: query.pay === "1" ? "PAYMENT_MADE" : "PAYMENT_RECEIVED",
                  partyId: query.party || "",
                  saleId: query.sale || "",
                  purchaseId: query.purchase || "",
                  amount: query.amount || "",
                  mode: query.mode || "CASH",
                }
              : null
          }
        />
      </Suspense>
    </div>
  );
}
