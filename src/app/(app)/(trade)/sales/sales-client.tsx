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
  updateSaleFulfillmentAction,
} from "@/backend/actions/sale-actions";
import { getPartyDualBalanceAction } from "@/backend/actions/settlement-actions";
import { getPaymentsListAction, getPartyOutstandingAction } from "@/backend/actions/payment-actions";
import { fulfillRateBlockAction } from "@/backend/actions/rate-block-actions";
import { getAvailableStockAction } from "@/backend/actions/stock-actions";
import { outstandingMeaning } from "@/shared/domain/outstanding-sign";
import { saleOutstandingTrail } from "@/shared/domain/sale-outstanding";
import { formatCurrency, formatGrams, formatDate } from "@/shared/utils/helpers";
import { isBankPurchase, paymentOptionLabel, summarizePurchases } from "@/shared/utils/purchase-summary";
import {
  PURCHASE_FULFILLMENT_OPTIONS,
  fulfillmentKeyFromFlags,
  fulfillmentLabel,
  type PurchaseFulfillmentKey,
} from "@/shared/utils/purchase-fulfillment";
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange } from "@/shared/utils/dates";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";
import { useSuggestedVoucher } from "@/frontend/hooks/use-suggested-voucher";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";
import type { PaymentMode, TransactionStatus } from "@/backend/db/types";

interface SaleLineView {
  id?: string;
  lineNumber?: number;
  itemCode?: string | null;
  itemName?: string | null;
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
  metal?: { id: string; name: string; code: string };
  purity?: { id: string; label: string; fineness: string };
}

interface DraftLine {
  itemCode: string;
  itemName: string;
  metalId: string;
  purityId: string;
  weightGrams: string;
  ratePerGram: string;
  makingCharge: string;
  bookingRatePerGram: string;
  origin: string;
  discountAmount: string;
  otherCharges: string;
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
  bookings: SaleBookingRow[];
  userRole: "ADMIN" | "STAFF";
}

export function SalesClient({
  initialSales,
  metals,
  buyers,
  bookings,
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

  useEffect(() => {
    if (paramRateBlockId) {
      setShowNewModal(true);
    }
  }, [paramRateBlockId]);

  useEffect(() => {
    setSales(initialSales);
  }, [initialSales]);

  const isAdmin = userRole === "ADMIN";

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
            placeholder="Search invoice or buyer"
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
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Pay</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Ledger</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Status</th>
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
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-bold text-green-800">
                      {s.rateStatus === "UNFIXED" && parseFloat(s.ratePerGram) === 0 ? (
                        <span className="text-[10px] font-semibold text-amber-600">Awaiting fix</span>
                      ) : (
                        formatCurrency(s.totalAmount)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      <span
                        className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          s.pendingInvoice && s.status !== "CANCELLED"
                            ? "bg-amber-500/15 text-amber-800"
                            : isBankPurchase(s.paymentMode)
                            ? "bg-[var(--brown)]/10 text-[var(--brown)]"
                            : s.paymentMode === "CASH"
                            ? "bg-emerald-500/10 text-emerald-700"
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
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          s.status === "POSTED"
                            ? "border border-green-500/20 bg-green-500/10 text-green-600"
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
                    <td className="whitespace-nowrap px-2 py-2" onClick={(e) => e.stopPropagation()}>
                      {s.status === "CANCELLED" ? (
                        <span className="text-[10px] font-bold text-red-600">Cancelled</span>
                      ) : (
                        <select
                          value={fulfillmentKeyFromFlags(!!s.paymentDone, !!s.deliveryDone)}
                          disabled={isPending}
                          onChange={(e) => {
                            const key = e.target.value as PurchaseFulfillmentKey;
                            startTransition(async () => {
                              const res = await updateSaleFulfillmentAction({
                                id: s.id,
                                fulfillmentKey: key,
                              });
                              if (!res.success) {
                                setErrorMsg(res.error || "Failed to update status");
                                return;
                              }
                              const flags = PURCHASE_FULFILLMENT_OPTIONS.find((o) => o.key === key)!;
                              setSales((current) =>
                                current.map((row) =>
                                  row.id === s.id
                                    ? {
                                        ...row,
                                        paymentDone: flags.paymentDone,
                                        deliveryDone: flags.deliveryDone,
                                      }
                                    : row,
                                ),
                              );
                              setSelectedSale((current) =>
                                current && current.id === s.id
                                  ? {
                                      ...current,
                                      paymentDone: flags.paymentDone,
                                      deliveryDone: flags.deliveryDone,
                                    }
                                  : current,
                              );
                            });
                          }}
                          className="input-gold !w-auto min-w-0 py-1 pl-1.5 pr-1 text-[10px] font-semibold"
                          title={fulfillmentLabel(!!s.paymentDone, !!s.deliveryDone)}
                        >
                          {PURCHASE_FULFILLMENT_OPTIONS.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.shortLabel}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          onClick={() => setSelectedSale(s)}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)]"
                          title="View sale"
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
                            className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-green-500/30 bg-green-500/10 px-1.5 text-[9px] font-bold text-green-600 hover:bg-green-500/20"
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
        />
      )}

      {/* View Detail Modal */}
      {selectedSale && (
        <SaleDetailModal
          sale={selectedSale}
          onClose={() => setSelectedSale(null)}
          onFixRate={() => {
            setFixingSale(selectedSale);
            setSelectedSale(null);
          }}
          onFulfillmentChange={(paymentDone, deliveryDone) => {
            setSales((current) =>
              current.map((row) =>
                row.id === selectedSale.id ? { ...row, paymentDone, deliveryDone } : row,
              ),
            );
            setSelectedSale((current) =>
              current ? { ...current, paymentDone, deliveryDone } : current,
            );
          }}
          onError={(msg) => setErrorMsg(msg)}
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
                placeholder="e.g. Order cancelled by buyer, return of bullion, payment failure"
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
  sales,
  bookings,
  prefillRateBlock,
  onClose,
  onError,
}: {
  metals: SalesClientProps["metals"];
  buyers: SalesClientProps["buyers"];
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
}) {
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const {
    value: invoiceNumber,
    setValue: setInvoiceNumber,
  } = useSuggestedVoucher(VOUCHER_PREFIX.SALE, date);

  // Buyer selection
  const prefillBuyer = buyers.find((b) => b.id === prefillRateBlock?.counterpartyId);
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
  const [weightGrams, setWeightGrams] = useState("");
  const [ratePerGram, setRatePerGram] = useState("");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("CASH");
  const [makingCharge, setMakingCharge] = useState("");
  const [bookingRate, setBookingRate] = useState(prefillRateBlock?.rate || "");
  const [origin, setOrigin] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [otherCharges, setOtherCharges] = useState("");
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
      metalId: metal.id,
      purityId: purity.id,
      weightGrams: prefillRateBlock.weight || "",
      ratePerGram: prefillRateBlock.rate || "",
      makingCharge: "",
      bookingRatePerGram: prefillRateBlock.rate || "",
      origin: "",
      discountAmount: "",
      otherCharges: "",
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

  const handleBuyerSelect = (id: string) => {
    setSelectedBuyerId(id);
    if (id) {
      const b = buyers.find((x) => x.id === id);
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
    metalId,
    purityId,
    weightGrams,
    ratePerGram,
    makingCharge,
    bookingRatePerGram: bookingRate,
    origin,
    discountAmount,
    otherCharges,
    quantity,
    unit,
    calculatedWeight,
    tdsAmount,
  });

  const lineAmount = (line: DraftLine) => {
    const weight = new Decimal(line.weightGrams || 0);
    const rate = new Decimal(line.ratePerGram || 0);
    if (weight.lte(0) || rate.lte(0)) return new Decimal(0);
    return weight.times(rate).toDecimalPlaces(2);
  };

  const committedLines = lines;
  const summaryLines = committedLines.length > 0 ? committedLines : (weightNum > 0 ? [editorLine()] : []);
  const totalWeight = summaryLines.reduce((sum, line) => sum.plus(line.weightGrams || 0), new Decimal(0));
  const totalAmount = summaryLines.reduce((sum, line) => sum.plus(lineAmount(line)), new Decimal(0));
  const totalMaking = summaryLines.reduce((sum, line) => {
    if (!line.makingCharge.trim() || !Number.isFinite(Number(line.makingCharge))) return sum;
    return sum.plus(line.makingCharge);
  }, new Decimal(0));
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
    setWeightGrams("");
    setRatePerGram("");
    setMakingCharge("");
    setBookingRate("");
    setOrigin("");
    setDiscountAmount("");
    setOtherCharges("");
    setQuantity("");
    setUnit("pc");
    setCalculatedWeight("");
    setTdsAmount("");
    setEditingIndex(null);
  };

  const rememberLine = () => {
    if (!purityId) {
      onError("Please select an active purity");
      return;
    }
    if (weightNum <= 0) {
      onError("Weight must be greater than 0");
      return;
    }
    if (rateType === "FIXED" && rateNum <= 0) {
      onError("Shop rate must be greater than 0 for a fixed sale");
      return;
    }
    if (rateType === "UNFIXED" && (editingIndex == null ? lines.length >= 1 : lines.length > 1)) {
      onError("An unfixed sale can contain one item.");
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
    if (!selectedBuyerId || !buyerName.trim()) {
      onError("Please select a customer");
      return;
    }
    const source = lines.length > 0 ? lines : (weightNum > 0 ? [editorLine()] : []);
    if (source.length === 0) {
      onError("Add at least one item");
      return;
    }
    if (rateType === "UNFIXED" && source.length > 1) {
      onError("An unfixed sale can contain one item.");
      return;
    }
    for (const line of source) {
      if (!line.purityId || parseFloat(line.weightGrams) <= 0) {
        onError("Each item needs a purity and a weight greater than 0");
        return;
      }
      if (rateType === "FIXED" && parseFloat(line.ratePerGram) <= 0) {
        onError("Each fixed item needs a shop rate greater than 0");
        return;
      }
    }

    if (postImmediately) {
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
          onError(`Cannot post sale: ${bucket.label} weight (${bucket.weight.toFixed(4)}g) exceeds available stock (${available.toFixed(4)}g).`);
          return;
        }
      }
    }

    setLoading(true);
    const payload = {
      invoiceNumber: invoiceNumber.trim(),
      date: new Date(date),
      buyerName: buyerName.trim(),
      buyerContact: buyerContact.trim() || undefined,
      counterpartyId: selectedBuyerId || undefined,
      rateType,
      paymentMode,
      notes: notes.trim() || undefined,
      items: source.map((line) => ({
        itemCode: line.itemCode || undefined,
        itemName: line.itemName || undefined,
        metalId: line.metalId,
        purityId: line.purityId,
        weightGrams: line.weightGrams,
        ratePerGram: parseFloat(line.ratePerGram) > 0 ? line.ratePerGram : "0",
        makingCharge: line.makingCharge.trim() || undefined,
        bookingRatePerGram: line.bookingRatePerGram.trim() || undefined,
        origin: line.origin.trim() || undefined,
        discountAmount: line.discountAmount.trim() || undefined,
        otherCharges: line.otherCharges.trim() || undefined,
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
      onClose();
    } else {
      onError(res.error || "Failed to create sale");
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
        {prefillRateBlock && (
          <div className="flex items-center justify-between rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-700">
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

          <div className="min-w-0">
            <label className={lbl} style={lblColor}>Customer</label>
            <select
              value={selectedBuyerId}
              onChange={(e) => handleBuyerSelect(e.target.value)}
              className={field}
              required
            >
              <option value="">Select customer...</option>
              {buyers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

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
                              setWeightGrams(line.weightGrams);
                              setRatePerGram(line.ratePerGram);
                              setMakingCharge(line.makingCharge);
                              setBookingRate(line.bookingRatePerGram);
                              setOrigin(line.origin);
                              setDiscountAmount(line.discountAmount);
                              setOtherCharges(line.otherCharges);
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

          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Metal</label>
              <select
                value={metalId}
                onChange={(e) => handleMetalChange(e.target.value)}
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
                onChange={(id) => setPurityId(id)}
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
                placeholder="0.0000"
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
                placeholder={rateType === "FIXED" ? "0.00" : "Optional"}
                value={ratePerGram}
                onChange={(e) => setRatePerGram(e.target.value)}
                className={`${field} font-mono`}
              />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Making (₹)</label>
              <input
                type="text"
                placeholder="Stored only"
                value={makingCharge}
                onChange={(e) => setMakingCharge(e.target.value)}
                className={`${field} font-mono`}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Booking / g</label>
              <input type="text" value={bookingRate} onChange={(e) => setBookingRate(e.target.value)} placeholder="Optional" className={`${field} font-mono`} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Origin</label>
              <input type="text" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Optional" className={field} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Discount (₹)</label>
              <input type="text" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} placeholder="Stored" className={`${field} font-mono`} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Other (₹)</label>
              <input type="text" value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} placeholder="Stored" className={`${field} font-mono`} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Qty</label>
              <input type="text" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={`${field} font-mono`} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Unit</label>
              <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="pc" className={field} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Calc. wt (g)</label>
              <input type="text" value={calculatedWeight} onChange={(e) => setCalculatedWeight(e.target.value)} placeholder="Stored" className={`${field} font-mono`} />
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>TDS (₹)</label>
              <input type="text" value={tdsAmount} onChange={(e) => setTdsAmount(e.target.value)} placeholder="Stored" className={`${field} font-mono`} />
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

          <div className="flex items-center justify-between rounded-lg border border-green-300 bg-green-50 px-2.5 py-2">
            <span className="text-[11px] font-semibold text-green-800">
              {rateType === "FIXED" ? "Sale total" : "Provisional total"}
            </span>
            <span className="font-mono text-xs font-bold text-green-800">
              {rateType === "UNFIXED" && totalAmount.lte(0) ? "Awaiting fix" : formatCurrency(previewTotal)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px] sm:grid-cols-4">
            <div className="rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-1">
              <span className="block text-[var(--brown-light)]">Weight</span>
              <span className="font-mono font-bold">{formatGrams(totalWeight.toFixed(4))}</span>
            </div>
            <div className="rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-1">
              <span className="block text-[var(--brown-light)]">Making</span>
              <span className="font-mono">{totalMaking.gt(0) ? formatCurrency(totalMaking.toFixed(2)) : "—"}</span>
            </div>
            <div className="rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-1">
              <span className="block text-[var(--brown-light)]">Discount</span>
              <span className="font-mono">{summaryLines.some((line) => line.discountAmount.trim()) ? "Stored" : "—"}</span>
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

          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Payment mode</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className={field}
              >
                <option value="CASH">CASH</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">BANK TRANSFER</option>
                <option value="CARD">CARD</option>
                <option value="OTHER">OTHER</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className={lbl} style={lblColor}>Notes</label>
              <input
                type="text"
                placeholder="Optional"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={field}
              />
            </div>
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
// Sale Detail Modal
// ---------------------------------------------------------------------------

function SaleDetailModal({
  sale,
  onClose,
  onFixRate,
  onFulfillmentChange,
  onError,
}: {
  sale: SaleRow;
  onClose: () => void;
  onFixRate?: () => void;
  onFulfillmentChange?: (paymentDone: boolean, deliveryDone: boolean) => void;
  onError?: (msg: string) => void;
}) {
  const [trail, setTrail] = useState<{ previous: string; current: string; resulting: string } | null>(null);
  const [received, setReceived] = useState("0.00");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!sale.counterpartyId || sale.status === "CANCELLED") {
      setTrail(null);
      return;
    }
    let current = true;
    void getPartyOutstandingAction(sale.counterpartyId).then((res) => {
      if (!current || !res.success || !res.data) return;
      setTrail(saleOutstandingTrail({
        partyBalance: new Decimal(res.data.netOutstanding || 0),
        invoiceAmount: new Decimal(sale.totalAmount || 0),
        posted: sale.status === "POSTED",
      }));
    });
    void getPaymentsListAction({
      linkedSaleId: sale.id,
      type: "PAYMENT_RECEIVED",
      status: "POSTED",
    }).then((res) => {
      if (!current || !res.success || !res.data) return;
      const total = (res.data.payments || []).reduce(
        (sum: Decimal, payment: { amount?: string | number }) => sum.plus(payment.amount || 0),
        new Decimal(0)
      );
      setReceived(total.toFixed(2));
    });
    return () => {
      current = false;
    };
  }, [sale]);

  const receiptHref = sale.counterpartyId
    ? `/payments?receive=1&party=${encodeURIComponent(sale.counterpartyId)}&sale=${encodeURIComponent(sale.id)}&mode=${sale.paymentMode === "CASH" ? "CASH" : sale.paymentMode === "UPI" ? "UPI" : "BANK_TRANSFER"}`
    : "/payments";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs print:static print:bg-white print:p-0">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #sale-print, #sale-print * { visibility: visible !important; }
          #sale-print { position: absolute; left: 0; top: 0; width: 100%; background: white; color: black; }
          .sale-print-hide { display: none !important; }
        }
      `}</style>
      <div id="sale-print" className="w-full max-w-3xl bg-[var(--bg-card)] border border-[var(--border-primary)] rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto print:max-h-none print:overflow-visible print:shadow-none">
        <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Sale Invoice: {sale.invoiceNumber}
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Created on {formatDate(sale.createdAt)} by {sale.createdBy.name}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
              sale.status === "POSTED"
                ? "bg-green-500/10 text-green-600 border border-green-500/20"
                : sale.status === "DRAFT"
                ? "bg-amber-500/10 text-amber-600 border border-amber-500/20"
                : "bg-red-500/10 text-red-600 border border-red-500/20"
            }`}
          >
            {sale.status}
          </span>
        </div>

        {sale.items && sale.items.length > 0 && (
          <div className="overflow-x-auto text-[11px]">
            <table className="w-full text-left">
              <thead className="text-[var(--text-muted)] uppercase">
                <tr>
                  <th className="py-1 pr-2">Item</th>
                  <th className="py-1 pr-2">Metal</th>
                  <th className="py-1 pr-2 text-right">Weight</th>
                  <th className="py-1 pr-2 text-right">Rate</th>
                  <th className="py-1 pr-2 text-right">Making</th>
                  <th className="py-1 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {sale.items.map((item) => (
                  <tr key={item.id || `${item.metalId}-${item.lineNumber}`} className="border-t border-[var(--border-primary)]">
                    <td className="py-1.5 pr-2">
                      {item.itemName || item.itemCode || "—"}
                      {item.origin ? <div className="text-[10px] text-[var(--text-muted)]">Origin: {item.origin}</div> : null}
                    </td>
                    <td className="py-1.5 pr-2">{item.metal?.name} {item.purity?.label}</td>
                    <td className="py-1.5 pr-2 text-right font-mono">{formatGrams(item.weightGrams)}</td>
                    <td className="py-1.5 pr-2 text-right font-mono">
                      {formatCurrency(item.ratePerGram)}
                      {item.bookingRatePerGram ? <div className="text-[10px]">Booking {formatCurrency(item.bookingRatePerGram)}</div> : null}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono">{item.makingCharge ? formatCurrency(item.makingCharge) : "—"}</td>
                    <td className="py-1.5 text-right font-mono">{formatCurrency(item.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 text-xs">
          <div>
            <span className="text-[var(--text-muted)] block">Buyer:</span>
            <span className="font-semibold text-[var(--text-primary)]">{sale.buyerName}</span>
            {sale.buyerContact && (
              <span className="text-[var(--text-secondary)] block text-[11px]">
                {sale.buyerContact}
              </span>
            )}
          </div>
          <div>
            <span className="text-[var(--text-muted)] block">Transaction Date:</span>
            <span className="font-semibold text-[var(--text-primary)]">{formatDate(sale.date)}</span>
          </div>
          <div>
            <span className="text-[var(--text-muted)] block">Metal:</span>
            <span className="font-semibold text-[var(--text-primary)]">{sale.metal.name}</span>
          </div>
          <div>
            <span className="text-[var(--text-muted)] block">Purity:</span>
            <span className="font-semibold text-[var(--text-primary)]">{sale.purity.label}</span>
          </div>
          <div>
            <span className="text-[var(--text-muted)] block">Weight:</span>
            <span className="font-mono font-bold text-[var(--text-primary)]">
              {formatGrams(sale.weightGrams)}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-muted)] block">Shop rate:</span>
            <span className="font-mono font-bold text-[var(--text-secondary)]">
              {formatCurrency(sale.ratePerGram)} / g
            </span>
          </div>
          <div>
            <span className="text-[var(--text-muted)] block">Total Amount:</span>
            <span className="font-mono font-bold text-sm text-[#C59A58]">
              {formatCurrency(sale.totalAmount)}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-muted)] block">Payment Mode:</span>
            <span className="font-semibold text-[var(--text-primary)]">{paymentOptionLabel(sale.paymentMode)}</span>
          </div>
          <div>
            <span className="text-[var(--text-muted)] block">Making charge:</span>
            <span className="font-mono font-bold text-[var(--text-primary)]">
              {sale.makingCharge ? formatCurrency(sale.makingCharge) : "—"}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-muted)] block">Pending invoice:</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {sale.pendingInvoice && sale.status !== "CANCELLED" ? "Pending" : "Not pending"}
            </span>
          </div>
          <div className="sale-print-hide">
            <span className="text-[var(--text-muted)] mb-1 block">Fulfillment:</span>
            {sale.status === "CANCELLED" ? (
              <span className="font-semibold text-red-600">Cancelled</span>
            ) : (
              <select
                value={fulfillmentKeyFromFlags(!!sale.paymentDone, !!sale.deliveryDone)}
                disabled={isPending}
                onChange={(e) => {
                  const key = e.target.value as PurchaseFulfillmentKey;
                  startTransition(async () => {
                    const res = await updateSaleFulfillmentAction({
                      id: sale.id,
                      fulfillmentKey: key,
                    });
                    if (!res.success) {
                      onError?.(res.error || "Failed to update status");
                      return;
                    }
                    const flags = PURCHASE_FULFILLMENT_OPTIONS.find((o) => o.key === key)!;
                    onFulfillmentChange?.(flags.paymentDone, flags.deliveryDone);
                  });
                }}
                className="input-gold !w-auto h-8 py-1 text-xs font-semibold"
                title={fulfillmentLabel(!!sale.paymentDone, !!sale.deliveryDone)}
              >
                {PURCHASE_FULFILLMENT_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="hidden print:block">
            <span className="text-[var(--text-muted)] block">Fulfillment:</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {fulfillmentLabel(!!sale.paymentDone, !!sale.deliveryDone)}
            </span>
          </div>
        </div>

        {sale.notes && (
          <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5 border border-[var(--border-primary)] text-xs">
            <span className="font-semibold text-[var(--text-secondary)] block mb-1">Notes:</span>
            <p className="text-[var(--text-primary)]">{sale.notes}</p>
          </div>
        )}

        {sale.status === "CANCELLED" && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400">
            <span className="font-bold block mb-1">Cancelled:</span>
            <p>Reason: {sale.cancelReason || "No reason recorded"}</p>
            {sale.cancelledAt && (
              <span className="text-[10px] text-[var(--text-muted)] block mt-1">
                At: {formatDate(sale.cancelledAt)}
              </span>
            )}
          </div>
        )}

        {sale.rateStatus === "UNFIXED" && sale.status !== "CANCELLED" && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs flex items-center justify-between">
            <div>
              <span className="font-bold text-amber-600 dark:text-amber-400 block">Unfixed Rate Bullion Sale</span>
              <span className="text-[11px] text-[var(--text-secondary)]">
                The final invoiced rate for this customer deal is pending market rate fixation.
              </span>
            </div>
            {onFixRate && (
              <button
                onClick={onFixRate}
                className="px-3 py-1.5 rounded-lg bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm hover:bg-amber-600 transition"
              >
                <Pin className="w-3.5 h-3.5" />
                <span>Fix Rate</span>
              </button>
            )}
          </div>
        )}

        <div className="rounded-xl border border-[var(--border-primary)] p-3 text-xs space-y-1">
          <p className="font-bold text-[var(--text-primary)]">Outstanding</p>
          <p>Previous: {trail ? formatCurrency(trail.previous) : "—"}{trail ? ` · ${outstandingMeaning(trail.previous)}` : ""}</p>
          <p>This sale: {trail ? formatCurrency(trail.current) : formatCurrency(sale.totalAmount)}. Weight × shop rate. Making, discount, and other charges are not included.</p>
          <p>Resulting: {trail ? formatCurrency(trail.resulting) : "—"}{trail ? ` · ${outstandingMeaning(trail.resulting)}` : ""}</p>
          <p>Receipts linked to this invoice: {formatCurrency(received)}. The balance above changes only when a receipt is posted in Payments.</p>
          {sale.status !== "CANCELLED" && sale.counterpartyId ? (
            <Link href={receiptHref} className="sale-print-hide inline-flex font-semibold text-[#C59A58] hover:underline">
              Record a full or partial receipt
            </Link>
          ) : null}
          <p className="text-[11px] text-[var(--text-muted)]">Cash or Bank on this invoice does not mark it paid. Cash receipts still use the payment denomination sheet.</p>
        </div>

        <div className="flex justify-end gap-2 pt-2 sale-print-hide">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl border border-[var(--border-primary)] font-semibold"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs rounded-xl bg-[#C59A58] text-white font-semibold"
          >
            Close
          </button>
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
              placeholder="e.g. 7450.00"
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
              placeholder="e.g. Rate locked per customer call"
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
