"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import {
  TrendingDown,
  Plus,
  Search,
  CheckCircle,
  Clock,
  XCircle,
  Pencil,
  Send,
  Ban,
  Loader2,
  AlertTriangle,
  Scale,
  Pin,
  Printer,
  IndianRupee,
  DollarSign,
  Landmark,
  ShoppingBag,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import {
  createSaleDraftAction,
  postSaleAction,
  createAndPostSaleAction,
  cancelSaleAction,
  fixSaleRateAction,
  setSalePendingInvoiceAction,
  updateSaleAction,
} from "@/backend/actions/sale-actions";
import { getPartyDualBalanceAction } from "@/backend/actions/settlement-actions";
import { getPaymentsListAction } from "@/backend/actions/payment-actions";
import { fulfillRateBlockAction } from "@/backend/actions/rate-block-actions";
import { getAvailableStockAction } from "@/backend/actions/stock-actions";
import { outstandingMeaning } from "@/shared/domain/outstanding-sign";
import { formatCurrency, formatGrams, formatDate } from "@/shared/utils/helpers";
import { isBankPurchase, paymentOptionLabel, summarizePurchases } from "@/shared/utils/purchase-summary";
import {
  calculateSaleBill,
  calculateSaleLineBilling,
} from "@/shared/utils/sale-billing";
import {
  deliveryStatusFromFlag,
  INVOICE_DELIVERY_STATUS_OPTIONS,
  INVOICE_PAYMENT_STATUS_OPTIONS,
  paymentStatusFromAmounts,
  type InvoiceDeliveryStatus,
  type InvoicePaymentStatus,
} from "@/shared/utils/invoice-settlement";
import { calculateCashBankSettlement } from "@/shared/utils/cash-bank-settlement";
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";
import { PartyCustomerSelectRow } from "@/frontend/components/parties/party-customer-select-row";
import { CashBankSettlementFields } from "@/frontend/components/trade/cash-bank-settlement-fields";
import { BillBreakupPanel, GstFields } from "@/frontend/components/trade/bill-breakup-panel";
import { InvoicePrintDialog } from "@/frontend/components/invoices/invoice-print-dialog";
import { mapSaleToTaxInvoice, type TaxInvoiceBillData } from "@/shared/print/tax-invoice";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange } from "@/shared/utils/dates";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";
import { useSuggestedVoucher } from "@/frontend/hooks/use-suggested-voucher";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";
import type { PaymentMode, TransactionStatus } from "@/backend/db/types";
import { useRouter } from "next/navigation";

type DenominationOption = {
  id: string;
  metalId: string;
  purityId: string;
  type: "BAR" | "COIN";
  name: string;
  weightGrams: string;
  premiumAmount: string;
};

interface SaleLineView {
  id?: string;
  lineNumber?: number;
  itemCode?: string | null;
  itemName?: string | null;
  denominationId?: string | null;
  metalId: string;
  purityId: string;
  weightGrams: string;
  ratePerGram: string;
  totalAmount: string;
  makingCharge?: string | null;
  bookingRatePerGram?: string | null;
  origin?: string | null;
  discountAmount?: string | null;
  otherCharges?: string | null;
  gstPct?: string | null;
  gstAmount?: string | null;
  metal?: { id: string; name: string; code: string };
  purity?: { id: string; label: string; fineness: string };
}

interface DraftLine {
  itemCode: string;
  itemName: string;
  denominationId: string;
  metalId: string;
  purityId: string;
  weightGrams: string;
  ratePerGram: string;
  makingCharge: string;
  bookingRatePerGram: string;
  origin: string;
  discountAmount: string;
  otherCharges: string;
  gstPct: string;
  gstAmount: string;
  quantity: string;
  unit: string;
  calculatedWeight: string;
  tdsAmount: string;
}

interface SaleRow {
  id: string;
  invoiceNumber: string;
  date: string | Date;
  buyerName: string;
  buyerContact?: string | null;
  counterpartyId?: string | null;
  metalId: string;
  purityId: string;
  weightGrams: string;
  ratePerGram: string;
  totalAmount: string;
  amountPaid?: string;
  paymentStatus?: InvoicePaymentStatus;
  paymentMode: PaymentMode;
  pendingInvoice?: boolean;
  paymentDone?: boolean;
  deliveryDone?: boolean;
  makingCharge?: string | null;
  notes?: string | null;
  status: TransactionStatus;
  rateType?: "FIXED" | "UNFIXED";
  rateStatus?: "FIXED" | "UNFIXED";
  fixedAt?: string | Date | null;
  provisionalRate?: string | null;
  fixingNotes?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | Date | null;
  createdAt: string | Date;
  metal: { id: string; name: string; code: string };
  purity: { id: string; label: string; fineness: string };
  counterparty?: { id: string; name: string; phone?: string | null } | null;
  createdBy: { id: string; name: string; email: string };
  fixedBy?: { id: string; name: string; email: string } | null;
  items?: SaleLineView[];
}

interface SaleBookingRow {
  id: string;
  blockNumber: string;
  counterpartyId: string | null;
  date: string;
  status: string;
  blockedWeightGrams: string;
  blockedRatePerGram: string;
  metalName: string;
  purityLabel: string;
  deliveryWeight: string | null;
}

interface SalesClientProps {
  initialSales: SaleRow[];
  metals: Array<{
    id: string;
    name: string;
    code: string;
    purities: Array<{ id: string; label: string; fineness: string; isActive: boolean }>;
  }>;
  buyers: Array<{ id: string; name: string; phone?: string | null; serialNumber?: string | null; alias?: string | null }>;
  parties: Array<{ id: string; name: string; phone?: string | null; serialNumber?: string | null; alias?: string | null }>;
  bankAccounts: Array<{ id: string; accountName: string; bankName: string; accountReference?: string }>;
  bookings: SaleBookingRow[];
  denominations: DenominationOption[];
  userRole: "ADMIN" | "STAFF";
}

export function SalesClient({
  initialSales,
  metals,
  buyers,
  parties,
  bankAccounts,
  bookings,
  denominations,
  userRole,
}: SalesClientProps) {
  const [sales, setSales] = useState(initialSales);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [metalFilter, setMetalFilter] = useState<string>("ALL");
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const searchParams = useSearchParams();
  const paramRateBlockId = searchParams.get("rateBlockId");
  const paramCounterpartyId = searchParams.get("counterpartyId");
  const paramWeight = searchParams.get("weight");
  const paramRate = searchParams.get("rate");

  // Modals
  const [showNewModal, setShowNewModal] = useState(false);
  const [selectedSale, setSelectedSale] = useState<SaleRow | null>(null);
  const [cancellingSale, setCancellingSale] = useState<SaleRow | null>(null);
  const [fixingSale, setFixingSale] = useState<SaleRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [printInvoice, setPrintInvoice] = useState<TaxInvoiceBillData | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (paramRateBlockId) {
      setShowNewModal(true);
    }
  }, [paramRateBlockId]);

  useEffect(() => {
    setSales(initialSales);
  }, [initialSales]);

  const isAdmin = userRole === "ADMIN";

  const loadSalePaymentSplit = async (saleId: string) => {
    const res = await getPaymentsListAction({
      linkedSaleId: saleId,
      type: "PAYMENT_RECEIVED",
      status: "POSTED",
      limit: 50,
    });
    const rows = (res.success ? res.data?.payments || [] : []) as unknown as Array<
      Record<string, unknown>
    >;
    let cash = new Decimal(0);
    let bank = new Decimal(0);
    for (const p of rows) {
      const amt = new Decimal(String(p.amount || 0));
      const mode = String(p.paymentMode || "").toUpperCase();
      if (mode === "CASH") cash = cash.plus(amt);
      else bank = bank.plus(amt);
    }
    return { cash: cash.toFixed(2), bank: bank.toFixed(2), rows };
  };

  const printSalesInvoice = (sale: SaleRow) => {
    startTransition(async () => {
      const { cash, bank } = await loadSalePaymentSplit(sale.id);
      setPrintInvoice(
        mapSaleToTaxInvoice({
          invoiceNumber: sale.invoiceNumber,
          date: sale.date,
          buyerName: sale.buyerName || sale.counterparty?.name || "—",
          buyerContact: sale.buyerContact || sale.counterparty?.phone || null,
          paymentMode: sale.paymentMode,
          notes: sale.notes,
          totalAmount: sale.totalAmount,
          amountPaid: sale.amountPaid ?? (sale.paymentDone ? sale.totalAmount : "0"),
          cashAmount: cash,
          bankAmount: bank,
          header: {
            metalName: sale.metal?.name,
            metalCode: sale.metal?.code,
            purityLabel: sale.purity?.label,
            weightGrams: sale.weightGrams,
            ratePerGram: sale.ratePerGram,
            makingCharge: sale.makingCharge,
            totalAmount: sale.totalAmount,
          },
          items: (sale.items || []).map((item) => ({
            itemName: item.itemName,
            itemCode: item.itemCode,
            metalName: item.metal?.name || sale.metal?.name,
            metalCode: item.metal?.code || sale.metal?.code,
            purityLabel: item.purity?.label || sale.purity?.label,
            weightGrams: item.weightGrams,
            ratePerGram: item.ratePerGram,
            makingCharge: item.makingCharge,
            otherCharges: item.otherCharges,
            discountAmount: item.discountAmount,
            gstPct: item.gstPct,
            gstAmount: item.gstAmount,
            totalAmount: item.totalAmount,
          })),
        }),
      );
    });
  };


  const { dateFrom, dateTo } = useUrlDateRange();

  const filtered = sales.filter((s) => {
    const matchesSearch =
      s.invoiceNumber.toLowerCase().includes(search.toLowerCase()) ||
      s.buyerName.toLowerCase().includes(search.toLowerCase());

    const matchesStatus = statusFilter === "ALL" || s.status === statusFilter;
    const matchesMetal = metalFilter === "ALL"
      || s.metalId === metalFilter
      || (s.items || []).some((item) => item.metalId === metalFilter);
    const matchesDate = inDateRange(s.date, dateFrom, dateTo);

    return matchesSearch && matchesStatus && matchesMetal && matchesDate;
  });

  const summary = summarizePurchases(filtered);
  const totalWeight = filtered.reduce((sum, row) => {
    if (row.status === "CANCELLED") return sum;
    return sum.plus(row.weightGrams || 0);
  }, new Decimal(0));

  const togglePending = (sale: SaleRow) => {
    startTransition(async () => {
      const next = !sale.pendingInvoice;
      const res = await setSalePendingInvoiceAction(sale.id, next);
      if (!res.success) {
        setErrorMsg(res.error || "Could not update the pending invoice flag");
        return;
      }
      setSales((current) =>
        current.map((row) => (row.id === sale.id ? { ...row, pendingInvoice: next } : row))
      );
      setSelectedSale((current) =>
        current && current.id === sale.id ? { ...current, pendingInvoice: next } : current
      );
    });
  };

  const avgRate =
    totalWeight.greaterThan(0)
      ? new Decimal(summary.purchaseTotal).dividedBy(totalWeight).toFixed(2)
      : "0.00";

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{errorMsg}</span>
          <button
            onClick={() => setErrorMsg(null)}
            className="text-xs font-bold uppercase tracking-wider hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs" style={{ color: "#8b4513" }}>
          Record sales to customers. Draft → post to stock. Fix unfixed rates when agreed.
        </p>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/reports/making-changes"
            className="rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2 text-xs font-semibold text-[var(--brown)] hover:border-[var(--gs-primary)]"
          >
            Making Changes
          </Link>
          <button
            onClick={() => setShowNewModal(true)}
            className="btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            New Sale
          </button>
        </div>
      </div>

      <GsKpiGrid cols={5}>
        <GsKpiCard
          label="Items"
          value={summary.activeCount}
          sub={`${filtered.length} in filtered list`}
          icon={ShoppingBag}
          tone="gold"
        />
        <GsKpiCard
          label="Total outward wt"
          value={formatGrams(totalWeight.toFixed(4))}
          sub="Active sales only"
          icon={Scale}
          tone="brown"
        />
        <GsKpiCard
          label="Total value"
          value={formatCurrency(summary.purchaseTotal)}
          sub="Cancelled excluded"
          icon={IndianRupee}
          tone="gold"
        />
        <GsKpiCard
          label="Avg value / g"
          value={`${formatCurrency(avgRate)}/g`}
          sub="Total value ÷ total weight"
          icon={DollarSign}
          tone="warm"
        />
        <GsKpiCard
          label="Cash / Bank"
          value={formatCurrency(
            new Decimal(summary.cashTotal).plus(summary.bankTotal).toFixed(2)
          )}
          sub={
            <>
              Cash {summary.cashCount} · Bank {summary.bankCount}.{" "}
              <Link
                href="/reports/pending-invoices"
                className="font-semibold text-[var(--gs-primary)] hover:underline"
              >
                Pending invoices
              </Link>
            </>
          }
          icon={Landmark}
          tone="success"
        />
      </GsKpiGrid>

      <div className="flex flex-wrap items-center gap-2">
        <DateFilterBar className="shrink-0" />
        <div className="relative w-52 shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-[var(--brown-light)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-gold !w-full h-9 text-xs"
            style={{ paddingLeft: "2rem" }}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-gold !w-auto h-9 shrink-0 px-2.5 text-xs"
        >
          <option value="ALL">All ledger</option>
          <option value="DRAFT">Draft</option>
          <option value="POSTED">Posted</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <select
          value={metalFilter}
          onChange={(e) => setMetalFilter(e.target.value)}
          className="input-gold !w-auto h-9 shrink-0 px-2.5 text-xs"
        >
          <option value="ALL">All metals</option>
          {metals.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex items-center justify-between border-b border-[var(--gs-border)] px-4 py-3">
          <h2 className="text-sm font-bold text-[var(--brown)]">Sale register</h2>
          <span className="rounded-full bg-[var(--cream-dark)] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
            Showing {filtered.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full min-w-[60rem] text-left text-[11px]">
            <thead>
              <tr>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Date</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Invoice</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Customer</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Metal</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Wt</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Rate/g</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Making</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Total</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Mode</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Payment</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Delivery</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Ledger</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={12} className="p-8 text-center text-xs text-[var(--text-muted)]">
                    No sale transactions found. Add a sale to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => s.status !== "CANCELLED" && setSelectedSale(s)}
                    className={`border-t border-[var(--gs-border)] transition-colors ${
                      s.status === "CANCELLED"
                        ? "bg-red-500/5 opacity-60"
                        : "cursor-pointer hover:bg-[var(--cream)]/60"
                    }`}
                  >
                    <td className="whitespace-nowrap px-2 py-2 text-[var(--text-secondary)]">
                      {formatDate(s.date)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 font-mono text-[11px] font-bold text-[var(--gs-primary)]">
                      {s.invoiceNumber}
                    </td>
                    <td
                      className="max-w-[7.5rem] truncate px-2 py-2 font-semibold text-[var(--text-primary)]"
                      title={s.buyerName}
                    >
                      {s.buyerName}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      {s.items && s.items.length > 1 ? (
                        <span className="font-semibold text-[var(--text-primary)]" title={Array.from(new Set(s.items.map((item) => `${item.metal?.name || s.metal.name} · ${item.purity?.label || ""}`.trim()))).join(", ")}>
                          Multi · {s.items.length}
                        </span>
                      ) : (
                        <>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {s.metal.name}
                          </span>
                          <span className="text-[var(--text-muted)]"> · {s.purity.label}</span>
                        </>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-semibold text-amber-800">
                      {formatGrams(s.weightGrams)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[var(--text-secondary)]">
                      {s.rateStatus === "UNFIXED" ? (
                        <span className="inline-flex items-center justify-end gap-1">
                          <span className="font-semibold text-amber-600">
                            {parseFloat(s.ratePerGram) > 0 ? formatCurrency(s.ratePerGram) : "—"}
                          </span>
                          <span className="rounded bg-amber-500/10 px-1 py-px text-[9px] font-bold uppercase text-amber-600">
                            Unfix
                          </span>
                        </span>
                      ) : s.items && s.items.length > 1 ? (
                        <span>Multiple</span>
                      ) : (
                        formatCurrency(s.ratePerGram)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[var(--text-secondary)]">
                      {s.makingCharge != null && s.makingCharge !== "" ? formatCurrency(s.makingCharge) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-bold text-[var(--brown)]">
                      {s.rateStatus === "UNFIXED" && parseFloat(s.ratePerGram) === 0 ? (
                        <span className="text-[10px] font-semibold text-amber-600">Awaiting fix</span>
                      ) : (
                        formatCurrency(s.totalAmount)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      {/* Bank · Pending = bank transfer flagged as pending invoice */}
                      <span
                        className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          s.pendingInvoice && s.status !== "CANCELLED"
                            ? "bg-amber-500/15 text-amber-800"
                            : isBankPurchase(s.paymentMode)
                            ? "bg-[var(--brown)]/10 text-[var(--brown)]"
                            : s.paymentMode === "CASH"
                            ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                            : "bg-[var(--cream-dark)] text-[var(--text-secondary)]"
                        }`}
                        title={
                          s.pendingInvoice && s.status !== "CANCELLED"
                            ? "Bank invoice marked pending — appears on Pending Invoices report. Clear when settled."
                            : paymentOptionLabel(s.paymentMode)
                        }
                      >
                        {paymentOptionLabel(s.paymentMode)}
                        {s.pendingInvoice && s.status !== "CANCELLED" ? " · Pending" : ""}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      {s.status === "CANCELLED" ? (
                        <span className="text-[10px] font-bold text-red-600">Cancelled</span>
                      ) : (
                        (() => {
                          const status =
                            s.paymentStatus ||
                            paymentStatusFromAmounts(
                              s.totalAmount,
                              s.amountPaid || (s.paymentDone ? s.totalAmount : "0"),
                            );
                          return (
                            <span
                              className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                status === "PAID"
                                  ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                                  : status === "PARTIAL"
                                    ? "bg-amber-500/15 text-amber-800"
                                    : "bg-[var(--cream-dark)] text-[var(--text-muted)]"
                              }`}
                              title="Auto from cash + bank receipts vs invoice total"
                            >
                              {INVOICE_PAYMENT_STATUS_OPTIONS.find((o) => o.key === status)?.shortLabel ||
                                status}
                            </span>
                          );
                        })()
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2" onClick={(e) => e.stopPropagation()}>
                      {s.status === "CANCELLED" ? (
                        <span className="text-[10px] font-bold text-red-600">—</span>
                      ) : (
                        <select
                          value={deliveryStatusFromFlag(!!s.deliveryDone)}
                          disabled={isPending}
                          onChange={(e) => {
                            const next = e.target.value as InvoiceDeliveryStatus;
                            const wasDelivered = !!s.deliveryDone;
                            startTransition(async () => {
                              const res = await updateSaleAction({
                                id: s.id,
                                deliveryDone: next === "DELIVERED",
                              });
                              if (!res.success) {
                                setErrorMsg(res.error || "Failed to update delivery");
                                return;
                              }
                              const updated = {
                                ...s,
                                deliveryDone: next === "DELIVERED",
                              };
                              setSales((current) =>
                                current.map((row) => (row.id === s.id ? updated : row)),
                              );
                              if (next === "DELIVERED" && !wasDelivered) {
                                printSalesInvoice(updated);
                              }
                            });
                          }}
                          className="input-gold !w-auto min-w-0 py-1 pl-1.5 pr-1 text-[10px] font-semibold"
                        >
                          {INVOICE_DELIVERY_STATUS_OPTIONS.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.shortLabel}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          s.status === "POSTED"
                            ? "border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                            : s.status === "DRAFT"
                            ? "border border-amber-500/20 bg-amber-500/10 text-amber-600"
                            : "border border-red-500/20 bg-red-500/10 text-red-600"
                        }`}
                      >
                        {s.status === "POSTED" ? (
                          <CheckCircle className="h-3 w-3 shrink-0" />
                        ) : s.status === "DRAFT" ? (
                          <Clock className="h-3 w-3 shrink-0" />
                        ) : (
                          <XCircle className="h-3 w-3 shrink-0" />
                        )}
                        {s.status === "POSTED" ? "Posted" : s.status === "DRAFT" ? "Draft" : "Cancel"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center justify-end gap-0.5">
                        {s.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => printSalesInvoice(s)}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)] disabled:opacity-40"
                            title="Print sales invoice"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedSale(s)}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)]"
                          title="Edit sale"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {isBankPurchase(s.paymentMode) && s.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => togglePending(s)}
                            className="inline-flex h-6 shrink-0 items-center rounded-md border border-amber-500/30 px-1.5 text-[9px] font-bold text-amber-700 hover:bg-amber-500/10 disabled:opacity-40"
                            title={
                              s.pendingInvoice
                                ? "Clear pending invoice flag"
                                : "Mark as pending bank invoice"
                            }
                          >
                            {s.pendingInvoice ? "Clear" : "Pend"}
                          </button>
                        )}
                        {s.rateStatus === "UNFIXED" && s.status !== "CANCELLED" && (
                          <button
                            type="button"
                            onClick={() => setFixingSale(s)}
                            className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 text-[9px] font-bold text-amber-600 hover:bg-amber-500/20"
                            title="Fix rate"
                          >
                            <Pin className="h-3 w-3 shrink-0" />
                            Fix
                          </button>
                        )}
                        {s.status === "DRAFT" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              startTransition(async () => {
                                const res = await postSaleAction(s.id);
                                if (!res.success) setErrorMsg(res.error || "Failed to post sale");
                              });
                            }}
                            className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 px-1.5 text-[9px] font-bold text-[var(--brown)] hover:bg-[var(--gs-primary)]/20"
                            title="Post to ledger"
                          >
                            <Send className="h-3 w-3 shrink-0" />
                            Post
                          </button>
                        )}
                        {s.status === "POSTED" && isAdmin && (
                          <button
                            type="button"
                            onClick={() => setCancellingSale(s)}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-red-500/30 bg-red-500/10 text-red-500 hover:bg-red-500/20"
                            title="Cancel sale"
                          >
                            <Ban className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Sale Modal */}
      {showNewModal && (
        <NewSaleModal
          key={paramRateBlockId || "new-sale"}
          metals={metals}
          buyers={buyers}
          parties={parties}
          bankAccounts={bankAccounts}
          denominations={denominations}
          sales={sales}
          bookings={bookings}
          prefillRateBlock={
            paramRateBlockId
              ? {
                  rateBlockId: paramRateBlockId,
                  counterpartyId: paramCounterpartyId || undefined,
                  weight: paramWeight || undefined,
                  rate: paramRate || undefined,
                }
              : undefined
          }
          onClose={() => setShowNewModal(false)}
          onError={(msg) => setErrorMsg(msg)}
          onPostedInvoice={(bill) => {
            setPrintInvoice(bill);
            router.refresh();
          }}
        />
      )}

      {printInvoice && (
        <InvoicePrintDialog
          open
          bill={printInvoice}
          autoPrint
          onClose={() => setPrintInvoice(null)}
        />
      )}

      {/* Full edit modal (same path as purchase) */}
      {selectedSale && (
        <EditSaleModal
          sale={selectedSale}
          metals={metals}
          buyers={buyers}
          parties={parties}
          bankAccounts={bankAccounts}
          isAdmin={isAdmin}
          onClose={() => setSelectedSale(null)}
          onError={(msg) => setErrorMsg(msg)}
          onSaved={(updated) => {
            setSales((current) =>
              current.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)),
            );
            setSelectedSale(null);
            printSalesInvoice(updated);
            router.refresh();
          }}
          onFixRate={() => {
            setFixingSale(selectedSale);
            setSelectedSale(null);
          }}
        />
      )}

      {/* Cancel Reason Modal */}
      {cancellingSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-primary)] rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-red-500 flex items-center gap-2">
              <Ban className="w-4 h-4" />
              <span>Cancel Sale {cancellingSale.invoiceNumber}</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              This action will return the physical stock (+{formatGrams(cancellingSale.weightGrams)})
              by creating an immutable SALE_CANCEL movement in the ledger.
            </p>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Reason for Cancellation
              </label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full p-2.5 text-xs rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCancellingSale(null);
                  setCancelReason("");
                }}
                className="px-4 py-2 text-xs rounded-xl border border-[var(--border-primary)] font-semibold text-[var(--text-secondary)]"
              >
                Go Back
              </button>
              <button
                type="button"
                disabled={!cancelReason.trim() || isPending}
                onClick={() => {
                  startTransition(async () => {
                    const res = await cancelSaleAction({
                      id: cancellingSale.id,
                      reason: cancelReason,
                    });
                    if (res.success) {
                      setCancellingSale(null);
                      setCancelReason("");
                    } else {
                      setErrorMsg(res.error || "Failed to cancel sale");
                    }
                  });
                }}
                className="px-4 py-2 text-xs rounded-xl bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50 flex items-center gap-2"
              >
                {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fix Rate Modal */}
      {fixingSale && (
        <FixSaleRateModal
          item={fixingSale}
          onClose={() => setFixingSale(null)}
          onSuccess={() => {
            setFixingSale(null);
          }}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// New Sale Modal with Real-Time Stock Validation
// ---------------------------------------------------------------------------

function NewSaleModal({
  metals,
  buyers,
  parties,
  bankAccounts,
  denominations,
  sales,
  bookings,
  prefillRateBlock,
  onClose,
  onError,
  onPostedInvoice,
}: {
  metals: SalesClientProps["metals"];
  buyers: SalesClientProps["buyers"];
  parties: SalesClientProps["parties"];
  bankAccounts: SalesClientProps["bankAccounts"];
  denominations: DenominationOption[];
  sales: SaleRow[];
  bookings: SaleBookingRow[];
  prefillRateBlock?: {
    rateBlockId: string;
    counterpartyId?: string;
    weight?: string;
    rate?: string;
  };
  onClose: () => void;
  onError: (msg: string) => void;
  onPostedInvoice?: (bill: TaxInvoiceBillData) => void;
}) {
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const {
    value: invoiceNumber,
    setValue: setInvoiceNumber,
  } = useSuggestedVoucher(VOUCHER_PREFIX.SALE, date);

  // Buyer / party selection (shared counterpartyId)
  const allParties = [...buyers, ...parties];
  const prefillBuyer =
    allParties.find((b) => b.id === prefillRateBlock?.counterpartyId) ||
    buyers.find((b) => b.id === prefillRateBlock?.counterpartyId);
  const [selectedBuyerId, setSelectedBuyerId] = useState<string>(
    prefillRateBlock?.counterpartyId || ""
  );
  const [buyerName, setBuyerName] = useState(prefillBuyer?.name || "");
  const [buyerContact, setBuyerContact] = useState(prefillBuyer?.phone || "");

  // Metal & purity (Gold Shop lists: gold 24/22/18K… · silver 999/92.5 · Custom)
  const [metalId, setMetalId] = useState(metals[0]?.id || "");
  const selectedMetal = metals.find((m) => m.id === metalId) || metals[0];
  const [metalPurities, setMetalPurities] = useState<PurityRow[]>(
    () => selectedMetal?.purities.filter((p) => p.isActive) || [],
  );
  const [purityId, setPurityId] = useState(
    () => defaultPurityId(metalPurities, selectedMetal?.code),
  );

  useEffect(() => {
    const next = selectedMetal?.purities.filter((p) => p.isActive) || [];
    setMetalPurities(next);
    setPurityId((prev) =>
      next.some((p) => p.id === prev) ? prev : defaultPurityId(next, selectedMetal?.code),
    );
  }, [metalId, selectedMetal]);

  // Available stock tracking
  const [availableStockGrams, setAvailableStockGrams] = useState<string>("0.0000");
  const [checkingStock, setCheckingStock] = useState<boolean>(false);

  // Weight & rate
  const [rateType, setRateType] = useState<"FIXED" | "UNFIXED">("FIXED");
  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [denominationId, setDenominationId] = useState("");
  const [weightGrams, setWeightGrams] = useState("");
  const [ratePerGram, setRatePerGram] = useState("");
  const [deliveryStatus, setDeliveryStatus] = useState<InvoiceDeliveryStatus>("PENDING");
  const [cashAmount, setCashAmount] = useState("");
  const [bankAmount, setBankAmount] = useState("");
  const [bankAccountId, setBankAccountId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [bankAccountError, setBankAccountError] = useState<string | null>(null);
  const [makingCharge, setMakingCharge] = useState("");
  const [bookingRate, setBookingRate] = useState(prefillRateBlock?.rate || "");
  const [origin, setOrigin] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [otherCharges, setOtherCharges] = useState("");
  const [gstPct, setGstPct] = useState("");
  const [gstAmount, setGstAmount] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("pc");
  const [calculatedWeight, setCalculatedWeight] = useState("");
  const [tdsAmount, setTdsAmount] = useState("");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [lines, setLines] = useState<DraftLine[]>(() => {
    if (!prefillRateBlock?.weight && !prefillRateBlock?.rate) return [];
    const metal = metals[0];
    const purity = metal?.purities.find((entry) => entry.isActive);
    if (!metal || !purity) return [];
    return [{
      itemCode: metal.code,
      itemName: `${metal.name} ${purity.label}`.trim(),
      denominationId: "",
      metalId: metal.id,
      purityId: purity.id,
      weightGrams: prefillRateBlock.weight || "",
      ratePerGram: prefillRateBlock.rate || "",
      makingCharge: "",
      bookingRatePerGram: prefillRateBlock.rate || "",
      origin: "",
      discountAmount: "",
      otherCharges: "",
      gstPct: "",
      gstAmount: "",
      quantity: "",
      unit: "pc",
      calculatedWeight: "",
      tdsAmount: "",
    }];
  });
  const [partyPosition, setPartyPosition] = useState<{
    gold: string;
    silver: string;
    cash: string;
  } | null>(null);
  const [notes, setNotes] = useState(
    prefillRateBlock ? `Fulfilled from Rate Booking ${prefillRateBlock.rateBlockId}` : ""
  );

  const [loading, setLoading] = useState(false);

  // Fetch available stock whenever metalId or purityId changes
  useEffect(() => {
    if (!metalId || !purityId) return;
    let isCurrent = true;

    async function fetchStock() {
      setCheckingStock(true);
      const res = await getAvailableStockAction(metalId, purityId);
      if (isCurrent) {
        setCheckingStock(false);
        if (res.success && res.availableGrams) {
          setAvailableStockGrams(res.availableGrams);
        } else {
          setAvailableStockGrams("0.0000");
        }
      }
    }

    void fetchStock();

    return () => {
      isCurrent = false;
    };
  }, [metalId, purityId]);

  useEffect(() => {
    if (!selectedBuyerId) {
      setPartyPosition(null);
      return;
    }
    let current = true;
    void getPartyDualBalanceAction(selectedBuyerId).then((res) => {
      if (!current) return;
      if (!res.success || !res.data) {
        setPartyPosition(null);
        return;
      }
      const balances = res.data.metalBalances || [];
      const sumFor = (code: string) =>
        balances
          .filter((row) => String(row.metalCode || "").toUpperCase() === code)
          .reduce((sum, row) => sum.plus(row.netWeightGrams || 0), new Decimal(0));
      setPartyPosition({
        gold: sumFor("GOLD").toFixed(4),
        silver: sumFor("SILVER").toFixed(4),
        cash: new Decimal(res.data.cashOutstanding?.netOutstanding || 0).toFixed(2),
      });
    });
    return () => {
      current = false;
    };
  }, [selectedBuyerId]);

  // When metal changes, reset purity to Gold Shop default (22K / 92.5)
  const handleMetalChange = (newMetalId: string) => {
    setMetalId(newMetalId);
    const m = metals.find((x) => x.id === newMetalId);
    const p = m?.purities.filter((x) => x.isActive) || [];
    setMetalPurities(p);
    setPurityId(defaultPurityId(p, m?.code));
  };

  const handleBuyerSelect = (
    id: string,
    row?: { name: string; phone?: string | null },
  ) => {
    setSelectedBuyerId(id);
    if (id) {
      const b = row || allParties.find((x) => x.id === id);
      if (b) {
        setBuyerName(b.name);
        setBuyerContact(b.phone || "");
      }
    } else {
      setBuyerName("");
      setBuyerContact("");
    }
  };

  const weightNum = parseFloat(weightGrams) || 0;
  const rateNum = parseFloat(ratePerGram) || 0;
  const availableNum = parseFloat(availableStockGrams) || 0;
  const isInsufficient = weightNum > availableNum;
  const selectedPurity = metalPurities.find((p) => p.id === purityId);

  const editorLine = (): DraftLine => ({
    itemCode: itemCode.trim() || selectedMetal?.code || "",
    itemName: itemName.trim() || `${selectedMetal?.name || ""} ${selectedPurity?.label || ""}`.trim(),
    denominationId,
    metalId,
    purityId,
    weightGrams,
    ratePerGram,
    makingCharge,
    bookingRatePerGram: bookingRate,
    origin,
    discountAmount,
    otherCharges,
    gstPct,
    gstAmount,
    quantity,
    unit,
    calculatedWeight,
    tdsAmount,
  });

  const applyDenomination = (id: string) => {
    setDenominationId(id);
    if (!id) return;
    const denom = denominations.find((d) => d.id === id);
    if (!denom) return;
    setMetalId(denom.metalId);
    const metal = metals.find((m) => m.id === denom.metalId);
    if (metal) setMetalPurities(metal.purities.filter((p) => p.isActive));
    setPurityId(denom.purityId);
    setWeightGrams(String(denom.weightGrams));
    setItemName(denom.name);
    setItemCode(`${denom.type === "COIN" ? "COIN" : "BAR"}-${denom.weightGrams}g`);
    if (parseFloat(denom.premiumAmount) > 0) {
      setMakingCharge(String(denom.premiumAmount));
    }
    setQuantity((q) => q || "1");
  };

  const lineAmount = (line: DraftLine) =>
    calculateSaleLineBilling({
      weightGrams: line.weightGrams,
      ratePerGram: line.ratePerGram,
      makingCharge: line.makingCharge,
      otherCharges: line.otherCharges,
      discountAmount: line.discountAmount,
      gstPct: line.gstPct,
      gstAmount: line.gstAmount.trim() === "" ? undefined : line.gstAmount,
    }).lineTotal;

  const committedLines = lines;
  const summaryLines = committedLines.length > 0 ? committedLines : (weightNum > 0 ? [editorLine()] : []);
  const bill = calculateSaleBill(summaryLines);
  const totalWeight = summaryLines.reduce((sum, line) => sum.plus(line.weightGrams || 0), new Decimal(0));
  const totalAmount = bill.grandTotal;
  const totalMaking = bill.makingCharge;
  const totalOther = bill.otherCharges;
  const totalDiscount = bill.discountAmount;
  const metalAmount = bill.metalAmount;
  const previewTotal = totalAmount.toFixed(2);

  const previousMaking = sales
    .filter((sale) => selectedBuyerId && sale.counterpartyId === selectedBuyerId && sale.status !== "CANCELLED")
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .flatMap((sale) => {
      const rows = sale.items && sale.items.length > 0 ? sale.items : [null];
      return rows.map((item) => ({ sale, item }));
    });
  const partyBookings = bookings.filter((booking) => selectedBuyerId && booking.counterpartyId === selectedBuyerId);

  const resetEditor = () => {
    setItemCode("");
    setItemName("");
    setDenominationId("");
    setWeightGrams("");
    setRatePerGram("");
    setMakingCharge("");
    setBookingRate("");
    setOrigin("");
    setDiscountAmount("");
    setOtherCharges("");
    setGstPct("");
    setGstAmount("");
    setQuantity("");
    setUnit("pc");
    setCalculatedWeight("");
    setTdsAmount("");
    setEditingIndex(null);
  };

  const showModalError = (msg: string, bankErr?: string) => {
    setFormError(msg);
    setBankAccountError(bankErr || null);
  };

  const rememberLine = () => {
    if (!purityId) {
      showModalError("Please select an active purity");
      return;
    }
    if (weightNum <= 0) {
      showModalError("Weight must be greater than 0");
      return;
    }
    if (rateType === "FIXED" && rateNum <= 0) {
      showModalError("Shop rate must be greater than 0 for a fixed sale");
      return;
    }
    if (rateType === "UNFIXED" && (editingIndex == null ? lines.length >= 1 : lines.length > 1)) {
      showModalError("An unfixed sale can contain one item.");
      return;
    }
    const next = editorLine();
    setLines((current) => {
      if (editingIndex == null) return [...current, next];
      return current.map((line, index) => (index === editingIndex ? next : line));
    });
    resetEditor();
  };

  const handleSave = async (postImmediately: boolean) => {
    setFormError(null);
    setBankAccountError(null);
    if (!selectedBuyerId || !buyerName.trim()) {
      showModalError("Please select a party or customer");
      return;
    }
    const source = lines.length > 0 ? lines : (weightNum > 0 ? [editorLine()] : []);
    if (source.length === 0) {
      showModalError("Add at least one item");
      return;
    }
    if (rateType === "UNFIXED" && source.length > 1) {
      showModalError("An unfixed sale can contain one item.");
      return;
    }
    for (const line of source) {
      if (!line.purityId || parseFloat(line.weightGrams) <= 0) {
        showModalError("Each item needs a purity and a weight greater than 0");
        return;
      }
      if (rateType === "FIXED" && parseFloat(line.ratePerGram) <= 0) {
        showModalError("Each fixed item needs a shop rate greater than 0");
        return;
      }
    }

    if (postImmediately && deliveryStatus === "DELIVERED") {
      const buckets = new Map<string, { metalId: string; purityId: string; weight: Decimal; label: string }>();
      for (const line of source) {
        const metal = metals.find((entry) => entry.id === line.metalId);
        const purity = metal?.purities.find((entry) => entry.id === line.purityId);
        const key = `${line.metalId}|${line.purityId}`;
        const current = buckets.get(key) || {
          metalId: line.metalId,
          purityId: line.purityId,
          weight: new Decimal(0),
          label: `${metal?.name || "Metal"} ${purity?.label || ""}`.trim(),
        };
        current.weight = current.weight.plus(line.weightGrams || 0);
        buckets.set(key, current);
      }
      for (const bucket of buckets.values()) {
        const stock = await getAvailableStockAction(bucket.metalId, bucket.purityId);
        const available = new Decimal(stock.success && stock.availableGrams ? stock.availableGrams : 0);
        if (bucket.weight.greaterThan(available)) {
          showModalError(
            `Cannot post sale: ${bucket.label} weight (${bucket.weight.toFixed(4)}g) exceeds available stock (${available.toFixed(4)}g).`,
          );
          return;
        }
      }
    }

    const settlement = calculateCashBankSettlement({
      invoiceTotal: previewTotal,
      cashAmount: postImmediately ? cashAmount : "0",
      bankAmount: postImmediately ? bankAmount : "0",
    });
    if (postImmediately && settlement.bank.gt(0) && !bankAccountId) {
      showModalError(
        "Select a bank account for the bank receipt leg",
        "Select a bank account for the bank receipt leg",
      );
      return;
    }

    setLoading(true);
    const payload = {
      invoiceNumber: invoiceNumber.trim(),
      date: new Date(date),
      buyerName: buyerName.trim(),
      buyerContact: buyerContact.trim() || undefined,
      counterpartyId: selectedBuyerId || undefined,
      rateType,
      paymentMode: settlement.paymentMode,
      notes: notes.trim() || undefined,
      deliveryDone: deliveryStatus === "DELIVERED",
      paymentStatus: postImmediately ? settlement.paymentStatus : "PENDING",
      cashAmount: postImmediately && settlement.cash.gt(0) ? settlement.cash.toFixed(2) : undefined,
      bankAmount: postImmediately && settlement.bank.gt(0) ? settlement.bank.toFixed(2) : undefined,
      bankAccountId: postImmediately && bankAccountId ? bankAccountId : undefined,
      items: source.map((line) => ({
        itemCode: line.itemCode || undefined,
        itemName: line.itemName || undefined,
        denominationId: line.denominationId || undefined,
        metalId: line.metalId,
        purityId: line.purityId,
        weightGrams: line.weightGrams,
        ratePerGram: parseFloat(line.ratePerGram) > 0 ? line.ratePerGram : "0",
        makingCharge: line.makingCharge.trim() || undefined,
        bookingRatePerGram: line.bookingRatePerGram.trim() || undefined,
        origin: line.origin.trim() || undefined,
        discountAmount: line.discountAmount.trim() || undefined,
        otherCharges: line.otherCharges.trim() || undefined,
        gstPct: line.gstPct.trim() || undefined,
        gstAmount: line.gstAmount.trim() || undefined,
        quantity: line.quantity.trim() || undefined,
        unit: line.unit.trim() || undefined,
        calculatedWeight: line.calculatedWeight.trim() || undefined,
        tdsAmount: line.tdsAmount.trim() || undefined,
      })),
    };

    const res = postImmediately
      ? await createAndPostSaleAction(payload)
      : await createSaleDraftAction(payload);

    setLoading(false);
    if (res.success) {
      if (prefillRateBlock?.rateBlockId && res.data?.id) {
        await fulfillRateBlockAction(prefillRateBlock.rateBlockId, res.data.id);
      }
      const invNo = String(
        (res.data as { invoiceNumber?: string }).invoiceNumber ||
          invoiceNumber.trim() ||
          "SALE",
      );
      onClose();
      onPostedInvoice?.(
        mapSaleToTaxInvoice({
          invoiceNumber: invNo,
          date,
          buyerName: buyerName.trim() || "—",
          buyerContact: buyerContact.trim() || null,
          paymentMode: settlement.paymentMode,
          notes: notes.trim() || null,
          totalAmount: totalAmount.toFixed(2),
          amountPaid: settlement.totalPaid.toFixed(2),
          cashAmount: settlement.cash.toFixed(2),
          bankAmount: settlement.bank.toFixed(2),
          header: {
            metalName: metals.find((m) => m.id === summaryLines[0]?.metalId)?.name,
            metalCode: metals.find((m) => m.id === summaryLines[0]?.metalId)?.code,
            purityLabel: metals
              .find((m) => m.id === summaryLines[0]?.metalId)
              ?.purities.find((p) => p.id === summaryLines[0]?.purityId)?.label,
            weightGrams: totalWeight.toFixed(4),
            ratePerGram: summaryLines[0]?.ratePerGram,
            makingCharge: summaryLines[0]?.makingCharge,
            totalAmount: totalAmount.toFixed(2),
          },
          items: summaryLines.map((line) => {
            const metal = metals.find((m) => m.id === line.metalId);
            const purity = metal?.purities.find((p) => p.id === line.purityId);
            return {
              itemName: line.itemName,
              itemCode: line.itemCode,
              metalName: metal?.name,
              metalCode: metal?.code,
              purityLabel: purity?.label,
              weightGrams: line.weightGrams,
              ratePerGram: line.ratePerGram,
              makingCharge: line.makingCharge,
              otherCharges: line.otherCharges,
              discountAmount: line.discountAmount,
              gstPct: line.gstPct,
              gstAmount: line.gstAmount,
              quantity: line.quantity || "1",
            };
          }),
        }),
      );
    } else {
      showModalError(res.error || "Failed to create sale");
    }
  };

  const field = "input-gold !h-8 !py-1.5 !px-2.5 text-xs";
  const lbl = "mb-0.5 block text-[10px] font-bold uppercase tracking-wide";
  const lblColor = { color: "#8b4513" } as const;
  const resultingCash = partyPosition
    ? new Decimal(partyPosition.cash).plus(totalAmount).toFixed(2)
    : null;

  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="flex max-h-[min(95vh,calc(100dvh-2rem))] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] shadow-2xl">
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-[var(--text-primary)]">New Sale</h3>
            <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
              Record metal sold to a customer
            </p>
          </div>
          <span className="shrink-0 rounded bg-[var(--gs-primary)]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--gs-primary)]">
            {invoiceNumber}
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3 text-xs">
          {formError && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
              <span>{formError}</span>
              <button
                type="button"
                onClick={() => setFormError(null)}
                className="shrink-0 text-[10px] font-bold uppercase tracking-wider hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}
        {prefillRateBlock && (
          <div className="flex items-center justify-between rounded-lg border border-[var(--gs-primary)]/25 bg-[var(--gs-primary)]/10 px-2.5 py-1.5 text-[11px] text-[var(--brown)]">
            <span className="font-semibold">Fulfilling rate booking</span>
            <span className="font-mono">
              ₹{prefillRateBlock.rate}/g · {prefillRateBlock.weight}g
            </span>
          </div>
        )}

          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Invoice</label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className={`${field} font-mono`}
              />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Sale date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={field}
              />
            </div>
          </div>

          <PartyCustomerSelectRow
            customers={buyers}
            parties={parties}
            value={selectedBuyerId}
            onChange={handleBuyerSelect}
            required
            returnTo="/sales"
            fieldClassName={field}
            labelClassName={lbl}
            labelStyle={lblColor}
          />

          <section
            className="space-y-1.5 rounded-xl border p-2.5"
            style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[10px] font-bold uppercase" style={{ color: "#9a7209" }}>
                Previous item-wise making
              </h4>
              <Link href="/reports/making-changes" className="text-[10px] font-semibold text-[var(--gs-primary)] hover:underline">
                Making changes
              </Link>
            </div>
            {previousMaking.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">
                {selectedBuyerId
                  ? "This customer has no earlier sales."
                  : "Select a saved customer to see their earlier item-wise making details."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="text-[var(--text-muted)] uppercase">
                    <tr>
                      <th className="py-1 pr-2">Date</th>
                      <th className="py-1 pr-2">Invoice</th>
                      <th className="py-1 pr-2">Metal</th>
                      <th className="py-1 pr-2">Touch</th>
                      <th className="py-1 pr-2 text-right">Shop rate</th>
                      <th className="py-1 pr-2 text-right">Making</th>
                      <th className="py-1 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previousMaking.map(({ sale, item }) => (
                      <tr key={item?.id || sale.id} className="border-t border-[var(--border-primary)]">
                        <td className="py-1.5 pr-2">{formatDate(sale.date)}</td>
                        <td className="py-1.5 pr-2 font-mono">{sale.invoiceNumber}</td>
                        <td className="py-1.5 pr-2">{item?.metal?.name || sale.metal.name} · {item?.purity?.label || sale.purity.label}</td>
                        <td className="py-1.5 pr-2">{Number(item?.purity?.fineness || sale.purity.fineness).toFixed(4)}</td>
                        <td className="py-1.5 pr-2 text-right font-mono">{formatCurrency(item?.ratePerGram || sale.ratePerGram)}</td>
                        <td className="py-1.5 pr-2 text-right font-mono">{(item ? item.makingCharge : sale.makingCharge) ? formatCurrency((item ? item.makingCharge : sale.makingCharge) || 0) : "—"}</td>
                        <td className="py-1.5 text-right font-mono">{formatCurrency(item?.totalAmount || sale.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section
            className="space-y-1.5 rounded-xl border p-2.5"
            style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[10px] font-bold uppercase" style={{ color: "#9a7209" }}>
                Item details
              </h4>
              <span className="text-[10px] text-[var(--text-muted)]">{lines.length} item{lines.length === 1 ? "" : "s"}</span>
            </div>
            {lines.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">
                Add a row for each metal line. Saving with the row still in the editor keeps a one-item invoice.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="text-[var(--text-muted)] uppercase">
                    <tr>
                      <th className="py-1 pr-2">Item</th>
                      <th className="py-1 pr-2">Metal</th>
                      <th className="py-1 pr-2">Touch</th>
                      <th className="py-1 pr-2 text-right">Weight</th>
                      <th className="py-1 pr-2 text-right">Booking</th>
                      <th className="py-1 pr-2 text-right">Shop rate</th>
                      <th className="py-1 pr-2 text-right">Making</th>
                      <th className="py-1 pr-2 text-right">Discount</th>
                      <th className="py-1 pr-2 text-right">Charges</th>
                      <th className="py-1 pr-2 text-right">Final amount</th>
                      <th className="py-1 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line, index) => {
                      const metal = metals.find((entry) => entry.id === line.metalId);
                      const purity = metal?.purities.find((entry) => entry.id === line.purityId);
                      return (
                        <tr key={`${line.metalId}-${line.purityId}-${index}`} className="border-t border-[var(--border-primary)]">
                          <td className="py-1.5 pr-2">
                            <div className="font-semibold text-[var(--text-primary)]">
                              {line.itemName || "—"}
                            </div>
                            {line.itemCode ? (
                              <div className="font-mono text-[10px] text-[var(--text-muted)]">
                                {line.itemCode}
                              </div>
                            ) : null}
                          </td>
                          <td className="py-1.5 pr-2">{metal?.name} · {purity?.label}{line.origin ? ` · ${line.origin}` : ""}</td>
                          <td className="py-1.5 pr-2 font-mono">{purity ? Number(purity.fineness).toFixed(4) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{formatGrams(line.weightGrams)}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{line.bookingRatePerGram ? formatCurrency(line.bookingRatePerGram) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{parseFloat(line.ratePerGram) > 0 ? formatCurrency(line.ratePerGram) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{line.makingCharge ? formatCurrency(line.makingCharge) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{line.discountAmount ? formatCurrency(line.discountAmount) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{line.otherCharges ? formatCurrency(line.otherCharges) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{formatCurrency(lineAmount(line).toFixed(2))}</td>
                          <td className="py-1.5 text-right whitespace-nowrap">
                            <button type="button" className="mr-2 font-semibold text-[var(--gs-primary)]" onClick={() => {
                              setEditingIndex(index);
                              setMetalId(line.metalId);
                              const chosen = metals.find((entry) => entry.id === line.metalId);
                              setPurityId(line.purityId || chosen?.purities.find((entry) => entry.isActive)?.id || "");
                              setItemCode(line.itemCode);
                              setItemName(line.itemName);
                              setDenominationId(line.denominationId || "");
                              setWeightGrams(line.weightGrams);
                              setRatePerGram(line.ratePerGram);
                              setMakingCharge(line.makingCharge);
                              setBookingRate(line.bookingRatePerGram);
                              setOrigin(line.origin);
                              setDiscountAmount(line.discountAmount);
                              setOtherCharges(line.otherCharges);
                              setGstPct(line.gstPct);
                              setGstAmount(line.gstAmount);
                              setQuantity(line.quantity);
                              setUnit(line.unit || "pc");
                              setCalculatedWeight(line.calculatedWeight);
                              setTdsAmount(line.tdsAmount);
                            }}>Edit</button>
                            <button type="button" className="font-semibold text-red-500" onClick={() => {
                              setLines((current) => current.filter((_, lineIndex) => lineIndex !== index));
                              setEditingIndex(null);
                            }}>Remove</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div className="min-w-0 sm:col-span-3">
              <label className={lbl} style={lblColor}>Denomination (coin / bar)</label>
              <select
                value={denominationId}
                onChange={(e) => applyDenomination(e.target.value)}
                className={field}
              >
                <option value="">Custom weight (no denomination)</option>
                {denominations
                  .filter((d) => !metalId || d.metalId === metalId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.type} · {d.name} · {formatGrams(d.weightGrams)}
                      {parseFloat(d.premiumAmount) > 0
                        ? ` · +${formatCurrency(d.premiumAmount)}`
                        : ""}
                    </option>
                  ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Item code</label>
              <input
                type="text"
                value={itemCode}
                onChange={(e) => setItemCode(e.target.value)}
                className={field}
              />
            </div>
            <div className="min-w-0 sm:col-span-2">
              <label className={lbl} style={lblColor}>Item name</label>
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                className={field}
              />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Metal</label>
              <select
                value={metalId}
                onChange={(e) => {
                  handleMetalChange(e.target.value);
                  setDenominationId("");
                }}
                className={field}
              >
                {metals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Purity</label>
              <MetalPurityField
                metalId={metalId}
                metalCode={selectedMetal?.code}
                purities={metalPurities}
                value={purityId}
                onChange={(id) => {
                  setPurityId(id);
                  setDenominationId("");
                }}
                onPuritiesChange={setMetalPurities}
                className={field}
                required
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-blue-500/20 bg-blue-500/10 px-2.5 py-1.5">
            <div className="flex items-center gap-1.5 text-[11px]">
              <Scale className="h-3.5 w-3.5 text-blue-500" />
              <span className="font-semibold text-[var(--text-secondary)]">
                Stock · {selectedMetal?.name} {metalPurities.find((p) => p.id === purityId)?.label}
              </span>
            </div>
            <div className="font-mono text-[11px] font-bold text-blue-600">
              {checkingStock ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                formatGrams(availableStockGrams)
              )}
            </div>
          </div>

          <div className="min-w-0">
            <label className={lbl} style={lblColor}>Rate agreement</label>
            <div className="flex w-full items-center gap-1 rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] p-0.5">
              <button
                type="button"
                onClick={() => setRateType("FIXED")}
                className={`flex-1 rounded-md py-1.5 text-[11px] font-bold transition ${
                  rateType === "FIXED"
                    ? "bg-[var(--gs-primary)] text-white"
                    : "text-[var(--brown)] hover:bg-white/60"
                }`}
              >
                Fixed
              </button>
              <button
                type="button"
                onClick={() => setRateType("UNFIXED")}
                className={`flex-1 rounded-md py-1.5 text-[11px] font-bold transition ${
                  rateType === "UNFIXED"
                    ? "bg-amber-500 text-white"
                    : "text-[var(--brown)] hover:bg-white/60"
                }`}
              >
                Unfixed
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Weight (g)</label>
              <input
                type="text"
                value={weightGrams}
                onChange={(e) => setWeightGrams(e.target.value)}
                className={`${field} font-mono ${
                  isInsufficient
                    ? "border-red-500 text-red-500"
                    : "border-amber-300 bg-amber-50 text-amber-800"
                }`}
              />
              {isInsufficient && (
                <p className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-red-500">
                  <AlertTriangle className="h-3 w-3" />
                  Exceeds stock
                </p>
              )}
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>
                {rateType === "FIXED" ? "Rate / g" : "Prov. rate / g"}
              </label>
              <input
                type="text"
                value={ratePerGram}
                onChange={(e) => setRatePerGram(e.target.value)}
                className={`${field} font-mono`}
              />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Making / premium (₹)</label>
              <input
                type="text"
                value={makingCharge}
                onChange={(e) => setMakingCharge(e.target.value)}
                className={`${field} font-mono`}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Booking / g</label>
              <input type="text" value={bookingRate} onChange={(e) => setBookingRate(e.target.value)} className={`${field} font-mono`} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Origin</label>
              <input type="text" value={origin} onChange={(e) => setOrigin(e.target.value)} className={field} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Discount (₹)</label>
              <input type="text" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} className={`${field} font-mono`} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Other (₹)</label>
              <input type="text" value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} className={`${field} font-mono`} />
            </div>
          </div>
          <GstFields
            gstPct={gstPct}
            gstAmount={gstAmount}
            taxable={calculateSaleLineBilling({
              weightGrams,
              ratePerGram,
              makingCharge,
              otherCharges,
              discountAmount,
              gstPct: "0",
              gstAmount: "0",
            }).subtotal}
            onPctChange={(pct, computed) => {
              setGstPct(pct);
              setGstAmount(computed);
            }}
            onAmountChange={setGstAmount}
          />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Qty</label>
              <input type="text" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={`${field} font-mono`} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Unit</label>
              <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} className={field} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Calc. wt (g)</label>
              <input type="text" value={calculatedWeight} onChange={(e) => setCalculatedWeight(e.target.value)} className={`${field} font-mono`} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>TDS (₹)</label>
              <input type="text" value={tdsAmount} onChange={(e) => setTdsAmount(e.target.value)} className={`${field} font-mono`} />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={rememberLine}
              className="rounded-lg border border-[var(--gs-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--gs-primary)] hover:bg-[var(--gs-primary)]/10"
            >
              {editingIndex == null ? "Add item" : "Update item"}
            </button>
          </div>

          {rateType === "UNFIXED" && totalAmount.lte(0) ? (
            <div className="flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2">
              <span className="text-[11px] font-semibold text-amber-800">Provisional total</span>
              <span className="font-mono text-xs font-bold text-amber-800">Awaiting fix</span>
            </div>
          ) : (
            <BillBreakupPanel
              title={rateType === "FIXED" ? "Sale total" : "Provisional total"}
              metalAmount={metalAmount}
              makingCharge={totalMaking}
              otherCharges={totalOther}
              discountAmount={totalDiscount}
              subtotal={bill.subtotal}
              gstPct={bill.gstPct}
              gstAmount={bill.gstAmount}
              grandTotal={bill.grandTotal}
            />
          )}

          <div className="grid grid-cols-2 gap-1.5 text-[10px] sm:grid-cols-2">
            <div className="rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-1">
              <span className="block text-[var(--brown-light)]">Weight</span>
              <span className="font-mono font-bold">{formatGrams(totalWeight.toFixed(4))}</span>
            </div>
            <div className="rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-1">
              <span className="block text-[var(--brown-light)]">Touch</span>
              <span className="font-mono">{selectedPurity ? Number(selectedPurity.fineness).toFixed(4) : "—"}</span>
            </div>
          </div>

          <div
            className="rounded-xl border p-2.5"
            style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
          >
            <h4 className="mb-1.5 text-[10px] font-bold uppercase" style={{ color: "#9a7209" }}>
              Outstanding
            </h4>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <div className="min-w-0 rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-1">
                <p className="text-[9px] font-bold uppercase text-[var(--brown-light)]">Gold JAMA</p>
                <p className="truncate font-mono text-[11px] font-bold">
                  {partyPosition ? formatGrams(partyPosition.gold) : "—"}
                </p>
              </div>
              <div className="min-w-0 rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-1">
                <p className="text-[9px] font-bold uppercase text-[var(--brown-light)]">Silver JAMA</p>
                <p className="truncate font-mono text-[11px] font-bold">
                  {partyPosition ? formatGrams(partyPosition.silver) : "—"}
                </p>
              </div>
              <div className="min-w-0 rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-1">
                <p className="text-[9px] font-bold uppercase text-[var(--brown-light)]">Previous</p>
                <p className="truncate font-mono text-[11px] font-bold">
                  {partyPosition ? formatCurrency(partyPosition.cash) : "—"}
                </p>
                {partyPosition && (
                  <p className="truncate text-[9px] text-[var(--text-muted)]">{outstandingMeaning(partyPosition.cash)}</p>
                )}
              </div>
              <div className="min-w-0 rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-1">
                <p className="text-[9px] font-bold uppercase text-[var(--brown-light)]">Resulting</p>
                <p className="truncate font-mono text-[11px] font-bold">
                  {resultingCash == null ? "—" : formatCurrency(resultingCash)}
                </p>
                {resultingCash != null && (
                  <p className="truncate text-[9px] text-[var(--text-muted)]">{outstandingMeaning(resultingCash)}</p>
                )}
              </div>
            </div>
          </div>

          <CashBankSettlementFields
            invoiceTotal={previewTotal}
            deliveryStatus={deliveryStatus}
            onDeliveryStatusChange={setDeliveryStatus}
            cashAmount={cashAmount}
            onCashAmountChange={setCashAmount}
            bankAmount={bankAmount}
            onBankAmountChange={(v) => {
              setBankAmount(v);
              setBankAccountError(null);
            }}
            bankAccountId={bankAccountId}
            onBankAccountIdChange={(v) => {
              setBankAccountId(v);
              setBankAccountError(null);
              if (v) setFormError(null);
            }}
            bankAccounts={bankAccounts}
            bankAccountError={bankAccountError}
            labelStyle={lblColor}
          />

          <div className="min-w-0">
            <label className={lbl} style={lblColor}>Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={field}
            />
          </div>

          <section
            className="space-y-1.5 rounded-xl border p-2.5"
            style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
          >
            <h4 className="text-[10px] font-bold uppercase" style={{ color: "#9a7209" }}>
              Sell bookings
            </h4>
            {partyBookings.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">
                {selectedBuyerId ? "No rate bookings for this customer." : "Select a customer to see their rate bookings."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="text-[var(--text-muted)] uppercase">
                    <tr>
                      <th className="py-1 pr-2">Action</th>
                      <th className="py-1 pr-2">Date</th>
                      <th className="py-1 pr-2">Origin</th>
                      <th className="py-1 pr-2 text-right">Booking weight</th>
                      <th className="py-1 pr-2 text-right">Delivery weight</th>
                      <th className="py-1 pr-2 text-right">Balance qty</th>
                      <th className="py-1 pr-2 text-right">Total delivery</th>
                      <th className="py-1 pr-2 text-right">Baki</th>
                      <th className="py-1 text-right">Booking rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {partyBookings.map((booking) => (
                      <tr key={booking.id} className="border-t border-[var(--border-primary)]">
                        <td className="py-1.5 pr-2">
                          {booking.status === "ACTIVE" ? (
                            <Link
                              href={`/sales?rateBlockId=${booking.id}&counterpartyId=${booking.counterpartyId || ""}&weight=${booking.blockedWeightGrams}&rate=${booking.blockedRatePerGram}`}
                              className="font-semibold text-[var(--gs-primary)]"
                            >
                              {booking.blockNumber}
                            </Link>
                          ) : (
                            booking.blockNumber
                          )}
                          <span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">{booking.status}</span>
                        </td>
                        <td className="py-1.5 pr-2">{formatDate(booking.date)}</td>
                        <td className="py-1.5 pr-2" title="Origin is not stored on a rate booking">—</td>
                        <td className="py-1.5 pr-2 text-right font-mono">{formatGrams(booking.blockedWeightGrams)}</td>
                        <td className="py-1.5 pr-2 text-right font-mono">{booking.deliveryWeight ? formatGrams(booking.deliveryWeight) : "—"}</td>
                        <td className="py-1.5 pr-2 text-right" title="Balance quantity is not stored">—</td>
                        <td className="py-1.5 pr-2 text-right" title="Total delivery is not stored">—</td>
                        <td className="py-1.5 pr-2 text-right" title="Baki is not stored">—</td>
                        <td className="py-1.5 text-right font-mono">{formatCurrency(booking.blockedRatePerGram)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

        </div>

          <div className="flex flex-shrink-0 flex-col gap-2 border-t border-[var(--gs-border)] px-4 py-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border py-2 text-xs font-bold sm:w-auto sm:min-w-[5.5rem] sm:px-3"
              style={{ borderColor: "#c9a96e", color: "#6b3a2a" }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSave(false)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--gs-primary)] px-3 py-2 text-xs font-bold text-[var(--gs-primary)] hover:bg-[var(--gs-primary)]/10 disabled:opacity-50 sm:w-auto"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSave(true)}
              className="btn-gold flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-50 sm:w-auto"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save & Post
            </button>
          </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Edit Sale Modal (mirrors Edit Purchase)
// ---------------------------------------------------------------------------

function EditSaleModal({
  sale,
  metals,
  buyers,
  parties,
  bankAccounts,
  isAdmin,
  onClose,
  onError,
  onSaved,
  onFixRate,
}: {
  sale: SaleRow;
  metals: SalesClientProps["metals"];
  buyers: SalesClientProps["buyers"];
  parties: SalesClientProps["parties"];
  bankAccounts: SalesClientProps["bankAccounts"];
  isAdmin: boolean;
  onClose: () => void;
  onError: (msg: string) => void;
  onSaved: (updated: SaleRow) => void;
  onFixRate?: () => void;
}) {
  const isDraft = sale.status === "DRAFT";
  const rateLocked = sale.rateStatus === "FIXED";
  const locked = sale.status === "CANCELLED";
  const multiItem = (sale.items?.length || 0) > 1;
  /** Draft: any staff. Posted single-line: admin (stock reverse→repost). */
  const canEditMetal = !locked && !multiItem && (isDraft || isAdmin);
  const allParties = [...buyers, ...parties];

  const [invoiceNumber, setInvoiceNumber] = useState(sale.invoiceNumber);
  const [date, setDate] = useState(() => new Date(sale.date).toISOString().split("T")[0]);
  const [selectedBuyerId, setSelectedBuyerId] = useState(sale.counterpartyId || "");
  const [buyerName, setBuyerName] = useState(sale.buyerName);
  const [buyerContact, setBuyerContact] = useState(sale.buyerContact || "");
  const [metalId, setMetalId] = useState(sale.metalId);
  const selectedMetal = metals.find((m) => m.id === metalId) || metals[0];
  const [metalPurities, setMetalPurities] = useState<PurityRow[]>(
    () => selectedMetal?.purities.filter((p) => p.isActive) || [],
  );
  const [purityId, setPurityId] = useState(sale.purityId);
  const [weightGrams, setWeightGrams] = useState(sale.weightGrams);
  const [ratePerGram, setRatePerGram] = useState(sale.ratePerGram);
  const [makingCharge, setMakingCharge] = useState(sale.makingCharge || "");
  const [gstPct, setGstPct] = useState(sale.items?.[0]?.gstPct || "");
  const [gstAmount, setGstAmount] = useState(sale.items?.[0]?.gstAmount || "");
  const [notes, setNotes] = useState(sale.notes || "");
  const [deliveryStatus, setDeliveryStatus] = useState<InvoiceDeliveryStatus>(
    deliveryStatusFromFlag(!!sale.deliveryDone),
  );
  const [cashAmount, setCashAmount] = useState("");
  const [bankAmount, setBankAmount] = useState("");
  const [bankAccountId, setBankAccountId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [bankAccountError, setBankAccountError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const alreadyPaid = sale.amountPaid || (sale.paymentDone ? sale.totalAmount : "0");

  useEffect(() => {
    const next = selectedMetal?.purities.filter((p) => p.isActive) || [];
    setMetalPurities(next);
    setPurityId((prev) =>
      next.some((p) => p.id === prev) ? prev : defaultPurityId(next, selectedMetal?.code),
    );
  }, [metalId, selectedMetal]);

  const lineBilling = calculateSaleLineBilling({
    weightGrams,
    ratePerGram,
    makingCharge,
    otherCharges: sale.items?.[0]?.otherCharges,
    discountAmount: sale.items?.[0]?.discountAmount,
    gstPct,
    gstAmount: gstAmount.trim() === "" ? undefined : gstAmount,
  });
  const previewTotal = multiItem
    ? sale.totalAmount
    : lineBilling.lineTotal.gt(0) || parseFloat(makingCharge || "0") > 0
      ? lineBilling.lineTotal.toFixed(2)
      : sale.totalAmount;

  const handleBuyerSelect = (
    id: string,
    row?: { name: string; phone?: string | null },
  ) => {
    setSelectedBuyerId(id);
    const s = row || allParties.find((x) => x.id === id);
    if (s) {
      setBuyerName(s.name);
      setBuyerContact(s.phone || "");
    } else if (!id) {
      setBuyerName("");
      setBuyerContact("");
    }
  };

  const handleMetalChange = (newMetalId: string) => {
    if (!canEditMetal) return;
    setMetalId(newMetalId);
    const m = metals.find((x) => x.id === newMetalId);
    const p = m?.purities.filter((x) => x.isActive) || [];
    setMetalPurities(p);
    setPurityId(defaultPurityId(p, m?.code));
  };

  const showModalError = (msg: string, bankErr?: string) => {
    setFormError(msg);
    setBankAccountError(bankErr || null);
  };

  const handleSave = async () => {
    if (locked) return;
    setFormError(null);
    setBankAccountError(null);
    if (!selectedBuyerId || !buyerName.trim()) {
      showModalError("Please select a party or customer");
      return;
    }
    if (canEditMetal && (parseFloat(weightGrams) || 0) <= 0) {
      showModalError("Weight must be greater than 0");
      return;
    }
    const settlement = calculateCashBankSettlement({
      invoiceTotal: previewTotal,
      cashAmount,
      bankAmount,
      alreadyPaid,
    });
    if (settlement.bank.gt(0) && !bankAccountId) {
      showModalError(
        "Select a bank account for the bank receipt leg",
        "Select a bank account for the bank receipt leg",
      );
      return;
    }
    setLoading(true);
    const res = await updateSaleAction({
      id: sale.id,
      invoiceNumber: invoiceNumber.trim(),
      date: new Date(date),
      buyerName: buyerName.trim(),
      buyerContact: buyerContact.trim() || null,
      counterpartyId: selectedBuyerId || null,
      metalId: canEditMetal ? metalId : undefined,
      purityId: canEditMetal ? purityId : undefined,
      weightGrams: canEditMetal ? weightGrams : undefined,
      ratePerGram: !rateLocked && isDraft && !multiItem ? ratePerGram : undefined,
      makingCharge: !multiItem ? makingCharge.trim() || null : undefined,
      gstPct: !multiItem ? gstPct.trim() || null : undefined,
      gstAmount: !multiItem
        ? gstAmount.trim() || (lineBilling.gstAmount.gt(0) ? lineBilling.gstAmount.toFixed(2) : null)
        : undefined,
      paymentMode: settlement.paymentMode,
      notes: notes.trim() || null,
      deliveryDone: deliveryStatus === "DELIVERED",
      ...(
        settlement.amountPaid.gt(0)
          ? {
              paymentStatus: settlement.paymentStatus,
              cashAmount: settlement.cash.gt(0) ? settlement.cash.toFixed(2) : undefined,
              bankAmount: settlement.bank.gt(0) ? settlement.bank.toFixed(2) : undefined,
              bankAccountId: bankAccountId || undefined,
            }
          : {}
      ),
    });
    setLoading(false);
    if (!res.success || !res.data) {
      showModalError(res.error || "Failed to update sale");
      return;
    }
    const data = res.data as Partial<SaleRow>;
    const metal = metals.find((m) => m.id === (data.metalId || metalId));
    const purity = metal?.purities.find((p) => p.id === (data.purityId || purityId));
    onSaved({
      ...sale,
      ...data,
      metal: metal
        ? { id: metal.id, name: metal.name, code: metal.code }
        : sale.metal,
      purity: purity
        ? { id: purity.id, label: purity.label, fineness: String(purity.fineness) }
        : sale.purity,
      paymentDone: data.paymentDone ?? sale.paymentDone,
      deliveryDone: data.deliveryDone ?? sale.deliveryDone,
      makingCharge: data.makingCharge ?? makingCharge,
      paymentStatus: settlement.paymentStatus,
      paymentMode: settlement.paymentMode,
      amountPaid: settlement.totalPaid.toFixed(2),
      buyerName: buyerName.trim() || sale.buyerName,
      buyerContact: buyerContact.trim() || sale.buyerContact,
      items: sale.items?.map((item, idx) =>
        idx === 0 && !multiItem
          ? {
              ...item,
              gstPct: lineBilling.gstPct.gt(0) ? lineBilling.gstPct.toFixed(2) : null,
              gstAmount: lineBilling.gstAmount.gt(0) ? lineBilling.gstAmount.toFixed(2) : null,
              totalAmount: previewTotal,
            }
          : item,
      ),
    } as SaleRow);
  };

  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="flex max-h-[min(95vh,calc(100dvh-2rem))] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] shadow-2xl">
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-xl font-bold text-[var(--text-primary)]">Edit Sale</h3>
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
              {sale.status} · {formatDate(sale.createdAt)} · {sale.createdBy.name}
            </p>
          </div>
          <span className="shrink-0 rounded bg-[var(--gs-primary)]/10 px-2 py-0.5 font-mono text-xs font-bold text-[var(--gs-primary)]">
            {sale.invoiceNumber}
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
          {formError && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
              <span>{formError}</span>
              <button
                type="button"
                onClick={() => setFormError(null)}
                className="shrink-0 text-[10px] font-bold uppercase tracking-wider hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Invoice
              </label>
              <input
                type="text"
                value={invoiceNumber}
                disabled={locked}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Sale Date
              </label>
              <input
                type="date"
                value={date}
                disabled={locked}
                onChange={(e) => setDate(e.target.value)}
                className="input-gold w-full text-sm"
              />
            </div>
          </div>

          <PartyCustomerSelectRow
            customers={buyers}
            parties={parties}
            value={selectedBuyerId}
            onChange={handleBuyerSelect}
            disabled={locked}
            returnTo="/sales"
            partyLabel="Party"
            labelStyle={{ color: "#8b4513" }}
          />

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Metal
              </label>
              <select
                value={metalId}
                disabled={!canEditMetal}
                onChange={(e) => handleMetalChange(e.target.value)}
                className="input-gold w-full text-sm"
              >
                {metals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Purity
              </label>
              {canEditMetal ? (
                <MetalPurityField
                  metalId={metalId}
                  metalCode={selectedMetal?.code}
                  purities={metalPurities}
                  value={purityId}
                  onChange={(id) => setPurityId(id)}
                  onPuritiesChange={setMetalPurities}
                  className="input-gold w-full text-sm"
                />
              ) : (
                <input
                  type="text"
                  readOnly
                  value={multiItem ? "Multi-item" : sale.purity.label}
                  className="input-gold w-full text-sm"
                />
              )}
            </div>
          </div>
          {!isDraft && canEditMetal && (
            <p className="text-[10px] text-[var(--brown-light)]">
              Changing metal, purity, or weight reverses and re-posts vault stock for this invoice.
            </p>
          )}

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Rate Agreement
            </label>
            <div className="flex w-full items-center gap-1 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-1">
              <button
                type="button"
                disabled
                className={`flex-1 rounded-lg py-2 text-xs font-bold ${
                  sale.rateStatus === "FIXED" || sale.rateType === "FIXED"
                    ? "bg-[var(--gs-primary)] text-white"
                    : "text-[var(--brown)]"
                }`}
              >
                Fixed Rate Deal
              </button>
              <button
                type="button"
                disabled
                className={`flex-1 rounded-lg py-2 text-xs font-bold ${
                  sale.rateStatus === "UNFIXED"
                    ? "bg-amber-500 text-white"
                    : "text-[var(--brown)]"
                }`}
              >
                Unfixed (Fix Later)
              </button>
            </div>
            {rateLocked && (
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                Rate is fixed and cannot be changed.
              </p>
            )}
            {multiItem && (
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                Multi-item invoice — metal lines are locked after create.
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Weight (Grams)
              </label>
              <input
                type="text"
                value={weightGrams}
                disabled={!canEditMetal}
                onChange={(e) => setWeightGrams(e.target.value)}
                className="input-gold w-full border-amber-300 bg-amber-50 font-mono text-sm text-amber-800"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Rate / g (₹)
              </label>
              <input
                type="text"
                value={multiItem ? "Multiple" : ratePerGram}
                disabled={locked || rateLocked || !isDraft || multiItem}
                onChange={(e) => setRatePerGram(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Making / premium (₹)
              </label>
              <input
                type="text"
                value={makingCharge}
                disabled={locked || multiItem}
                onChange={(e) => setMakingCharge(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
          </div>

          {!multiItem && (
            <GstFields
              gstPct={gstPct}
              gstAmount={gstAmount}
              taxable={lineBilling.subtotal}
              disabled={locked}
              onPctChange={(pct, computed) => {
                setGstPct(pct);
                setGstAmount(computed);
              }}
              onAmountChange={setGstAmount}
            />
          )}

          <BillBreakupPanel
            title="Sale total"
            metalAmount={multiItem ? undefined : lineBilling.metalAmount}
            makingCharge={multiItem ? sale.makingCharge : lineBilling.makingCharge}
            otherCharges={multiItem ? undefined : lineBilling.otherCharges}
            discountAmount={multiItem ? undefined : lineBilling.discountAmount}
            subtotal={multiItem ? undefined : lineBilling.subtotal}
            gstPct={multiItem ? undefined : lineBilling.gstPct}
            gstAmount={multiItem ? undefined : lineBilling.gstAmount}
            grandTotal={previewTotal}
          />

          <CashBankSettlementFields
            invoiceTotal={previewTotal}
            alreadyPaid={alreadyPaid}
            deliveryStatus={deliveryStatus}
            onDeliveryStatusChange={setDeliveryStatus}
            cashAmount={cashAmount}
            onCashAmountChange={setCashAmount}
            bankAmount={bankAmount}
            onBankAmountChange={(v) => {
              setBankAmount(v);
              setBankAccountError(null);
            }}
            bankAccountId={bankAccountId}
            onBankAccountIdChange={(v) => {
              setBankAccountId(v);
              setBankAccountError(null);
              if (v) setFormError(null);
            }}
            bankAccounts={bankAccounts}
            bankAccountError={bankAccountError}
            disabled={locked}
          />

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Notes / Reference
            </label>
            <input
              type="text"
              value={notes}
              disabled={locked}
              onChange={(e) => setNotes(e.target.value)}
              className="input-gold w-full text-sm"
            />
          </div>

          {sale.rateStatus === "UNFIXED" && !locked && onFixRate && (
            <button
              type="button"
              onClick={onFixRate}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-700"
            >
              <Pin className="h-3.5 w-3.5" />
              Fix Rate
            </button>
          )}
        </div>

        <div className="flex flex-shrink-0 flex-col gap-2 border-t border-[var(--gs-border)] px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border py-2.5 text-sm font-bold sm:w-auto sm:min-w-[6.5rem] sm:px-4"
            style={{ borderColor: "#c9a96e", color: "#6b3a2a" }}
          >
            Cancel
          </button>
          {!locked && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSave()}
              className="btn-gold flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50 sm:w-auto"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Changes
            </button>
          )}
        </div>
      </div>
    </div>
  );
}


// ---------------------------------------------------------------------------
// Fix Sale Rate Modal
// ---------------------------------------------------------------------------

function FixSaleRateModal({
  item,
  onClose,
  onSuccess,
  onError,
}: {
  item: SaleRow;
  onClose: () => void;
  onSuccess: () => void;
  onError: (msg: string) => void;
}) {
  const [fixedRate, setFixedRate] = useState(
    item.provisionalRate || (parseFloat(item.ratePerGram) > 0 ? item.ratePerGram : "")
  );
  const [notes, setNotes] = useState(item.fixingNotes || "");
  const [loading, setLoading] = useState(false);

  const weightNum = parseFloat(item.weightGrams) || 0;
  const rateNum = parseFloat(fixedRate) || 0;
  const newTotal = weightNum > 0 && rateNum > 0 ? (weightNum * rateNum).toFixed(2) : "0.00";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rateNum <= 0) {
      onError("Fixed rate must be greater than 0");
      return;
    }

    setLoading(true);
    const res = await fixSaleRateAction({
      id: item.id,
      fixedRatePerGram: fixedRate.trim(),
      fixingNotes: notes.trim() || undefined,
    });
    setLoading(false);

    if (res.success) {
      onSuccess();
    } else {
      onError(res.error || "Failed to fix sale rate");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-primary)] rounded-2xl p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
          <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Pin className="w-4 h-4 text-amber-500" />
            <span>Fix Market Rate</span>
          </h3>
          <span className="text-xs px-2 py-0.5 rounded bg-amber-500/10 text-amber-500 font-bold font-mono">
            {item.invoiceNumber}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5 border border-[var(--border-primary)] space-y-1.5 text-xs">
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>Customer:</span>
            <span className="font-bold text-[var(--text-primary)]">{item.buyerName}</span>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>Metal & Purity:</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {item.metal.name} • {item.purity.label}
            </span>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>Dispatched Weight:</span>
            <span className="font-mono font-bold text-[var(--text-primary)]">
              {formatGrams(item.weightGrams)}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Agreed Selling Rate / Gram (₹)
            </label>
            <input
              type="text"
              autoFocus
              value={fixedRate}
              onChange={(e) => setFixedRate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-sm text-[var(--text-primary)] font-mono font-bold focus:border-amber-500 focus:outline-hidden"
            />
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              Final Invoiced Receivable:
            </span>
            <span className="font-mono font-bold text-base text-amber-600 dark:text-amber-400">
              {formatCurrency(newTotal)}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Fixing Reference / Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-xs text-[var(--text-primary)] focus:border-[#C59A58] focus:outline-hidden"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-primary)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs rounded-xl border border-[var(--border-primary)] font-semibold text-[var(--text-secondary)] hover:bg-black/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || rateNum <= 0}
              className="px-4 py-2 text-xs rounded-xl bg-amber-500 text-white font-bold hover:bg-amber-600 disabled:opacity-50 flex items-center gap-2 shadow-sm"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Confirm Rate Fix
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
