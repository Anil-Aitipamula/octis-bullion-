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
  Eye,
  Send,
  Ban,
  Loader2,
  AlertTriangle,
  Scale,
  Pin,
  Printer,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import {
  createSaleDraftAction,
  postSaleAction,
  createAndPostSaleAction,
  cancelSaleAction,
  fixSaleRateAction,
  setSalePendingInvoiceAction,
} from "@/lib/actions/sale-actions";
import { getPartyDualBalanceAction } from "@/lib/actions/settlement-actions";
import { getPaymentsListAction, getPartyOutstandingAction } from "@/lib/actions/payment-actions";
import { fulfillRateBlockAction } from "@/lib/actions/rate-block-actions";
import { getAvailableStockAction } from "@/lib/actions/stock-actions";
import { outstandingMeaning } from "@/lib/outstanding-sign";
import { saleOutstandingTrail } from "@/lib/sale-outstanding";
import { formatCurrency, formatGrams, formatDate, formatPartyLabel } from "@/lib/utils/helpers";
import { isBankPurchase, paymentOptionLabel, summarizePurchases } from "@/lib/utils/purchase-summary";
import type { PaymentMode, TransactionStatus } from "@/lib/db/types";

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

  const filtered = sales.filter((s) => {
    const matchesSearch =
      s.invoiceNumber.toLowerCase().includes(search.toLowerCase()) ||
      s.buyerName.toLowerCase().includes(search.toLowerCase());

    const matchesStatus = statusFilter === "ALL" || s.status === statusFilter;
    const matchesMetal = metalFilter === "ALL"
      || s.metalId === metalFilter
      || (s.items || []).some((item) => item.metalId === metalFilter);

    return matchesSearch && matchesStatus && matchesMetal;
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

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-sm flex items-center justify-between">
          <span>{errorMsg}</span>
          <button
            onClick={() => setErrorMsg(null)}
            className="text-xs uppercase font-bold tracking-wider hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filters and Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Search invoice, buyer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[var(--bg-card)] border border-[var(--border-primary)] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#C59A58]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-[var(--bg-card)] border border-[var(--border-primary)] text-[var(--text-secondary)] focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="POSTED">Posted</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <select
            value={metalFilter}
            onChange={(e) => setMetalFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-[var(--bg-card)] border border-[var(--border-primary)] text-[var(--text-secondary)] focus:outline-none"
          >
            <option value="ALL">All Metals</option>
            {metals.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={() => setShowNewModal(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#C59A58] hover:bg-[#af813a] text-white font-semibold text-xs transition shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Sale</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Total amount</p>
          <p className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)]">{formatCurrency(summary.purchaseTotal)}</p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{summary.activeCount} active in this list. Cancelled rows are excluded.</p>
        </div>
        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Total weight</p>
          <p className="mt-1 font-mono text-xl font-bold text-[#C59A58]">{formatGrams(totalWeight.toFixed(4))}</p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">Weight of the active sales in this list.</p>
        </div>
        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Cash</p>
          <p className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)]">{formatCurrency(summary.cashTotal)}</p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            {summary.cashCount === 1 ? "1 cash sale." : `${summary.cashCount} cash sales.`}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Bank</p>
          <p className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)]">{formatCurrency(summary.bankTotal)}</p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            {summary.bankCount === 1 ? "1 bank sale. " : `${summary.bankCount} bank sales. `}
            <Link href="/reports/pending-invoices" className="font-semibold text-[#C59A58] hover:underline">
              Pending invoices
            </Link>
          </p>
        </div>
      </div>

      {/* Sales Register Table */}
      <div className="glass-card overflow-hidden border border-[var(--border-primary)] rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-table-head)] text-[var(--text-tertiary)] uppercase text-[10px] tracking-wider border-b border-[var(--border-primary)]">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">Buyer</th>
                <th className="py-3 px-4">Metal & Purity</th>
                <th className="py-3 px-4 text-right">Weight</th>
                <th className="py-3 px-4 text-right">Selling Rate/g</th>
                <th className="py-3 px-4 text-right">Making</th>
                <th className="py-3 px-4 text-right">Total Amount</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Invoice</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-[var(--text-muted)]">
                    No sale transactions found
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr
                    key={s.id}
                    className={`hover:bg-[var(--bg-table-hover)] transition-colors ${
                      s.status === "CANCELLED" ? "opacity-60 bg-red-500/5" : ""
                    }`}
                  >
                    <td className="py-3 px-4 text-[var(--text-secondary)]">
                      {formatDate(s.date)}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#C59A58]">
                      {s.invoiceNumber}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                      {s.buyerName}
                    </td>
                    <td className="py-3 px-4">
                      {s.items && s.items.length > 1 ? (
                        <span className="font-semibold text-[var(--text-primary)]">
                          {Array.from(new Set(s.items.map((item) => `${item.metal?.name || s.metal.name} ${item.purity?.label || ""}`.trim()))).join(", ")}
                        </span>
                      ) : (
                        <>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {s.metal.name}
                          </span>{" "}
                          <span className="text-[var(--text-muted)]">({s.purity.label})</span>
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[var(--text-primary)]">
                      {formatGrams(s.weightGrams)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[var(--text-secondary)]">
                      {s.rateStatus === "UNFIXED" ? (
                        <div className="flex flex-col items-end">
                          <span className="text-amber-500 font-semibold">
                            {parseFloat(s.ratePerGram) > 0 ? formatCurrency(s.ratePerGram) : "—"}
                          </span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-amber-500/10 text-amber-500 border border-amber-500/20">
                            UNFIXED
                          </span>
                        </div>
                      ) : s.items && s.items.length > 1 ? (
                        <span>Multiple</span>
                      ) : (
                        formatCurrency(s.ratePerGram)
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[var(--text-secondary)]">
                      {s.makingCharge != null && s.makingCharge !== "" ? formatCurrency(s.makingCharge) : "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[#C59A58]">
                      {s.rateStatus === "UNFIXED" && parseFloat(s.ratePerGram) === 0 ? (
                        <span className="text-amber-500 text-xs font-normal">Pending Fix</span>
                      ) : (
                        formatCurrency(s.totalAmount)
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                          isBankPurchase(s.paymentMode)
                            ? "bg-[#4D2D20]/10 text-[#7A5035] dark:text-[#E4BE85]"
                            : s.paymentMode === "CASH"
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "bg-black/5 dark:bg-white/5 text-[var(--text-secondary)]"
                        }`}
                        title={s.paymentMode}
                      >
                        {paymentOptionLabel(s.paymentMode)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {s.pendingInvoice && s.status !== "CANCELLED" ? (
                        <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                          Pending invoice
                        </span>
                      ) : isBankPurchase(s.paymentMode) && s.status !== "CANCELLED" ? (
                        <span className="text-[10px] text-[var(--text-muted)]">Not pending</span>
                      ) : (
                        <span className="text-[10px] text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          s.status === "POSTED"
                            ? "bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/20"
                            : s.status === "DRAFT"
                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                            : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
                        }`}
                      >
                        {s.status === "POSTED" ? (
                          <CheckCircle className="w-3 h-3" />
                        ) : s.status === "DRAFT" ? (
                          <Clock className="w-3 h-3" />
                        ) : (
                          <XCircle className="w-3 h-3" />
                        )}
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedSale(s)}
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[#C59A58] hover:bg-black/5 dark:hover:bg-white/5"
                          title="View Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {isBankPurchase(s.paymentMode) && s.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => togglePending(s)}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40"
                          >
                            {s.pendingInvoice ? "Clear pending" : "Mark pending"}
                          </button>
                        )}
                        {s.rateStatus === "UNFIXED" && s.status !== "CANCELLED" && (
                          <button
                            onClick={() => setFixingSale(s)}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/20 transition"
                            title="Fix price per gram at prevailing market rate"
                          >
                            <Pin className="w-3 h-3" />
                            <span>Fix Rate</span>
                          </button>
                        )}
                        {s.status === "DRAFT" && (
                          <button
                            disabled={isPending}
                            onClick={() => {
                              startTransition(async () => {
                                const res = await postSaleAction(s.id);
                                if (!res.success) setErrorMsg(res.error || "Failed to post sale");
                              });
                            }}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/30 hover:bg-green-500/20 transition"
                            title="Post sale to stock ledger"
                          >
                            <Send className="w-3 h-3" />
                            <span>Post</span>
                          </button>
                        )}
                        {s.status === "POSTED" && isAdmin && (
                          <button
                            onClick={() => setCancellingSale(s)}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-red-500/10 text-red-500 border border-red-500/30 hover:bg-red-500/20 transition"
                            title="Cancel sale and restore stock"
                          >
                            <Ban className="w-3 h-3" />
                            <span>Cancel</span>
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
                Reason for Cancellation *
              </label>
              <textarea
                rows={3}
                required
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
  const [invoiceNumber, setInvoiceNumber] = useState(
    () => `SAL-${Date.now().toString().slice(-6)}`
  );
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);

  // Buyer selection
  const prefillBuyer = buyers.find((b) => b.id === prefillRateBlock?.counterpartyId);
  const [selectedBuyerId, setSelectedBuyerId] = useState<string>(
    prefillRateBlock?.counterpartyId || ""
  );
  const [buyerName, setBuyerName] = useState(prefillBuyer?.name || "");
  const [buyerContact, setBuyerContact] = useState(prefillBuyer?.phone || "");

  // Metal & purity
  const [metalId, setMetalId] = useState(metals[0]?.id || "");
  const selectedMetal = metals.find((m) => m.id === metalId) || metals[0];
  const activePurities = selectedMetal?.purities.filter((p) => p.isActive) || [];
  const [purityId, setPurityId] = useState(activePurities[0]?.id || "");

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
    prefillRateBlock ? `Fulfilled from Rate Booking Block #${prefillRateBlock.rateBlockId}` : ""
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

  // When metal changes, reset purity
  const handleMetalChange = (newMetalId: string) => {
    setMetalId(newMetalId);
    const m = metals.find((x) => x.id === newMetalId);
    const p = m?.purities.filter((x) => x.isActive) || [];
    setPurityId(p[0]?.id || "");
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
  const selectedPurity = activePurities.find((p) => p.id === purityId);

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
    if (!buyerName.trim()) {
      onError("Buyer name is required");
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-5xl bg-[var(--bg-card)] border border-[var(--border-primary)] rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
          <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-[#C59A58]" />
            <span>New Sale Entry</span>
          </h3>
          <span className="text-xs px-2 py-0.5 rounded bg-[#C59A58]/10 text-[#C59A58] font-bold font-mono">
            {invoiceNumber}
          </span>
        </div>

        {prefillRateBlock && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-xs flex items-center justify-between">
            <span className="font-semibold">★ Fulfilling Rate Booking</span>
            <span className="font-mono">
              Locked Rate: ₹{prefillRateBlock.rate}/g | {prefillRateBlock.weight}g
            </span>
          </div>
        )}

        <div className="space-y-4 text-xs">
          {/* Invoice & Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Invoice #</label>
              <input
                type="text"
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono"
              />
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Sale Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              />
            </div>
          </div>

          {/* Buyer Select / Custom */}
          <div className="p-3.5 rounded-xl bg-black/5 dark:bg-white/5 border border-[var(--border-primary)] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--text-primary)]">Buyer / Customer Details</span>
              {buyers.length > 0 && (
                <select
                  value={selectedBuyerId}
                  onChange={(e) => handleBuyerSelect(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-lg bg-[var(--bg-card)] border border-[var(--border-primary)] text-[#C59A58] font-semibold"
                >
                  <option value="">Select Existing Customer...</option>
                  {buyers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {formatPartyLabel(b)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Buyer Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Royal Jewellers"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Contact / Phone</label>
                <input
                  type="text"
                  placeholder="e.g. 9876543210"
                  value={buyerContact}
                  onChange={(e) => setBuyerContact(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
                />
              </div>
            </div>
          </div>

          <section className="rounded-xl border border-[var(--border-primary)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-[var(--text-primary)]">Account balance</h4>
              <span className="text-[10px] text-[var(--text-muted)]">From the existing party metal and cash position</span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="rounded-lg border border-[var(--border-primary)] p-2">
                <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Gold JAMA</p>
                <p className="mt-1 font-mono font-bold text-[var(--text-primary)]">
                  {partyPosition ? formatGrams(partyPosition.gold) : "—"}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">Posted sales minus purchases, all gold purities</p>
              </div>
              <div className="rounded-lg border border-[var(--border-primary)] p-2">
                <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Silver JAMA</p>
                <p className="mt-1 font-mono font-bold text-[var(--text-primary)]">
                  {partyPosition ? formatGrams(partyPosition.silver) : "—"}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">Posted sales minus purchases, all silver purities</p>
              </div>
              <div className="rounded-lg border border-[var(--border-primary)] p-2">
                <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Previous outstanding</p>
                <p className="mt-1 font-mono font-bold text-[var(--text-primary)]">
                  {partyPosition ? formatCurrency(partyPosition.cash) : "—"}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">
                  {partyPosition ? outstandingMeaning(partyPosition.cash) : "Select a party"}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-primary)] p-2">
                <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">This sale</p>
                <p className="mt-1 font-mono font-bold text-[var(--text-primary)]">{formatCurrency(previewTotal)}</p>
                <p className="text-[10px] text-[var(--text-muted)]">Weight × rate. Making is stored separately. Payment mode does not collect this.</p>
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Resulting outstanding:{" "}
              <span className="font-mono font-bold text-[var(--text-primary)]">
                {partyPosition ? formatCurrency(new Decimal(partyPosition.cash).plus(totalAmount).toFixed(2)) : "—"}
              </span>
              {partyPosition ? ` · ${outstandingMeaning(new Decimal(partyPosition.cash).plus(totalAmount).toFixed(2))}` : ""}
              . Shop cash and bank are not included.
            </p>
          </section>

          <section className="rounded-xl border border-[var(--border-primary)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-[var(--text-primary)]">Previous item-wise making</h4>
              <Link href="/reports/making-changes" className="text-[10px] font-semibold text-[#C59A58] hover:underline">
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
                      <th className="py-1 pr-2">Item</th>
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
                        <td className="py-1.5 pr-2">{item?.itemName || `${item?.metal?.code || sale.metal.code} ${item?.metal?.name || sale.metal.name}`}</td>
                        <td className="py-1.5 pr-2">{item?.purity?.label || sale.purity.label} ({Number(item?.purity?.fineness || sale.purity.fineness).toFixed(4)})</td>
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

          <section className="rounded-xl border border-[var(--border-primary)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-[var(--text-primary)]">Item details</h4>
              <span className="text-[10px] text-[var(--text-muted)]">{lines.length} item{lines.length === 1 ? "" : "s"} on this invoice</span>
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
                      <th className="py-1 pr-2">Code</th>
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
                          <td className="py-1.5 pr-2 font-mono">{line.itemCode || metal?.code || "—"}</td>
                          <td className="py-1.5 pr-2">{line.itemName || metal?.name}{line.origin ? ` · ${line.origin}` : ""}</td>
                          <td className="py-1.5 pr-2">{metal?.name} {purity?.label}</td>
                          <td className="py-1.5 pr-2 font-mono">{purity ? Number(purity.fineness).toFixed(4) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{formatGrams(line.weightGrams)}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{line.bookingRatePerGram ? formatCurrency(line.bookingRatePerGram) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{parseFloat(line.ratePerGram) > 0 ? formatCurrency(line.ratePerGram) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{line.makingCharge ? formatCurrency(line.makingCharge) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{line.discountAmount ? formatCurrency(line.discountAmount) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{line.otherCharges ? formatCurrency(line.otherCharges) : "—"}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{formatCurrency(lineAmount(line).toFixed(2))}</td>
                          <td className="py-1.5 text-right whitespace-nowrap">
                            <button type="button" className="mr-2 font-semibold text-[#C59A58]" onClick={() => {
                              setEditingIndex(index);
                              setItemCode(line.itemCode);
                              setItemName(line.itemName);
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

          {/* Metal & Purity Selection */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Precious Metal</label>
              <select
                value={metalId}
                onChange={(e) => handleMetalChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              >
                {metals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Purity</label>
              <select
                value={purityId}
                onChange={(e) => setPurityId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              >
                {activePurities.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} (Fineness: {Number(p.fineness).toFixed(4)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Item code</label>
              <input
                type="text"
                value={itemCode}
                placeholder={selectedMetal?.code || "Item code"}
                onChange={(e) => setItemCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono"
              />
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Item name</label>
              <input
                type="text"
                value={itemName}
                placeholder={`${selectedMetal?.name || "Item"} ${selectedPurity?.label || ""}`.trim()}
                onChange={(e) => setItemName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Item code</span>
              <span className="font-mono font-semibold">{itemCode || selectedMetal?.code || "—"}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Item name</span>
              <span className="font-semibold">{itemName || `${selectedMetal?.name || "—"} ${selectedPurity?.label || ""}`}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Touch</span>
              <span className="font-mono">{selectedPurity ? Number(selectedPurity.fineness).toFixed(4) : "—"}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Booking rate</span>
              <span className="font-mono">{prefillRateBlock?.rate ? formatCurrency(prefillRateBlock.rate) : "—"}</span>
            </div>
          </div>

          {/* Live Available Stock Badge */}
          <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-blue-500" />
              <span className="font-semibold text-[var(--text-secondary)]">
                Available Stock ({selectedMetal?.name} - {activePurities.find((p) => p.id === purityId)?.label}):
              </span>
            </div>
            <div className="flex items-center gap-1 font-mono font-bold text-xs text-blue-600 dark:text-blue-400">
              {checkingStock ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <span>{formatGrams(availableStockGrams)}</span>
              )}
            </div>
          </div>

          {/* Rate Type Selector */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-[var(--text-secondary)]">Rate Agreement Type</label>
            <div className="flex items-center gap-2 bg-black/5 dark:bg-white/5 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setRateType("FIXED")}
                className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition ${
                  rateType === "FIXED"
                    ? "bg-[var(--bg-card)] shadow-xs text-[#C59A58]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Fixed Rate Deal
              </button>
              <button
                type="button"
                onClick={() => setRateType("UNFIXED")}
                className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition ${
                  rateType === "UNFIXED"
                    ? "bg-[var(--bg-card)] shadow-xs text-amber-500"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Unfixed Rate Deal (Fix Later)
              </button>
            </div>
            {rateType === "UNFIXED" && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-600 dark:text-amber-400">
                <span className="font-bold block mb-0.5">Unfixed Rate Agreement</span>
                <p className="text-[11px] leading-relaxed">
                  Physical metal is immediately delivered and deducted from your stock ledger (-grams). The final price per gram can be fixed later at prevailing market rates.
                </p>
              </div>
            )}
          </div>

          {/* Weight & Rate */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Sale Weight (Grams) *</label>
              <input
                type="text"
                required
                placeholder="e.g. 20.0000"
                value={weightGrams}
                onChange={(e) => setWeightGrams(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border font-mono ${
                  isInsufficient
                    ? "border-red-500 focus:border-red-500 text-red-500"
                    : "border-[var(--border-primary)] text-[var(--text-primary)]"
                }`}
              />
              {isInsufficient && (
                <p className="mt-1 text-[11px] font-semibold text-red-500 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  <span>Exceeds available stock ({formatGrams(availableStockGrams)})</span>
                </p>
              )}
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">
                {rateType === "FIXED" ? "Shop rate / g (₹) *" : "Provisional shop rate / g (₹, Optional)"}
              </label>
              <input
                type="text"
                required={rateType === "FIXED"}
                placeholder={rateType === "FIXED" ? "e.g. 7450.00" : "Optional estimate"}
                value={ratePerGram}
                onChange={(e) => setRatePerGram(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono"
              />
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Making charge (₹)</label>
              <input
                type="text"
                placeholder="Stored. Not in the invoice total"
                value={makingCharge}
                onChange={(e) => setMakingCharge(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Booking rate / g (₹)</label>
              <input type="text" value={bookingRate} onChange={(e) => setBookingRate(e.target.value)} placeholder="From a booking, or entered here" className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono" />
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Origin</label>
              <input type="text" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="e.g. Counter, booking, job work" className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]" />
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Discount (₹)</label>
              <input type="text" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} placeholder="Stored. Not deducted yet" className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono" />
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Other charges (₹)</label>
              <input type="text" value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} placeholder="Stored. Not added yet" className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono" />
            </div>
          </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Quantity</label>
              <input type="text" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono" />
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Unit</label>
              <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="pc, g" className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]" />
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Calculated weight (g)</label>
              <input type="text" value={calculatedWeight} onChange={(e) => setCalculatedWeight(e.target.value)} placeholder="Stored. Does not replace sale weight" className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono" />
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">TDS (₹)</label>
              <input type="text" value={tdsAmount} onChange={(e) => setTdsAmount(e.target.value)} placeholder="Stored. Not deducted" className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] font-mono" />
            </div>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            The invoice total is weight × shop rate. Making, discount, other charges, and TDS are stored and are not applied. GST and TCS are not on the invoice. Calculated weight does not replace the weight used for stock.
          </p>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={rememberLine}
              className="px-3 py-1.5 rounded-lg border border-[#C59A58] text-[#C59A58] font-semibold"
            >
              {editingIndex == null ? "Add Item" : "Update Item"}
            </button>
          </div>

          {/* Total Preview Pill */}
          <div className="p-3 rounded-xl bg-[#C59A58]/10 border border-[#C59A58]/30 flex items-center justify-between">
            <span className="font-semibold text-[var(--text-secondary)]">
              {rateType === "FIXED" ? "Calculated Sale Total:" : "Provisional Receivable Total:"}
            </span>
            <span className="font-mono font-bold text-sm text-[#C59A58]">
              {rateType === "UNFIXED" && totalAmount.lte(0) ? "Awaiting Price Fix" : formatCurrency(previewTotal)}
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Total weight</span>
              <span className="font-mono font-bold">{formatGrams(totalWeight.toFixed(4))}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Total amount</span>
              <span className="font-mono font-bold">{formatCurrency(previewTotal)}</span>
              <span className="block text-[10px] text-[var(--text-muted)]">Sum of each item weight × shop rate</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Total making charge</span>
              <span className="font-mono">{totalMaking.gt(0) ? formatCurrency(totalMaking.toFixed(2)) : "—"}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Cash amount</span>
              <span className="font-mono">{paymentMode === "CASH" ? formatCurrency(previewTotal) : "—"}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Final amount</span>
              <span className="font-mono font-bold text-[#C59A58]">
                {rateType === "UNFIXED" && totalAmount.lte(0) ? "Awaiting price fix" : formatCurrency(previewTotal)}
              </span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Charges</span>
              <span className="font-mono">{totalMaking.gt(0) ? formatCurrency(totalMaking.toFixed(2)) : "—"}</span>
              <span className="block text-[10px] text-[var(--text-muted)]">The stored making charge</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Discount</span>
              <span className="font-mono">{summaryLines.some((line) => line.discountAmount.trim()) ? "Stored, not deducted" : "—"}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Origin</span>
              <span>{summaryLines.map((line) => line.origin.trim()).filter(Boolean).join(", ") || "—"}</span>
            </div>
          </div>

          {/* Payment & Notes */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Cash or bank</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              >
                <option value="CASH">CASH</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">BANK TRANSFER (RTGS/NEFT)</option>
                <option value="CARD">CARD</option>
                <option value="CHEQUE">CHEQUE</option>
                <option value="OTHER">OTHER</option>
              </select>
            </div>
            <div>
              <label className="block mb-1 font-semibold text-[var(--text-secondary)]">Note</label>
              <input
                type="text"
                placeholder="e.g. Counter sale delivery receipt"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Metal</span>
              <span className="font-semibold">{selectedMetal?.name || "—"}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Cash amount</span>
              <span className="font-mono">{paymentMode === "CASH" ? formatCurrency(previewTotal) : "—"}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Bank amount</span>
              <span className="font-mono">{paymentMode === "BANK_TRANSFER" ? formatCurrency(previewTotal) : "—"}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">Other charges</span>
              <span className="font-mono">{summaryLines.some((line) => line.otherCharges.trim()) ? "Stored, not added" : "—"}</span>
            </div>
            <div className="rounded-lg border border-[var(--border-primary)] px-2 py-1.5">
              <span className="block text-[var(--text-muted)]">TDS amount</span>
              <span>Not stored</span>
            </div>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Cash amount and bank amount show the invoice total for the selected payment mode. The mode does not post money. A bank sale is not pending until you mark it on the register.
          </p>

          <section className="rounded-xl border border-[var(--border-primary)] p-3 space-y-2">
            <h4 className="font-bold text-[var(--text-primary)]">Sell bookings</h4>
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
                              className="font-semibold text-[#C59A58]"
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

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-3 border-t border-[var(--border-primary)]">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2 rounded-xl border border-[var(--border-primary)] font-semibold text-[var(--text-secondary)] hover:bg-black/5"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSave(false)}
              className="w-full sm:w-auto px-4 py-2 rounded-xl border border-[#C59A58] text-[#C59A58] font-semibold hover:bg-[#C59A58]/10 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSave(true)}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#C59A58] text-white font-semibold hover:bg-[#af813a] disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save & Post to Ledger
            </button>
          </div>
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
}: {
  sale: SaleRow;
  onClose: () => void;
  onFixRate?: () => void;
}) {
  const [trail, setTrail] = useState<{ previous: string; current: string; resulting: string } | null>(null);
  const [received, setReceived] = useState("0.00");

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
    ? `/payments?receive=1&party=${encodeURIComponent(sale.counterpartyId)}&sale=${encodeURIComponent(sale.id)}&mode=${sale.paymentMode === "CASH" ? "CASH" : sale.paymentMode === "UPI" ? "UPI" : sale.paymentMode === "CHEQUE" ? "CHEQUE" : "BANK_TRANSFER"}`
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
              Agreed Selling Rate / Gram (₹) *
            </label>
            <input
              type="text"
              required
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
