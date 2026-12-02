"use client";

import React, { useEffect, useState, useTransition } from "react";
import Decimal from "decimal.js";
import Link from "next/link";
import {
  ShoppingCart,
  Plus,
  Search,
  CheckCircle,
  Clock,
  XCircle,
  Pencil,
  Send,
  Ban,
  Loader2,
  DollarSign,
  Scale,
  Pin,
  IndianRupee,
  Landmark,
} from "lucide-react";
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange } from "@/shared/utils/dates";
import {
  createPurchaseDraftAction,
  postPurchaseAction,
  createAndPostPurchaseAction,
  cancelPurchaseAction,
  fixPurchaseRateAction,
  setPurchasePendingInvoiceAction,
  updatePurchaseAction,
} from "@/backend/actions/purchase-actions";
import { getPartyDualBalanceAction } from "@/backend/actions/settlement-actions";
import { outstandingMeaning } from "@/shared/domain/outstanding-sign";
import { formatCurrency, formatGrams, formatDate } from "@/shared/utils/helpers";
import {
  isBankPurchase,
  paymentOptionLabel,
  summarizePurchases,
} from "@/shared/utils/purchase-summary";
import {
  PURCHASE_FULFILLMENT_OPTIONS,
  fulfillmentKeyFromFlags,
  fulfillmentLabel,
  type PurchaseFulfillmentKey,
} from "@/shared/utils/purchase-fulfillment";
import type { PaymentMode, TransactionStatus } from "@/backend/db/types";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";
import { useSuggestedVoucher } from "@/frontend/hooks/use-suggested-voucher";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";

interface PurchaseRow {
  id: string;
  invoiceNumber: string;
  date: string | Date;
  supplierName: string;
  supplierContact?: string | null;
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
}

interface PurchasesClientProps {
  initialPurchases: PurchaseRow[];
  metals: Array<{
    id: string;
    name: string;
    code: string;
    purities: Array<{ id: string; label: string; fineness: string; isActive: boolean }>;
  }>;
  suppliers: Array<{ id: string; name: string; phone?: string | null; serialNumber?: string | null; alias?: string | null }>;
  userRole: "ADMIN" | "STAFF";
}

export function PurchasesClient({
  initialPurchases,
  metals,
  suppliers,
  userRole,
}: PurchasesClientProps) {
  const [purchases, setPurchases] = useState(initialPurchases);
  useEffect(() => {
    setPurchases(initialPurchases);
  }, [initialPurchases]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [metalFilter, setMetalFilter] = useState<string>("ALL");
  const { dateFrom, dateTo } = useUrlDateRange();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modals
  const [showNewModal, setShowNewModal] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState<PurchaseRow | null>(null);
  const [cancellingPurchase, setCancellingPurchase] = useState<PurchaseRow | null>(null);
  const [fixingPurchase, setFixingPurchase] = useState<PurchaseRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const isAdmin = userRole === "ADMIN";

  useEffect(() => {
    setPurchases(initialPurchases);
  }, [initialPurchases]);

  const filtered = purchases.filter((p) => {
    const matchesSearch =
      p.invoiceNumber.toLowerCase().includes(search.toLowerCase()) ||
      p.supplierName.toLowerCase().includes(search.toLowerCase());

    const matchesStatus = statusFilter === "ALL" || p.status === statusFilter;
    const matchesMetal = metalFilter === "ALL" || p.metalId === metalFilter;
    const matchesDate = inDateRange(p.date, dateFrom, dateTo);

    return matchesSearch && matchesStatus && matchesMetal && matchesDate;
  });

  const summary = summarizePurchases(filtered);

  const togglePending = (purchase: PurchaseRow) => {
    startTransition(async () => {
      const next = !purchase.pendingInvoice;
      const res = await setPurchasePendingInvoiceAction(purchase.id, next);
      if (!res.success) {
        setErrorMsg(res.error || "Could not update the pending invoice flag");
        return;
      }
      setPurchases((current) =>
        current.map((row) => (row.id === purchase.id ? { ...row, pendingInvoice: next } : row))
      );
      setSelectedPurchase((current) =>
        current && current.id === purchase.id ? { ...current, pendingInvoice: next } : current
      );
    });
  };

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
          Record purchases with vendors. Draft → post to stock. Fix unfixed rates when agreed.
        </p>
        <button
          onClick={() => setShowNewModal(true)}
          className="btn-gold inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          New Purchase
        </button>
      </div>

      <GsKpiGrid cols={5}>
        <GsKpiCard
          label="Items"
          value={summary.activeCount}
          sub={`${filtered.length} in filtered list`}
          icon={ShoppingCart}
          tone="gold"
        />
        <GsKpiCard
          label="Total inward wt"
          value={`${formatGrams(summary.weightTotal)}`}
          sub="Active purchases only"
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
          value={`${formatCurrency(summary.averageRate)}/g`}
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

      {/* Compact filter row — fixed widths so .input-gold width:100% does not stack full-bleed */}
      <div className="flex flex-wrap items-center gap-2">
        <DateFilterBar className="shrink-0" />
        <div className="relative w-52 shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-[var(--brown-light)]" />
          <input
            type="text"
            placeholder="Search invoice or vendor"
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

      {/* Purchases Register Table */}
      <div className="overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex items-center justify-between border-b border-[var(--gs-border)] px-4 py-3">
          <h2 className="text-sm font-bold text-[var(--brown)]">Purchase register</h2>
          <span className="rounded-full bg-[var(--cream-dark)] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
            Showing {filtered.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full min-w-[56rem] text-left text-[11px]">
            <thead>
              <tr>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Date</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Invoice</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Vendor</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Metal</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Wt</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Rate/g</th>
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
                  <td colSpan={11} className="p-8 text-center text-xs text-[var(--text-muted)]">
                    No purchase transactions found. Add a purchase to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => p.status !== "CANCELLED" && setSelectedPurchase(p)}
                    className={`border-t border-[var(--gs-border)] transition-colors ${
                      p.status === "CANCELLED"
                        ? "opacity-60 bg-red-500/5"
                        : "cursor-pointer hover:bg-[var(--cream)]/60"
                    }`}
                  >
                    <td className="whitespace-nowrap px-2 py-2 text-[var(--text-secondary)]">
                      {formatDate(p.date)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 font-mono text-[11px] font-bold text-[var(--gs-primary)]">
                      {p.invoiceNumber}
                    </td>
                    <td className="max-w-[7.5rem] truncate px-2 py-2 font-semibold text-[var(--text-primary)]" title={p.supplierName}>
                      {p.supplierName}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      <span className="font-semibold text-[var(--text-primary)]">{p.metal.name}</span>
                      <span className="text-[var(--text-muted)]"> · {p.purity.label}</span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-semibold text-amber-800">
                      {formatGrams(p.weightGrams)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[var(--text-secondary)]">
                      {p.rateStatus === "UNFIXED" ? (
                        <span className="inline-flex items-center justify-end gap-1">
                          <span className="font-semibold text-amber-600">
                            {parseFloat(p.ratePerGram) > 0 ? formatCurrency(p.ratePerGram) : "—"}
                          </span>
                          <span className="rounded bg-amber-500/10 px-1 py-px text-[9px] font-bold uppercase text-amber-600">
                            Unfix
                          </span>
                        </span>
                      ) : (
                        formatCurrency(p.ratePerGram)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-bold text-green-800">
                      {p.rateStatus === "UNFIXED" && parseFloat(p.ratePerGram) === 0 ? (
                        <span className="text-[10px] font-semibold text-amber-600">Awaiting fix</span>
                      ) : (
                        formatCurrency(p.totalAmount)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      {/* Bank · Pending = bank transfer flagged as pending invoice (awaiting clearance / report) */}
                      <span
                        className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          p.pendingInvoice && p.status !== "CANCELLED"
                            ? "bg-amber-500/15 text-amber-800"
                            : isBankPurchase(p.paymentMode)
                            ? "bg-[var(--brown)]/10 text-[var(--brown)]"
                            : p.paymentMode === "CASH"
                            ? "bg-emerald-500/10 text-emerald-700"
                            : "bg-[var(--cream-dark)] text-[var(--text-secondary)]"
                        }`}
                        title={
                          p.pendingInvoice && p.status !== "CANCELLED"
                            ? "Bank invoice marked pending — appears on Pending Invoices report. Clear when settled."
                            : paymentOptionLabel(p.paymentMode)
                        }
                      >
                        {paymentOptionLabel(p.paymentMode)}
                        {p.pendingInvoice && p.status !== "CANCELLED" ? " · Pending" : ""}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          p.status === "POSTED"
                            ? "border border-green-500/20 bg-green-500/10 text-green-600"
                            : p.status === "DRAFT"
                            ? "border border-amber-500/20 bg-amber-500/10 text-amber-600"
                            : "border border-red-500/20 bg-red-500/10 text-red-600"
                        }`}
                      >
                        {p.status === "POSTED" ? (
                          <CheckCircle className="h-3 w-3 shrink-0" />
                        ) : p.status === "DRAFT" ? (
                          <Clock className="h-3 w-3 shrink-0" />
                        ) : (
                          <XCircle className="h-3 w-3 shrink-0" />
                        )}
                        {p.status === "POSTED" ? "Posted" : p.status === "DRAFT" ? "Draft" : "Cancel"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2" onClick={(e) => e.stopPropagation()}>
                      {p.status === "CANCELLED" ? (
                        <span className="text-[10px] font-bold text-red-600">Cancelled</span>
                      ) : (
                        <select
                          value={fulfillmentKeyFromFlags(!!p.paymentDone, !!p.deliveryDone)}
                          disabled={isPending}
                          onChange={(e) => {
                            const key = e.target.value as PurchaseFulfillmentKey;
                            startTransition(async () => {
                              const res = await updatePurchaseAction({
                                id: p.id,
                                fulfillmentKey: key,
                              });
                              if (!res.success) {
                                setErrorMsg(res.error || "Failed to update status");
                                return;
                              }
                              const flags = PURCHASE_FULFILLMENT_OPTIONS.find((o) => o.key === key)!;
                              setPurchases((current) =>
                                current.map((row) =>
                                  row.id === p.id
                                    ? {
                                        ...row,
                                        paymentDone: flags.paymentDone,
                                        deliveryDone: flags.deliveryDone,
                                      }
                                    : row,
                                ),
                              );
                            });
                          }}
                          className="input-gold !w-auto min-w-0 py-1 pl-1.5 pr-1 text-[10px] font-semibold"
                          title={fulfillmentLabel(!!p.paymentDone, !!p.deliveryDone)}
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
                          onClick={() => setSelectedPurchase(p)}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)]"
                          title="Edit purchase"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {isBankPurchase(p.paymentMode) && p.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => togglePending(p)}
                            className="inline-flex h-6 shrink-0 items-center rounded-md border border-amber-500/30 px-1.5 text-[9px] font-bold text-amber-700 hover:bg-amber-500/10 disabled:opacity-40"
                            title={
                              p.pendingInvoice
                                ? "Clear pending invoice flag"
                                : "Mark as pending bank invoice"
                            }
                          >
                            {p.pendingInvoice ? "Clear" : "Pend"}
                          </button>
                        )}
                        {p.rateStatus === "UNFIXED" && p.status !== "CANCELLED" && (
                          <button
                            type="button"
                            onClick={() => setFixingPurchase(p)}
                            className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 text-[9px] font-bold text-amber-600 hover:bg-amber-500/20"
                            title="Fix rate"
                          >
                            <Pin className="h-3 w-3 shrink-0" />
                            Fix
                          </button>
                        )}
                        {p.status === "DRAFT" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              startTransition(async () => {
                                const res = await postPurchaseAction(p.id);
                                if (!res.success) setErrorMsg(res.error || "Failed to post purchase");
                              });
                            }}
                            className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-green-500/30 bg-green-500/10 px-1.5 text-[9px] font-bold text-green-600 hover:bg-green-500/20"
                            title="Post to ledger"
                          >
                            <Send className="h-3 w-3 shrink-0" />
                            Post
                          </button>
                        )}
                        {p.status === "POSTED" && isAdmin && (
                          <button
                            type="button"
                            onClick={() => setCancellingPurchase(p)}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-red-500/30 bg-red-500/10 text-red-500 hover:bg-red-500/20"
                            title="Cancel purchase"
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

      {/* New Purchase Modal */}
      {showNewModal && (
        <NewPurchaseModal
          metals={metals}
          suppliers={suppliers}
          onClose={() => setShowNewModal(false)}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}

      {/* Full edit modal */}
      {selectedPurchase && (
        <EditPurchaseModal
          purchase={selectedPurchase}
          metals={metals}
          suppliers={suppliers}
          onClose={() => setSelectedPurchase(null)}
          onError={(msg) => setErrorMsg(msg)}
          onSaved={(updated) => {
            setPurchases((current) =>
              current.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)),
            );
            setSelectedPurchase(null);
          }}
          onFixRate={() => {
            setFixingPurchase(selectedPurchase);
            setSelectedPurchase(null);
          }}
        />
      )}

      {/* Cancel Reason Modal */}
      {cancellingPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-primary)] rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-red-500 flex items-center gap-2">
              <Ban className="w-4 h-4" />
              <span>Cancel Purchase {cancellingPurchase.invoiceNumber}</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              This action will reverse the physical stock (+{formatGrams(cancellingPurchase.weightGrams)})
              by creating an immutable PURCHASE_CANCEL movement in the ledger.
            </p>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Reason for Cancellation
              </label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Invoiced in error, return to supplier, weight discrepancy"
                className="w-full p-2.5 text-xs rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCancellingPurchase(null);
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
                    const res = await cancelPurchaseAction({
                      id: cancellingPurchase.id,
                      reason: cancelReason,
                    });
                    if (res.success) {
                      setCancellingPurchase(null);
                      setCancelReason("");
                    } else {
                      setErrorMsg(res.error || "Failed to cancel purchase");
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
      {fixingPurchase && (
        <FixRateModal
          item={fixingPurchase}
          onClose={() => setFixingPurchase(null)}
          onSuccess={() => {
            setFixingPurchase(null);
          }}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// New Purchase Modal
// ---------------------------------------------------------------------------

function NewPurchaseModal({
  metals,
  suppliers,
  onClose,
  onError,
}: {
  metals: PurchasesClientProps["metals"];
  suppliers: PurchasesClientProps["suppliers"];
  onClose: () => void;
  onError: (msg: string) => void;
}) {
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const {
    value: invoiceNumber,
    setValue: setInvoiceNumber,
  } = useSuggestedVoucher(VOUCHER_PREFIX.PURCHASE, date);

  // Supplier selection
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("");
  const [supplierName, setSupplierName] = useState("");
  const [supplierContact, setSupplierContact] = useState("");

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

  // Weight & rate
  const [rateType, setRateType] = useState<"FIXED" | "UNFIXED">("FIXED");
  const [weightGrams, setWeightGrams] = useState("");
  const [ratePerGram, setRatePerGram] = useState("");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("CASH");
  const [notes, setNotes] = useState("");
  const [partyCash, setPartyCash] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selectedSupplierId) {
      setPartyCash(null);
      return;
    }
    let current = true;
    void getPartyDualBalanceAction(selectedSupplierId).then((res) => {
      if (!current) return;
      setPartyCash(res.success && res.data ? new Decimal(res.data.cashOutstanding?.netOutstanding || 0).toFixed(2) : null);
    });
    return () => {
      current = false;
    };
  }, [selectedSupplierId]);

  const purchaseAmount = (() => {
    const weight = new Decimal(weightGrams || 0);
    const rate = new Decimal(ratePerGram || 0);
    if (weight.lte(0) || rate.lte(0)) return new Decimal(0);
    return weight.times(rate).toDecimalPlaces(2);
  })();
  const resultingCash = partyCash == null ? null : new Decimal(partyCash).minus(purchaseAmount);

  // When metal changes, reset purity to Gold Shop default (22K / 92.5)
  const handleMetalChange = (newMetalId: string) => {
    setMetalId(newMetalId);
    const m = metals.find((x) => x.id === newMetalId);
    const p = m?.purities.filter((x) => x.isActive) || [];
    setMetalPurities(p);
    setPurityId(defaultPurityId(p, m?.code));
  };

  // When supplier dropdown changes
  const handleSupplierSelect = (id: string) => {
    setSelectedSupplierId(id);
    if (id) {
      const s = suppliers.find((x) => x.id === id);
      if (s) {
        setSupplierName(s.name);
        setSupplierContact(s.phone || "");
      }
    } else {
      setSupplierName("");
      setSupplierContact("");
    }
  };

  // Preview total
  const weightNum = parseFloat(weightGrams) || 0;
  const rateNum = parseFloat(ratePerGram) || 0;
  const previewTotal = weightNum > 0 && rateNum > 0 ? (weightNum * rateNum).toFixed(2) : "0.00";

  const handleSave = async (postImmediately: boolean) => {
    if (!selectedSupplierId || !supplierName.trim()) {
      onError("Please select a vendor");
      return;
    }
    if (!purityId) {
      onError("Please select an active purity");
      return;
    }
    if (weightNum <= 0) {
      onError("Weight must be greater than 0");
      return;
    }
    if (rateType === "FIXED" && rateNum <= 0) {
      onError("Rate per gram must be greater than 0 for fixed purchases");
      return;
    }

    setLoading(true);
    const payload = {
      invoiceNumber: invoiceNumber.trim(),
      date: new Date(date),
      supplierName: supplierName.trim(),
      supplierContact: supplierContact.trim() || undefined,
      counterpartyId: selectedSupplierId || undefined,
      metalId,
      purityId,
      weightGrams,
      rateType,
      ratePerGram: rateNum > 0 ? ratePerGram : "0",
      paymentMode,
      notes: notes.trim() || undefined,
    };

    const res = postImmediately
      ? await createAndPostPurchaseAction(payload)
      : await createPurchaseDraftAction(payload);

    setLoading(false);
    if (res.success) {
      onClose();
    } else {
      onError(res.error || "Failed to create purchase");
    }
  };

  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="flex max-h-[min(95vh,calc(100dvh-2rem))] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] shadow-2xl">
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-xl font-bold text-[var(--text-primary)]">New Purchase</h3>
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
              Record metal received from a vendor
            </p>
          </div>
          <span className="shrink-0 rounded bg-[var(--gs-primary)]/10 px-2 py-0.5 font-mono text-xs font-bold text-[var(--gs-primary)]">
            {invoiceNumber}
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Invoice
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Purchase Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="input-gold w-full text-sm"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Vendor
            </label>
            <select
              value={selectedSupplierId}
              onChange={(e) => handleSupplierSelect(e.target.value)}
              className="input-gold w-full text-sm"
              required
            >
              <option value="">Select vendor...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Metal
              </label>
              <select
                value={metalId}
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
              <MetalPurityField
                metalId={metalId}
                metalCode={selectedMetal?.code}
                purities={metalPurities}
                value={purityId}
                onChange={(id) => setPurityId(id)}
                onPuritiesChange={setMetalPurities}
                className="input-gold w-full text-sm"
                required
              />
            </div>
          </div>

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Rate Agreement
            </label>
            <div className="flex w-full items-center gap-1 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-1">
              <button
                type="button"
                onClick={() => setRateType("FIXED")}
                className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                  rateType === "FIXED"
                    ? "bg-[var(--gs-primary)] text-white"
                    : "text-[var(--brown)] hover:bg-white/60"
                }`}
              >
                Fixed Rate Deal
              </button>
              <button
                type="button"
                onClick={() => setRateType("UNFIXED")}
                className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                  rateType === "UNFIXED"
                    ? "bg-amber-500 text-white"
                    : "text-[var(--brown)] hover:bg-white/60"
                }`}
              >
                Unfixed (Fix Later)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Weight (Grams)
              </label>
              <input
                type="text"
                placeholder="e.g. 50.0000"
                value={weightGrams}
                onChange={(e) => setWeightGrams(e.target.value)}
                className="input-gold w-full border-amber-300 bg-amber-50 font-mono text-sm text-amber-800"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                {rateType === "FIXED" ? "Purchase Rate / g (₹)" : "Provisional Rate / g (₹)"}
              </label>
              <input
                type="text"
                placeholder={rateType === "FIXED" ? "e.g. 7200.00" : "Optional estimate"}
                value={ratePerGram}
                onChange={(e) => setRatePerGram(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
          </div>

          <div className="flex w-full items-center justify-between rounded-xl border border-green-300 bg-green-50 px-3.5 py-3">
            <span className="font-semibold text-green-800">
              {rateType === "FIXED" ? "Purchase Total" : "Provisional Total"}
            </span>
            <span className="font-mono text-sm font-bold text-green-800">
              {rateType === "UNFIXED" && rateNum === 0 ? "Awaiting Price Fix" : formatCurrency(previewTotal)}
            </span>
          </div>

          <div
            className="rounded-xl border p-3.5"
            style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
          >
            <h4 className="mb-2 text-xs font-bold uppercase" style={{ color: "#9a7209" }}>
              Outstanding
            </h4>
            <div className="grid grid-cols-3 gap-2">
              <div className="min-w-0 rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] p-2">
                <p className="text-[10px] font-bold uppercase text-[var(--brown-light)]">Previous</p>
                <p className="mt-1 truncate font-mono text-sm font-bold text-[var(--text-primary)]">
                  {partyCash == null ? "—" : formatCurrency(partyCash)}
                </p>
                {partyCash != null && (
                  <p className="truncate text-[10px] text-[var(--text-muted)]">
                    {outstandingMeaning(partyCash)}
                  </p>
                )}
              </div>
              <div className="min-w-0 rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] p-2">
                <p className="text-[10px] font-bold uppercase text-[var(--brown-light)]">This purchase</p>
                <p className="mt-1 truncate font-mono text-sm font-bold text-[var(--text-primary)]">
                  {formatCurrency(purchaseAmount.toFixed(2))}
                </p>
              </div>
              <div className="min-w-0 rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] p-2">
                <p className="text-[10px] font-bold uppercase text-[var(--brown-light)]">Resulting</p>
                <p className="mt-1 truncate font-mono text-sm font-bold text-[var(--text-primary)]">
                  {resultingCash == null ? "—" : formatCurrency(resultingCash.toFixed(2))}
                </p>
                {resultingCash != null && (
                  <p className="truncate text-[10px] text-[var(--text-muted)]">
                    {outstandingMeaning(resultingCash.toFixed(2))}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="input-gold w-full text-sm"
              >
                <option value="CASH">CASH</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">BANK TRANSFER (RTGS/NEFT)</option>
                <option value="CARD">CARD</option>
                <option value="OTHER">OTHER</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Notes / Reference
              </label>
              <input
                type="text"
                placeholder="e.g. Bank ref #12345"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input-gold w-full text-sm"
              />
            </div>
          </div>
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
          <button
            type="button"
            disabled={loading}
            onClick={() => handleSave(false)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--gs-primary)] px-4 py-2.5 text-sm font-bold text-[var(--gs-primary)] hover:bg-[var(--gs-primary)]/10 disabled:opacity-50 sm:w-auto"
          >
            Save as Draft
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleSave(true)}
            className="btn-gold flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50 sm:w-auto"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save & Post to Ledger
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Edit Purchase Modal (full edit)
// ---------------------------------------------------------------------------

function EditPurchaseModal({
  purchase,
  metals,
  suppliers,
  onClose,
  onError,
  onSaved,
  onFixRate,
}: {
  purchase: PurchaseRow;
  metals: PurchasesClientProps["metals"];
  suppliers: PurchasesClientProps["suppliers"];
  onClose: () => void;
  onError: (msg: string) => void;
  onSaved: (updated: PurchaseRow) => void;
  onFixRate?: () => void;
}) {
  const isDraft = purchase.status === "DRAFT";
  const rateLocked = purchase.rateStatus === "FIXED";
  const locked = purchase.status === "CANCELLED";

  const [invoiceNumber, setInvoiceNumber] = useState(purchase.invoiceNumber);
  const [date, setDate] = useState(
    () => new Date(purchase.date).toISOString().split("T")[0],
  );
  const [selectedSupplierId, setSelectedSupplierId] = useState(purchase.counterpartyId || "");
  const [supplierName, setSupplierName] = useState(purchase.supplierName);
  const [supplierContact, setSupplierContact] = useState(purchase.supplierContact || "");
  const [metalId, setMetalId] = useState(purchase.metalId);
  const selectedMetal = metals.find((m) => m.id === metalId) || metals[0];
  const [metalPurities, setMetalPurities] = useState<PurityRow[]>(
    () => selectedMetal?.purities.filter((p) => p.isActive) || [],
  );
  const [purityId, setPurityId] = useState(purchase.purityId);
  const [weightGrams, setWeightGrams] = useState(purchase.weightGrams);
  const [ratePerGram, setRatePerGram] = useState(purchase.ratePerGram);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(purchase.paymentMode);
  const [notes, setNotes] = useState(purchase.notes || "");
  const [fulfillmentKey, setFulfillmentKey] = useState<PurchaseFulfillmentKey>(
    fulfillmentKeyFromFlags(!!purchase.paymentDone, !!purchase.deliveryDone),
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const next = selectedMetal?.purities.filter((p) => p.isActive) || [];
    setMetalPurities(next);
    setPurityId((prev) =>
      next.some((p) => p.id === prev) ? prev : defaultPurityId(next, selectedMetal?.code),
    );
  }, [metalId, selectedMetal]);

  const weightNum = parseFloat(weightGrams) || 0;
  const rateNum = parseFloat(ratePerGram) || 0;
  const previewTotal =
    weightNum > 0 && rateNum > 0 ? (weightNum * rateNum).toFixed(2) : purchase.totalAmount;

  const handleSupplierSelect = (id: string) => {
    setSelectedSupplierId(id);
    const s = suppliers.find((x) => x.id === id);
    if (s) {
      setSupplierName(s.name);
      setSupplierContact(s.phone || "");
    }
  };

  const handleMetalChange = (newMetalId: string) => {
    if (!isDraft) return;
    setMetalId(newMetalId);
    const m = metals.find((x) => x.id === newMetalId);
    const p = m?.purities.filter((x) => x.isActive) || [];
    setMetalPurities(p);
    setPurityId(defaultPurityId(p, m?.code));
  };

  const handleSave = async () => {
    if (locked) return;
    if (!supplierName.trim()) {
      onError("Please select a vendor");
      return;
    }
    if (isDraft && weightNum <= 0) {
      onError("Weight must be greater than 0");
      return;
    }
    setLoading(true);
    const res = await updatePurchaseAction({
      id: purchase.id,
      invoiceNumber: invoiceNumber.trim(),
      date: new Date(date),
      supplierName: supplierName.trim(),
      supplierContact: supplierContact.trim() || null,
      counterpartyId: selectedSupplierId || null,
      metalId: isDraft ? metalId : undefined,
      purityId: isDraft ? purityId : undefined,
      weightGrams: isDraft ? weightGrams : undefined,
      ratePerGram: !rateLocked && isDraft ? ratePerGram : undefined,
      paymentMode,
      notes: notes.trim() || null,
      fulfillmentKey,
    });
    setLoading(false);
    if (!res.success || !res.data) {
      onError(res.error || "Failed to update purchase");
      return;
    }
    const data = res.data as Partial<PurchaseRow>;
    const metal = metals.find((m) => m.id === (data.metalId || metalId));
    const purity = metal?.purities.find((p) => p.id === (data.purityId || purityId));
    onSaved({
      ...purchase,
      ...data,
      metal: metal
        ? { id: metal.id, name: metal.name, code: metal.code }
        : purchase.metal,
      purity: purity
        ? { id: purity.id, label: purity.label, fineness: String(purity.fineness) }
        : purchase.purity,
      paymentDone: data.paymentDone ?? purchase.paymentDone,
      deliveryDone: data.deliveryDone ?? purchase.deliveryDone,
    } as PurchaseRow);
  };

  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="flex max-h-[min(95vh,calc(100dvh-2rem))] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] shadow-2xl">
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-xl font-bold text-[var(--text-primary)]">Edit Purchase</h3>
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
              {purchase.status} · {formatDate(purchase.createdAt)} · {purchase.createdBy.name}
            </p>
          </div>
          <span className="shrink-0 rounded bg-[var(--gs-primary)]/10 px-2 py-0.5 font-mono text-xs font-bold text-[var(--gs-primary)]">
            {purchase.invoiceNumber}
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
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
                Purchase Date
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

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Vendor
            </label>
            <select
              value={selectedSupplierId}
              disabled={locked}
              onChange={(e) => handleSupplierSelect(e.target.value)}
              className="input-gold w-full text-sm"
            >
              <option value="">Select vendor...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Metal
              </label>
              <select
                value={metalId}
                disabled={locked || !isDraft}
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
              {isDraft && !locked ? (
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
                  value={purchase.purity.label}
                  className="input-gold w-full text-sm"
                />
              )}
            </div>
          </div>

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Rate Agreement
            </label>
            <div className="flex w-full items-center gap-1 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-1">
              <button
                type="button"
                disabled
                className={`flex-1 rounded-lg py-2 text-xs font-bold ${
                  purchase.rateStatus === "FIXED" || purchase.rateType === "FIXED"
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
                  purchase.rateStatus === "UNFIXED"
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
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Weight (Grams)
              </label>
              <input
                type="text"
                value={weightGrams}
                disabled={locked || !isDraft}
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
                value={ratePerGram}
                disabled={locked || rateLocked || !isDraft}
                onChange={(e) => setRatePerGram(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
          </div>

          <div className="flex w-full items-center justify-between rounded-xl border border-green-300 bg-green-50 px-3.5 py-3">
            <span className="font-semibold text-green-800">Purchase Total</span>
            <span className="font-mono text-sm font-bold text-green-800">
              {formatCurrency(previewTotal)}
            </span>
          </div>

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Status
            </label>
            <select
              value={fulfillmentKey}
              disabled={locked}
              onChange={(e) => setFulfillmentKey(e.target.value as PurchaseFulfillmentKey)}
              className="input-gold w-full text-sm"
            >
              {PURCHASE_FULFILLMENT_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Payment Mode
              </label>
              <select
                value={paymentMode}
                disabled={locked}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="input-gold w-full text-sm"
              >
                <option value="CASH">CASH</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">BANK TRANSFER (RTGS/NEFT)</option>
                <option value="CARD">CARD</option>
                <option value="OTHER">OTHER</option>
              </select>
            </div>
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
          </div>

          {purchase.rateStatus === "UNFIXED" && !locked && onFixRate && (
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
// Fix Rate Modal
// ---------------------------------------------------------------------------

function FixRateModal({
  item,
  onClose,
  onSuccess,
  onError,
}: {
  item: PurchaseRow;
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
    const res = await fixPurchaseRateAction({
      id: item.id,
      fixedRatePerGram: fixedRate.trim(),
      fixingNotes: notes.trim() || undefined,
    });
    setLoading(false);

    if (res.success) {
      onSuccess();
    } else {
      onError(res.error || "Failed to fix purchase rate");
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
            <span>Supplier:</span>
            <span className="font-bold text-[var(--text-primary)]">{item.supplierName}</span>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>Metal & Purity:</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {item.metal.name} • {item.purity.label}
            </span>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>Inward Weight:</span>
            <span className="font-mono font-bold text-[var(--text-primary)]">
              {formatGrams(item.weightGrams)}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Agreed Rate / Gram (₹)
            </label>
            <input
              type="text"
              autoFocus
              placeholder="e.g. 7250.00"
              value={fixedRate}
              onChange={(e) => setFixedRate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-sm text-[var(--text-primary)] font-mono font-bold focus:border-amber-500 focus:outline-hidden"
            />
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              Final Settled Total:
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
              placeholder="e.g. Fixed per MCX Evening spot call with dealer"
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
