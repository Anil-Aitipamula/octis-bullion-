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
  Eye,
  Send,
  Trash2,
  Loader2,
  DollarSign,
  Scale,
  Pin,
  IndianRupee,
  Landmark,
  Printer,
} from "lucide-react";
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";
import {
  PartyCustomerSelectRow,
  UnifiedPartySelect,
} from "@/frontend/components/parties/party-customer-select-row";
import {
  FilterField,
  FilterRangeField,
  TableFiltersDrawer,
  TableFilterToggleButton,
} from "@/frontend/components/ui/table-filters-panel";
import {
  collectDistinctLabels,
  countActiveFilterValues,
  matchesNumberRange,
  matchesTextFilter,
} from "@/shared/utils/table-filters";
import {
  partyCreditLabels,
  resolvePartyCreditBook,
  type PartySelectionSide,
} from "@/shared/utils/party-credit-book";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange, shopDayKey } from "@/shared/utils/dates";
import {
  createPurchaseDraftAction,
  postPurchaseAction,
  createAndPostPurchaseAction,
  cancelPurchaseAction,
  deletePurchaseDraftAction,
  fixPurchaseRateAction,
  setPurchasePendingInvoiceAction,
  updatePurchaseAction,
} from "@/backend/actions/purchase-actions";
import { getPartyDualBalanceAction } from "@/backend/actions/settlement-actions";
import { BillStatusSelect } from "@/frontend/components/trade/bill-status-select";
import { ItemNameField } from "@/frontend/components/ui/item-name-field";
import type { ItemNameOption } from "@/shared/utils/item-name";
import { DRAFT_DELETION_PREFIX } from "@/shared/utils/draft-deletion";
import { getPaymentsListAction } from "@/backend/actions/payment-actions";
import { outstandingMeaning } from "@/shared/domain/outstanding-sign";
import { formatCurrency, formatGrams, formatDate } from "@/shared/utils/helpers";
import {
  isBankPurchase,
  paymentOptionLabel,
  summarizePurchases,
} from "@/shared/utils/purchase-summary";
import {
  deliveryStatusFromFlag,
  INVOICE_DELIVERY_STATUS_OPTIONS,
  INVOICE_PAYMENT_STATUS_OPTIONS,
  paymentStatusFromAmounts,
  type InvoiceDeliveryStatus,
  type InvoicePaymentStatus,
} from "@/shared/utils/invoice-settlement";
import { calculateCashBankSettlement } from "@/shared/utils/cash-bank-settlement";
import type { PaymentMode, TransactionStatus } from "@/backend/db/types";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { CashBankSettlementFields } from "@/frontend/components/trade/cash-bank-settlement-fields";
import { BillBreakupPanel, GstFields } from "@/frontend/components/trade/bill-breakup-panel";
import { calculatePurchaseBilling } from "@/shared/utils/sale-billing";
import {
  PaymentVoucherSlipDialog,
  type PaymentVoucherSlip,
} from "@/frontend/components/payments/payment-voucher-slip-dialog";
import {
  buildMetalDeliverySlip,
  invoicePrintSettlement,
} from "@/shared/print/invoice-voucher-print";
import { mapPurchaseToTaxInvoice, type TaxInvoiceBillData } from "@/shared/print/tax-invoice";
import { InvoicePrintDialog } from "@/frontend/components/invoices/invoice-print-dialog";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";
import { useSuggestedVoucher } from "@/frontend/hooks/use-suggested-voucher";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";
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

interface PurchaseRow {
  id: string;
  invoiceNumber: string;
  date: string | Date;
  supplierName: string;
  supplierContact?: string | null;
  counterpartyId?: string | null;
  bookedForCounterpartyId?: string | null;
  bookedForName?: string | null;
  metalId: string;
  purityId: string;
  itemCode?: string | null;
  itemName?: string | null;
  denominationId?: string | null;
  weightGrams: string;
  ratePerGram: string;
  makingCharge?: string | null;
  wastage?: string | null;
  discountAmount?: string | null;
  gstPct?: string | null;
  gstAmount?: string | null;
  totalAmount: string;
  amountPaid?: string;
  creditUsed?: string;
  excessCredit?: string;
  writeOffAmount?: string;
  paymentStatus?: InvoicePaymentStatus;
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
  bookedForCounterparty?: { id: string; name: string; phone?: string | null } | null;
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
  customers: Array<{ id: string; name: string; phone?: string | null; serialNumber?: string | null; alias?: string | null }>;
  bankAccounts: Array<{ id: string; accountName: string; bankName: string; accountReference?: string }>;
  denominations: DenominationOption[];
  initialItemNames: ItemNameOption[];
  userRole: "ADMIN" | "STAFF";
}

export function PurchasesClient({
  initialPurchases,
  metals,
  suppliers,
  customers,
  bankAccounts,
  denominations,
  initialItemNames,
  userRole,
}: PurchasesClientProps) {
  const [purchases, setPurchases] = useState(initialPurchases);
  useEffect(() => {
    setPurchases(initialPurchases);
  }, [initialPurchases]);
  const [itemNames, setItemNames] = useState<ItemNameOption[]>(initialItemNames);
  useEffect(() => {
    setItemNames(initialItemNames);
  }, [initialItemNames]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [metalFilter, setMetalFilter] = useState<string>("ALL");
  const [rateStatusFilter, setRateStatusFilter] = useState("ALL");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [vendorFilter, setVendorFilter] = useState("ALL");
  const [bookedForFilter, setBookedForFilter] = useState("ALL");
  const [purityFilter, setPurityFilter] = useState("ALL");
  const [itemFilter, setItemFilter] = useState("ALL");
  const [paymentModeFilter, setPaymentModeFilter] = useState("ALL");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("ALL");
  const [deliveryFilter, setDeliveryFilter] = useState("ALL");
  const [billFilter, setBillFilter] = useState("ALL");
  const [weightMin, setWeightMin] = useState("");
  const [weightMax, setWeightMax] = useState("");
  const [rateMin, setRateMin] = useState("");
  const [rateMax, setRateMax] = useState("");
  const [totalMin, setTotalMin] = useState("");
  const [totalMax, setTotalMax] = useState("");
  const { dateFrom, dateTo } = useUrlDateRange();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modals
  const [showNewModal, setShowNewModal] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState<PurchaseRow | null>(null);
  const [viewRecord, setViewRecord] = useState(false);
  function openRecord(record: PurchaseRow, readOnly = false) {
    setViewRecord(readOnly);
    setSelectedPurchase(record);
  }
  const [cancellingPurchase, setCancellingPurchase] = useState<PurchaseRow | null>(null);
  const [fixingPurchase, setFixingPurchase] = useState<PurchaseRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const deletingDraft = cancellingPurchase?.status === "DRAFT";
  const [printVouchers, setPrintVouchers] = useState<PaymentVoucherSlip[] | null>(null);
  const [printInvoice, setPrintInvoice] = useState<TaxInvoiceBillData | null>(null);
  const router = useRouter();

  const isAdmin = userRole === "ADMIN";

  const purchaseMetalLabel = (purchase: PurchaseRow) =>
    `${purchase.metal?.name || ""} ${purchase.purity?.label || ""}`.trim() || "Gold";

  const purchaseSettlementFields = (purchase: PurchaseRow) =>
    invoicePrintSettlement({
      invoiceTotal: purchase.totalAmount,
      amountPaid:
        purchase.amountPaid ?? (purchase.paymentDone ? purchase.totalAmount : "0"),
    });

  const openMetalReceipt = (purchase: PurchaseRow) => {
    setPrintVouchers([
      buildMetalDeliverySlip({
        invoiceId: purchase.id,
        invoiceNumber: purchase.invoiceNumber,
        partyName: purchase.supplierName || purchase.counterparty?.name || "—",
        weightGrams: purchase.weightGrams,
        metalLabel: purchaseMetalLabel(purchase),
        direction: "IN",
        date: purchase.date,
        invoiceTotal: purchase.totalAmount,
        amountPaid:
          purchase.amountPaid ?? (purchase.paymentDone ? purchase.totalAmount : "0"),
      }) as PaymentVoucherSlip,
    ]);
  };

  const loadPurchasePaymentSplit = async (purchaseId: string) => {
    const res = await getPaymentsListAction({
      linkedPurchaseId: purchaseId,
      status: "POSTED",
      limit: 50,
    });
    type PaymentListRow = {
      id?: unknown;
      paymentNumber?: unknown;
      type?: unknown;
      partyName?: unknown;
      date?: unknown;
      amount?: unknown;
      paymentMode?: unknown;
      referenceNumber?: unknown;
      notes?: unknown;
      status?: unknown;
    };
    const payload = res.success ? (res.data as unknown) : null;
    const rows: PaymentListRow[] = Array.isArray(payload)
      ? (payload as PaymentListRow[])
      : payload &&
          typeof payload === "object" &&
          Array.isArray((payload as { payments?: unknown }).payments)
        ? ((payload as { payments: PaymentListRow[] }).payments)
        : [];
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

  const printPurchaseInvoice = (purchase: PurchaseRow) => {
    startTransition(async () => {
      const { cash, bank } = await loadPurchasePaymentSplit(purchase.id);
      setPrintInvoice(
        mapPurchaseToTaxInvoice({
          invoiceNumber: purchase.invoiceNumber,
          date: purchase.date,
          supplierName: purchase.supplierName || purchase.counterparty?.name || "—",
          supplierContact: purchase.supplierContact || purchase.counterparty?.phone || null,
          paymentMode: purchase.paymentMode,
          notes: purchase.notes,
          totalAmount: purchase.totalAmount,
          amountPaid:
            purchase.amountPaid ?? (purchase.paymentDone ? purchase.totalAmount : "0"),
          cashAmount: cash,
          bankAmount: bank,
          metalName: purchase.metal?.name,
          metalCode: purchase.metal?.code,
          purityLabel: purchase.purity?.label,
          itemName: purchase.itemName,
          weightGrams: purchase.weightGrams,
          ratePerGram: purchase.ratePerGram,
          makingCharge: purchase.makingCharge,
          wastage: purchase.wastage,
          discountAmount: purchase.discountAmount,
          gstPct: purchase.gstPct,
          gstAmount: purchase.gstAmount,
        }),
      );
    });
  };

  const printLinkedPayments = (purchase: PurchaseRow) => {
    startTransition(async () => {
      const { rows } = await loadPurchasePaymentSplit(purchase.id);
      const metalLabel = purchaseMetalLabel(purchase);
      const settlement = purchaseSettlementFields(purchase);
      const vouchers: PaymentVoucherSlip[] = rows.map((p) => ({
        id: String(p.id),
        paymentNumber: String(p.paymentNumber),
        type: (p.type as "PAYMENT_MADE" | "PAYMENT_RECEIVED") || "PAYMENT_MADE",
        partyName: String(p.partyName || ""),
        date: (p.date as string | Date) || new Date().toISOString(),
        amount: String(p.amount || "0"),
        paymentMode: String(p.paymentMode || "CASH"),
        referenceNumber: (p.referenceNumber as string | null) || null,
        notes: (p.notes as string | null) || null,
        status: (p.status as "POSTED" | "CANCELLED") || "POSTED",
        linkedInvoiceNumber: purchase.invoiceNumber,
        purchase: { invoiceNumber: purchase.invoiceNumber },
        metalWeightGrams: purchase.weightGrams,
        metalLabel,
        ...settlement,
      }));
      if (vouchers.length === 0) {
        setErrorMsg(
          `No payment vouchers linked to ${purchase.invoiceNumber}. Post cash/bank payment first.`,
        );
        return;
      }
      setPrintVouchers(vouchers);
    });
  };

  useEffect(() => {
    setPurchases(initialPurchases);
  }, [initialPurchases]);

  const vendorOptions = collectDistinctLabels(purchases, (p) => p.supplierName);
  const bookedForOptions = collectDistinctLabels(
    purchases,
    (p) => p.bookedForCounterparty?.name || p.bookedForName,
  );
  const purityOptions = collectDistinctLabels(
    purchases.filter((p) => metalFilter === "ALL" || p.metalId === metalFilter),
    (p) => p.purity?.label,
  );
  const itemOptions = collectDistinctLabels(purchases, (p) => p.itemName);

  const activeAdvancedFilterCount = countActiveFilterValues([
    { value: statusFilter, defaultValue: "ALL" },
    { value: rateStatusFilter, defaultValue: "ALL" },
    { value: metalFilter, defaultValue: "ALL" },
    { value: vendorFilter, defaultValue: "ALL" },
    { value: bookedForFilter, defaultValue: "ALL" },
    { value: purityFilter, defaultValue: "ALL" },
    { value: itemFilter, defaultValue: "ALL" },
    { value: paymentModeFilter, defaultValue: "ALL" },
    { value: paymentStatusFilter, defaultValue: "ALL" },
    { value: deliveryFilter, defaultValue: "ALL" },
    { value: billFilter, defaultValue: "ALL" },
    { value: weightMin, defaultValue: "" },
    { value: weightMax, defaultValue: "" },
    { value: rateMin, defaultValue: "" },
    { value: rateMax, defaultValue: "" },
    { value: totalMin, defaultValue: "" },
    { value: totalMax, defaultValue: "" },
  ]);

  const resetAllFilters = () => {
    setSearch("");
    setStatusFilter("ALL");
    setRateStatusFilter("ALL");
    setMetalFilter("ALL");
    setVendorFilter("ALL");
    setBookedForFilter("ALL");
    setPurityFilter("ALL");
    setItemFilter("ALL");
    setPaymentModeFilter("ALL");
    setPaymentStatusFilter("ALL");
    setDeliveryFilter("ALL");
    setBillFilter("ALL");
    setWeightMin("");
    setWeightMax("");
    setRateMin("");
    setRateMax("");
    setTotalMin("");
    setTotalMax("");
  };

  const filtered = purchases.filter((p) => {
    const bookedForLabel = p.bookedForCounterparty?.name || p.bookedForName || "";
    const matchesSearch =
      !search.trim() ||
      matchesTextFilter(
        [p.invoiceNumber, p.supplierName, bookedForLabel, p.itemName, p.notes]
          .filter(Boolean)
          .join(" "),
        search,
      );

    const deletedDraft = p.status === "CANCELLED" && p.cancelReason?.startsWith(DRAFT_DELETION_PREFIX);
    const matchesStatus = statusFilter === "ALL" ? !deletedDraft : p.status === statusFilter;
    const matchesMetal = metalFilter === "ALL" || p.metalId === metalFilter;
    const matchesDate = inDateRange(p.date, dateFrom, dateTo);
    const matchesRateStatus =
      rateStatusFilter === "ALL" || (p.rateStatus ?? "FIXED") === rateStatusFilter;
    const matchesVendor = vendorFilter === "ALL" || p.supplierName === vendorFilter;
    const matchesBookedFor =
      bookedForFilter === "ALL"
        ? true
        : bookedForFilter === "__NONE__"
          ? !bookedForLabel
          : bookedForLabel === bookedForFilter;
    const matchesPurity = purityFilter === "ALL" || p.purity?.label === purityFilter;
    const matchesItem = itemFilter === "ALL" || (p.itemName || "") === itemFilter;
    const matchesMode = paymentModeFilter === "ALL" || p.paymentMode === paymentModeFilter;
    const resolvedPaymentStatus =
      p.paymentStatus ||
      paymentStatusFromAmounts(
        p.totalAmount,
        p.amountPaid || (p.paymentDone ? p.totalAmount : "0"),
      );
    const matchesPaymentStatus =
      paymentStatusFilter === "ALL" ||
      (p.status !== "CANCELLED" && resolvedPaymentStatus === paymentStatusFilter);
    const matchesDelivery =
      deliveryFilter === "ALL" ||
      (p.status !== "CANCELLED" && deliveryStatusFromFlag(!!p.deliveryDone) === deliveryFilter);
    const matchesBill =
      billFilter === "ALL" ||
      (p.status !== "CANCELLED" &&
        (billFilter === "PENDING" ? Boolean(p.pendingInvoice) : !p.pendingInvoice));
    const matchesWeight = matchesNumberRange(p.weightGrams, weightMin, weightMax);
    const matchesRate = matchesNumberRange(p.ratePerGram, rateMin, rateMax);
    const matchesTotal = matchesNumberRange(p.totalAmount, totalMin, totalMax);

    return (
      matchesSearch &&
      matchesStatus &&
      matchesMetal &&
      matchesDate &&
      matchesRateStatus &&
      matchesVendor &&
      matchesBookedFor &&
      matchesPurity &&
      matchesItem &&
      matchesMode &&
      matchesPaymentStatus &&
      matchesDelivery &&
      matchesBill &&
      matchesWeight &&
      matchesRate &&
      matchesTotal
    );
  });

  const summary = summarizePurchases(filtered);

  const setBillPending = (purchase: PurchaseRow, next: boolean) => {
    startTransition(async () => {
      const res = await setPurchasePendingInvoiceAction(purchase.id, next);
      if (!res.success) {
        setErrorMsg(res.error || "Could not update bill status");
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
        <div className="relative w-60 max-w-full shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-[var(--brown-light)]" />
          <input
            type="text"
            aria-label="Search invoice or vendor"
            placeholder="Invoice or vendor"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-gold h-9 !py-1.5"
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
          aria-label="Rate status"
          value={rateStatusFilter}
          onChange={(e) => setRateStatusFilter(e.target.value)}
          className="input-gold !w-auto h-9 shrink-0 px-2.5 text-xs"
        >
          <option value="ALL">All rates</option>
          <option value="FIXED">Fixed rate</option>
          <option value="UNFIXED">Unfixed rate</option>
        </select>
        <select
          value={metalFilter}
          onChange={(e) => {
            setMetalFilter(e.target.value);
            setPurityFilter("ALL");
          }}
          className="input-gold !w-auto h-9 shrink-0 px-2.5 text-xs"
        >
          <option value="ALL">All metals</option>
          {metals.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <TableFilterToggleButton
          open={filtersOpen}
          activeCount={activeAdvancedFilterCount}
          onToggle={() => setFiltersOpen((v) => !v)}
          onReset={resetAllFilters}
        />
      </div>

      <TableFiltersDrawer
        open={filtersOpen}
        activeCount={activeAdvancedFilterCount}
        onReset={resetAllFilters}
      >
        <FilterField label="Vendor">
          <select
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All vendors</option>
            {vendorOptions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Booked For">
          <select
            value={bookedForFilter}
            onChange={(e) => setBookedForFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All booked for</option>
            <option value="__NONE__">Unassigned (—)</option>
            {bookedForOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Purity">
          <select
            value={purityFilter}
            onChange={(e) => setPurityFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All purities</option>
            {purityOptions.map((pLabel) => (
              <option key={pLabel} value={pLabel}>
                {pLabel}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Item Name">
          <select
            value={itemFilter}
            onChange={(e) => setItemFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All items</option>
            {itemOptions.map((it) => (
              <option key={it} value={it}>
                {it}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Mode">
          <select
            value={paymentModeFilter}
            onChange={(e) => setPaymentModeFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All modes</option>
            <option value="CASH">Cash</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="OTHER">Other</option>
          </select>
        </FilterField>
        <FilterField label="Payment status">
          <select
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All payments</option>
            <option value="PAID">Paid</option>
            <option value="PARTIAL">Partial</option>
            <option value="PENDING">Pending</option>
          </select>
        </FilterField>
        <FilterField label="Delivery">
          <select
            value={deliveryFilter}
            onChange={(e) => setDeliveryFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All delivery</option>
            <option value="DELIVERED">Received</option>
            <option value="PENDING">Pending</option>
          </select>
        </FilterField>
        <FilterField label="Bill">
          <select
            value={billFilter}
            onChange={(e) => setBillFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All bills</option>
            <option value="RECEIVED">Received</option>
            <option value="PENDING">Pending</option>
          </select>
        </FilterField>
        <FilterRangeField
          label="Weight (g)"
          minValue={weightMin}
          maxValue={weightMax}
          onMinChange={setWeightMin}
          onMaxChange={setWeightMax}
        />
        <FilterRangeField
          label="Rate / g (₹)"
          minValue={rateMin}
          maxValue={rateMax}
          onMinChange={setRateMin}
          onMaxChange={setRateMax}
        />
        <FilterRangeField
          label="Total (₹)"
          minValue={totalMin}
          maxValue={totalMax}
          onMinChange={setTotalMin}
          onMaxChange={setTotalMax}
        />
      </TableFiltersDrawer>

      {/* Purchases Register Table */}
      <div className="overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex items-center justify-between border-b border-[var(--gs-border)] px-4 py-3">
          <h2 className="text-sm font-bold text-[var(--brown)]">Purchase register</h2>
          <span className="rounded-full bg-[var(--cream-dark)] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
            Showing {filtered.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full min-w-[62rem] text-left text-[11px]">
            <thead>
              <tr>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Date</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Invoice</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Vendor</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Booked For</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Metal</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Wt</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Rate/g</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Total</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Mode</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Payment</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Delivery</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Bill</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Ledger</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={14} className="p-8 text-center text-xs text-[var(--text-muted)]">
                    No purchase transactions found. Add a purchase to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => p.status !== "CANCELLED" && openRecord(p)}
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
                    <td
                      className="max-w-[7.5rem] truncate px-2 py-2 text-[var(--text-secondary)]"
                      title={p.bookedForCounterparty?.name || p.bookedForName || ""}
                    >
                      {p.bookedForCounterparty?.name || p.bookedForName ? (
                        <span className="font-medium text-[var(--brown)]">
                          {p.bookedForCounterparty?.name || p.bookedForName}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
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
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-bold text-[var(--brown)]">
                      {p.rateStatus === "UNFIXED" && parseFloat(p.ratePerGram) === 0 ? (
                        <span className="text-[10px] font-semibold text-amber-600">Awaiting fix</span>
                      ) : (
                        formatCurrency(p.totalAmount)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      <span
                        className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          isBankPurchase(p.paymentMode)
                            ? "bg-[var(--brown)]/10 text-[var(--brown)]"
                            : p.paymentMode === "CASH"
                            ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                            : "bg-[var(--cream-dark)] text-[var(--text-secondary)]"
                        }`}
                        title={paymentOptionLabel(p.paymentMode)}
                      >
                        {paymentOptionLabel(p.paymentMode)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      {p.status === "CANCELLED" ? (
                        <span className="text-[10px] font-bold text-red-600">Cancelled</span>
                      ) : (
                        (() => {
                          const status =
                            p.paymentStatus ||
                            paymentStatusFromAmounts(
                              p.totalAmount,
                              p.amountPaid || (p.paymentDone ? p.totalAmount : "0"),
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
                              title="Auto from cash + bank vouchers vs invoice total"
                            >
                              {INVOICE_PAYMENT_STATUS_OPTIONS.find((o) => o.key === status)?.shortLabel ||
                                status}
                            </span>
                          );
                        })()
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2" onClick={(e) => e.stopPropagation()}>
                      {p.status === "CANCELLED" ? (
                        <span className="text-[10px] font-bold text-red-600">—</span>
                      ) : (
                        <select
                          value={deliveryStatusFromFlag(!!p.deliveryDone)}
                          disabled={isPending}
                          onChange={(e) => {
                            const next = e.target.value as InvoiceDeliveryStatus;
                            const wasDelivered = !!p.deliveryDone;
                            startTransition(async () => {
                              const res = await updatePurchaseAction({
                                id: p.id,
                                deliveryDone: next === "DELIVERED",
                              });
                              if (!res.success) {
                                setErrorMsg(res.error || "Failed to update delivery");
                                return;
                              }
                              const updated = {
                                ...p,
                                deliveryDone: next === "DELIVERED",
                              };
                              setPurchases((current) =>
                                current.map((row) => (row.id === p.id ? updated : row)),
                              );
                              if (next === "DELIVERED" && !wasDelivered) {
                                openMetalReceipt(updated);
                              }
                            });
                          }}
                          className="input-gold !w-auto min-w-0 py-1 pl-1.5 pr-1 text-[10px] font-semibold"
                        >
                          {INVOICE_DELIVERY_STATUS_OPTIONS.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.key === "DELIVERED" ? "Received" : o.shortLabel}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2" onClick={(e) => e.stopPropagation()}>
                      {p.status === "CANCELLED" ? (
                        <span className="text-[10px] font-bold text-red-600">—</span>
                      ) : (
                        <BillStatusSelect
                          pending={Boolean(p.pendingInvoice)}
                          onChange={(pending) => setBillPending(p, pending)}
                          completedLabel="Received"
                          disabled={isPending}
                          className="input-gold !w-auto min-w-0 py-1 pl-1.5 pr-1 text-[10px] font-semibold"
                        />
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          p.status === "POSTED"
                            ? "border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 text-[var(--brown)]"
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
                        {p.status === "POSTED" ? "Posted" : p.status === "DRAFT" ? "Draft" :
                          p.cancelReason?.startsWith(DRAFT_DELETION_PREFIX) ? "Deleted" : "Cancel"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center justify-end gap-0.5">
                        {p.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => printPurchaseInvoice(p)}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)] disabled:opacity-40"
                            title="Print purchase invoice"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {p.status !== "CANCELLED" && (
                          <button
                            type="button"
                            onClick={() => openRecord(p)}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)]"
                            title="Edit purchase"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openRecord(p, true)}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)]"
                          title="View purchase"
                          aria-label={`View purchase ${p.invoiceNumber}`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {isBankPurchase(p.paymentMode) && p.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setBillPending(p, !p.pendingInvoice)}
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
                            className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 px-1.5 text-[9px] font-bold text-[var(--brown)] hover:bg-[var(--gs-primary)]/20"
                            title="Post to ledger"
                          >
                            <Send className="h-3 w-3 shrink-0" />
                            Post
                          </button>
                        )}
                        {p.status === "DRAFT" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              setCancelError(null);
                              setCancellingPurchase(p);
                            }}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-red-500/30 bg-red-500/10 text-red-600 hover:bg-red-500/20 disabled:opacity-40"
                            title="Delete draft"
                            aria-label={`Delete purchase draft ${p.invoiceNumber}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {p.status === "POSTED" && isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelError(null);
                              setCancellingPurchase(p);
                            }}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-red-500/30 bg-red-500/10 text-red-500 hover:bg-red-500/20"
                            title="Delete and reverse purchase"
                            aria-label="Delete and reverse purchase"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
          customers={customers}
          bankAccounts={bankAccounts}
          denominations={denominations}
          itemNames={itemNames}
          onItemNamesChange={setItemNames}
          onClose={() => setShowNewModal(false)}
          onError={(msg) => setErrorMsg(msg)}
          onPostedVouchers={(vouchers) => {
            if (vouchers.length > 0) setPrintVouchers(vouchers);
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

      {printVouchers && printVouchers.length > 0 && (
        <PaymentVoucherSlipDialog
          open
          vouchers={printVouchers}
          autoPrint
          onClose={() => setPrintVouchers(null)}
        />
      )}

      {/* Full edit modal */}
      {selectedPurchase && (
        <EditPurchaseModal
          purchase={selectedPurchase}
          readOnly={viewRecord}
          metals={metals}
          suppliers={suppliers}
          customers={customers}
          bankAccounts={bankAccounts}
          denominations={denominations}
          itemNames={itemNames}
          onItemNamesChange={setItemNames}
          isAdmin={isAdmin}
          onClose={() => setSelectedPurchase(null)}
          onError={(msg) => setErrorMsg(msg)}
          onSaved={(updated, vouchers) => {
            setPurchases((current) =>
              current.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)),
            );
            setSelectedPurchase(null);
            if (vouchers && vouchers.length > 0) setPrintVouchers(vouchers);
            router.refresh();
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
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="purchase-cancel-title"
            className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-primary)] rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 id="purchase-cancel-title" className="text-base font-bold text-red-500 flex items-center gap-2">
              <Trash2 className="h-4 w-4" />
              <span>{deletingDraft ? "Delete draft" : "Delete and reverse purchase"} {cancellingPurchase.invoiceNumber}</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {deletingDraft
                ? isAdmin
                  ? "The draft will move to Cancelled history. Any linked payments or credit will be reversed."
                  : "The draft will move to Cancelled history. An admin must delete drafts with linked payments or credit."
                : `This action will reverse ${formatGrams(cancellingPurchase.weightGrams)} of stock in the ledger and reverse linked financial postings.`}
            </p>
            <div className="space-y-1">
              <label htmlFor="purchase-cancel-reason" className="block text-xs font-semibold text-[var(--text-secondary)]">
                {deletingDraft ? "Reason for deletion" : "Reason for reversal"}
              </label>
              <textarea
                id="purchase-cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Invoiced in error, return to supplier, weight discrepancy"
                className="w-full p-2.5 text-xs rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              />
            </div>
            {cancelError && <p role="alert" className="text-xs text-red-600">{cancelError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isPending}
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
                    setCancelError(null);
                    const remove = deletingDraft ? deletePurchaseDraftAction : cancelPurchaseAction;
                    const res = await remove({
                      id: cancellingPurchase.id,
                      reason: cancelReason,
                    });
                    if (res.success) {
                      setCancellingPurchase(null);
                      setCancelReason("");
                    } else {
                      setCancelError(res.error || (deletingDraft ? "Failed to delete draft" : "Failed to cancel purchase"));
                    }
                  });
                }}
                className="px-4 py-2 text-xs rounded-xl bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50 flex items-center gap-2"
              >
                {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {deletingDraft ? "Delete Draft" : "Delete and reverse"}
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
  customers,
  bankAccounts,
  denominations,
  itemNames,
  onItemNamesChange,
  onClose,
  onError,
  onPostedVouchers,
}: {
  metals: PurchasesClientProps["metals"];
  suppliers: PurchasesClientProps["suppliers"];
  customers: PurchasesClientProps["customers"];
  bankAccounts: PurchasesClientProps["bankAccounts"];
  denominations: DenominationOption[];
  itemNames: ItemNameOption[];
  onItemNamesChange: (next: ItemNameOption[]) => void;
  onClose: () => void;
  onError: (msg: string) => void;
  onPostedVouchers?: (vouchers: PaymentVoucherSlip[]) => void;
}) {
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const {
    value: invoiceNumber,
    setValue: setInvoiceNumber,
  } = useSuggestedVoucher(VOUCHER_PREFIX.PURCHASE, date);

  // Party / customer selection (shared counterpartyId)
  const allParties = [...suppliers, ...customers];
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("");
  const [selectedPartySide, setSelectedPartySide] = useState<PartySelectionSide>("");
  const [supplierName, setSupplierName] = useState("");
  const [supplierContact, setSupplierContact] = useState("");
  const [bookedForCounterpartyId, setBookedForCounterpartyId] = useState("");
  const [bookedForName, setBookedForName] = useState("");
  const [makingCharge, setMakingCharge] = useState("");
  const [wastage, setWastage] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [gstPct, setGstPct] = useState("");
  const [gstAmount, setGstAmount] = useState("");
  const [deliveryStatus, setDeliveryStatus] = useState<InvoiceDeliveryStatus>("PENDING");
  const [pendingInvoice, setPendingInvoice] = useState(false);
  const [cashAmount, setCashAmount] = useState("");
  const [bankAmount, setBankAmount] = useState("");
  const [creditUsed, setCreditUsed] = useState("");
  const [creditTouched, setCreditTouched] = useState(false);
  const [writeOffAmount, setWriteOffAmount] = useState("");
  const [waiveExcess, setWaiveExcess] = useState(false);
  const [availableStoreCredit, setAvailableStoreCredit] = useState("0");
  const [availableVendorCredit, setAvailableVendorCredit] = useState("0");
  const [bankAccountId, setBankAccountId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [bankAccountError, setBankAccountError] = useState<string | null>(null);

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
  const [itemName, setItemName] = useState("");
  const [denominationId, setDenominationId] = useState("");
  const [weightGrams, setWeightGrams] = useState("");
  const [ratePerGram, setRatePerGram] = useState("");
  const [notes, setNotes] = useState("");
  const [partyCash, setPartyCash] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);

  const applyDenomination = (id: string) => {
    setDenominationId(id);
    if (!id) return;
    const denom = denominations.find((d) => d.id === id);
    if (!denom) return;
    setMetalId(denom.metalId);
    setPurityId(denom.purityId);
    setWeightGrams(String(denom.weightGrams));
    setItemName(denom.name);
    if (parseFloat(denom.premiumAmount) > 0) {
      setMakingCharge(String(denom.premiumAmount));
    }
  };

  useEffect(() => {
    if (!selectedSupplierId) {
      setPartyCash(null);
      setAvailableStoreCredit("0");
      setAvailableVendorCredit("0");
      setCreditUsed("");
      setCreditTouched(false);
      return;
    }
    let current = true;
    void getPartyDualBalanceAction(selectedSupplierId).then((res) => {
      if (!current) return;
      setPartyCash(res.success && res.data ? new Decimal(res.data.cashOutstanding?.netOutstanding || 0).toFixed(2) : null);
      setAvailableStoreCredit(
        res.success && res.data
          ? new Decimal(res.data.cashOutstanding?.storeCreditBalance || 0).toFixed(2)
          : "0",
      );
      setAvailableVendorCredit(
        res.success && res.data
          ? new Decimal(res.data.cashOutstanding?.vendorCreditBalance || 0).toFixed(2)
          : "0",
      );
    });
    return () => {
      current = false;
    };
  }, [selectedSupplierId]);

  const purchaseBill = calculatePurchaseBilling({
    weightGrams,
    ratePerGram,
    makingCharge,
    wastage,
    discountAmount,
    gstPct,
    gstAmount: gstAmount.trim() === "" ? undefined : gstAmount,
  });
  const purchaseAmount = purchaseBill.lineTotal;
  const resultingCash = partyCash == null ? null : new Decimal(partyCash).minus(purchaseAmount);

  // Reset purity to the selected metal's default.
  const handleMetalChange = (newMetalId: string) => {
    setMetalId(newMetalId);
    const m = metals.find((x) => x.id === newMetalId);
    const p = m?.purities.filter((x) => x.isActive) || [];
    setMetalPurities(p);
    setPurityId(defaultPurityId(p, m?.code));
  };

  // When party / customer dropdown changes
  const handleSupplierSelect = (
    id: string,
    row?: { name: string; phone?: string | null },
    side?: PartySelectionSide,
  ) => {
    setSelectedSupplierId(id);
    setSelectedPartySide(id ? side || "" : "");
    setCreditTouched(false);
    setCreditUsed("");
    if (id) {
      const s = row || allParties.find((x) => x.id === id);
      if (s) {
        setSupplierName(s.name);
        setSupplierContact(s.phone || "");
      }
    } else {
      setSupplierName("");
      setSupplierContact("");
    }
  };

  const activeCreditBook = resolvePartyCreditBook({
    partyId: selectedSupplierId,
    selectedSide: selectedPartySide,
    customers,
    parties: suppliers,
    fallbackBook: "VENDOR",
  });
  const activeAvailableCredit =
    activeCreditBook === "CUSTOMER" ? availableStoreCredit : availableVendorCredit;
  const activeCreditLabels = partyCreditLabels(activeCreditBook);

  // Preview total
  const weightNum = parseFloat(weightGrams) || 0;
  const rateNum = parseFloat(ratePerGram) || 0;
  const makingNum = parseFloat(makingCharge) || 0;
  const wastageNum = parseFloat(wastage) || 0;
  const discountNum = parseFloat(discountAmount) || 0;
  const gstPctNum = parseFloat(gstPct) || 0;
  const gstAmtNum = parseFloat(gstAmount) || 0;
  const previewTotal = purchaseAmount.toFixed(2);

  useEffect(() => {
    if (creditTouched) return;
    const avail = new Decimal(activeAvailableCredit || 0);
    const total = new Decimal(previewTotal || 0);
    if (avail.gt(0) && total.gt(0)) {
      setCreditUsed(Decimal.min(avail, total).toFixed(2));
    } else {
      setCreditUsed("");
    }
  }, [activeAvailableCredit, previewTotal, creditTouched]);

  const showModalError = (msg: string, bankErr?: string) => {
    setFormError(msg);
    setBankAccountError(bankErr || null);
  };

  const handleSave = async (postImmediately: boolean) => {
    setFormError(null);
    setBankAccountError(null);
    if (!selectedSupplierId || !supplierName.trim()) {
      showModalError("Please select a party or customer");
      return;
    }
    if (!purityId) {
      showModalError("Please select an active purity");
      return;
    }
    if (weightNum <= 0) {
      showModalError("Weight must be greater than 0");
      return;
    }
    if (rateType === "FIXED" && rateNum <= 0) {
      showModalError("Rate per gram must be greater than 0 for fixed purchases");
      return;
    }
    const settlement = calculateCashBankSettlement({
      invoiceTotal: previewTotal,
      cashAmount: postImmediately ? cashAmount : "0",
      bankAmount: postImmediately ? bankAmount : "0",
      creditUsed: postImmediately ? creditUsed : "0",
      writeOffAmount: postImmediately ? writeOffAmount : "0",
      waiveExcess: postImmediately ? waiveExcess : false,
    });
    if (postImmediately && settlement.bank.gt(0) && !bankAccountId) {
      showModalError(
        "Select a bank account for the bank payment leg",
        "Select a bank account for the bank payment leg",
      );
      return;
    }

    setLoading(true);
    const payload = {
      invoiceNumber: invoiceNumber.trim(),
      date: new Date(date),
      supplierName: supplierName.trim(),
      supplierContact: supplierContact.trim() || undefined,
      counterpartyId: selectedSupplierId || undefined,
      bookedForCounterpartyId: bookedForCounterpartyId || null,
      bookedForName: bookedForName.trim() || null,
      metalId,
      purityId,
      itemName: itemName.trim() || undefined,
      denominationId: denominationId || undefined,
      weightGrams,
      rateType,
      ratePerGram: rateNum > 0 ? ratePerGram : "0",
      makingCharge: makingNum > 0 ? makingCharge : undefined,
      wastage: wastageNum > 0 ? wastage : undefined,
      discountAmount: discountNum > 0 ? discountAmount : undefined,
      gstPct: gstPctNum > 0 ? gstPct : undefined,
      gstAmount: gstAmtNum > 0 || gstAmount.trim() !== "" ? (gstAmount || purchaseBill.gstAmount.toFixed(2)) : undefined,
      paymentMode: settlement.paymentMode,
      notes: notes.trim() || undefined,
      deliveryDone: deliveryStatus === "DELIVERED",
      pendingInvoice,
      paymentStatus: postImmediately ? settlement.paymentStatus : "PENDING",
      cashAmount: postImmediately ? cashAmount : undefined,
      bankAmount: postImmediately ? bankAmount : undefined,
      creditUsed: postImmediately && settlement.creditUsed.gt(0) ? settlement.creditUsed.toFixed(2) : undefined,
      creditBook: postImmediately ? activeCreditBook : undefined,
      writeOffAmount:
        postImmediately && settlement.appliedWriteOff.gt(0)
          ? settlement.appliedWriteOff.toFixed(2)
          : undefined,
      waiveExcess: postImmediately ? waiveExcess : undefined,
      bankAccountId: postImmediately && bankAccountId ? bankAccountId : undefined,
    };

    const res = postImmediately
      ? await createAndPostPurchaseAction(payload)
      : await createPurchaseDraftAction(payload);

    setLoading(false);
    if (res.success) {
      const metalLabel =
        `${metals.find((m) => m.id === metalId)?.name || ""} ${
          metals.find((m) => m.id === metalId)?.purities.find((p) => p.id === purityId)?.label || ""
        }`.trim() || "Gold";
      const printSettlement = invoicePrintSettlement({
        invoiceTotal: previewTotal,
        amountPaid: settlement.totalPaid.toFixed(2),
      });
      const vouchers: PaymentVoucherSlip[] = (
        postImmediately
          ? (res as { paymentVouchers?: PaymentVoucherSlip[] }).paymentVouchers || []
          : []
      ).map((v) => ({
        ...v,
        metalWeightGrams: weightGrams,
        metalLabel,
        ...printSettlement,
      }));
      if (postImmediately && deliveryStatus === "DELIVERED" && res.data?.id) {
        vouchers.push(
          buildMetalDeliverySlip({
            invoiceId: res.data.id,
            invoiceNumber: String(
              (res.data as { invoiceNumber?: string }).invoiceNumber ||
                invoiceNumber.trim() ||
                "PUR",
            ),
            partyName: supplierName.trim() || "—",
            weightGrams,
            metalLabel,
            direction: "IN",
            invoiceTotal: previewTotal,
            amountPaid: printSettlement.invoiceAmountPaid,
          }) as PaymentVoucherSlip,
        );
      }
      onClose();
      onPostedVouchers?.(vouchers);
    } else {
      showModalError(res.error || "Failed to create purchase");
    }
  };

  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="flex max-h-[min(95vh,calc(100dvh-2rem))] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] shadow-2xl">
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

          <PartyCustomerSelectRow
            customers={customers}
            parties={suppliers}
            value={selectedSupplierId}
            onChange={handleSupplierSelect}
            required
            returnTo="/purchases"
            partyLabel="Party"
            labelStyle={{ color: "#8b4513" }}
          />

          <UnifiedPartySelect
            customers={customers}
            parties={suppliers}
            value={bookedForCounterpartyId}
            onChange={(id, row) => {
              setBookedForCounterpartyId(id);
              setBookedForName(id ? row?.name || allParties.find((x) => x.id === id)?.name || "" : "");
            }}
            label="Book for (Optional)"
            placeholder="Search party or customer to book for..."
            returnTo="/purchases"
            labelStyle={{ color: "#8b4513" }}
          />

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Denomination (coin / bar)
            </label>
            <select
              value={denominationId}
              onChange={(e) => applyDenomination(e.target.value)}
              className="input-gold w-full text-sm"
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
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Item name
            </label>
            <ItemNameField
              options={itemNames}
              value={itemName}
              onChange={setItemName}
              onOptionsChange={onItemNamesChange}
              className="input-gold w-full text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Metal
              </label>
              <select
                value={metalId}
                onChange={(e) => {
                  handleMetalChange(e.target.value);
                  setDenominationId("");
                }}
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
                onChange={(id) => {
                  setPurityId(id);
                  setDenominationId("");
                }}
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

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                {rateType === "FIXED" ? "Rate / g (₹)" : "Prov. rate / g"}
              </label>
              <input
                type="text"
                placeholder={rateType === "FIXED" ? "e.g. 7200.00" : "Optional"}
                value={ratePerGram}
                onChange={(e) => setRatePerGram(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Making (₹)
              </label>
              <input
                type="text"
                placeholder="0.00"
                value={makingCharge}
                onChange={(e) => setMakingCharge(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Wastage (₹)
              </label>
              <input
                type="text"
                placeholder="0.00"
                value={wastage}
                onChange={(e) => setWastage(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Discount (₹)
              </label>
              <input
                type="text"
                placeholder="0.00"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
          </div>

          <GstFields
            gstPct={gstPct}
            gstAmount={gstAmount}
            taxable={purchaseBill.subtotal}
            onPctChange={(pct, computed) => {
              setGstPct(pct);
              setGstAmount(computed);
            }}
            onAmountChange={setGstAmount}
          />

          {rateType === "UNFIXED" && rateNum === 0 && makingNum === 0 && wastageNum === 0 && discountNum === 0 && gstAmtNum === 0 ? (
            <div className="flex w-full items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3">
              <span className="font-semibold text-amber-800">Provisional Total</span>
              <span className="font-mono text-sm font-bold text-amber-800">Awaiting Price Fix</span>
            </div>
          ) : (
            <BillBreakupPanel
              title={rateType === "FIXED" ? "Purchase total" : "Provisional total"}
              metalAmount={purchaseBill.metalAmount}
              makingCharge={purchaseBill.makingCharge}
              wastage={purchaseBill.wastage}
              discountAmount={purchaseBill.discountAmount}
              subtotal={purchaseBill.subtotal}
              gstPct={purchaseBill.gstPct}
              gstAmount={purchaseBill.gstAmount}
              grandTotal={purchaseBill.lineTotal}
            />
          )}

          <CashBankSettlementFields
            invoiceTotal={previewTotal}
            deliveryStatus={deliveryStatus}
            onDeliveryStatusChange={setDeliveryStatus}
            billStatus={{ pending: pendingInvoice, onChange: setPendingInvoice, completedLabel: "Received" }}
            deliveredLabel="Received"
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
            availableCredit={activeAvailableCredit}
            creditUsed={creditUsed}
            onCreditUsedChange={(v) => {
              setCreditTouched(true);
              setCreditUsed(v);
            }}
            creditLabel={activeCreditLabels.creditLabel}
            excessLabel={activeCreditLabels.excessLabel}
            writeOffAmount={writeOffAmount}
            onWriteOffAmountChange={setWriteOffAmount}
            waiveExcess={waiveExcess}
            onWaiveExcessChange={setWaiveExcess}
          />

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

        <div className="flex flex-shrink-0 flex-col gap-2 border-t border-[var(--gs-border)] bg-[#fefdfb] px-5 py-4 sm:flex-row sm:justify-end">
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
  customers,
  bankAccounts,
  denominations,
  itemNames,
  onItemNamesChange,
  isAdmin,
  readOnly,
  onClose,
  onError,
  onSaved,
  onFixRate,
}: {
  purchase: PurchaseRow;
  metals: PurchasesClientProps["metals"];
  suppliers: PurchasesClientProps["suppliers"];
  customers: PurchasesClientProps["customers"];
  bankAccounts: PurchasesClientProps["bankAccounts"];
  denominations: DenominationOption[];
  itemNames: ItemNameOption[];
  onItemNamesChange: (next: ItemNameOption[]) => void;
  isAdmin: boolean;
  readOnly: boolean;
  onClose: () => void;
  onError: (msg: string) => void;
  onSaved: (updated: PurchaseRow, vouchers?: PaymentVoucherSlip[]) => void;
  onFixRate?: () => void;
}) {
  const isDraft = purchase.status === "DRAFT";
  const rateLocked = purchase.rateStatus === "FIXED";
  const locked = readOnly || purchase.status === "CANCELLED";
  /** Draft: any staff. Posted: admin (stock reverse→repost). */
  const canEditMetal = !locked && (isDraft || isAdmin);
  const allParties = [...suppliers, ...customers];

  const [invoiceNumber, setInvoiceNumber] = useState(purchase.invoiceNumber);
  const [date, setDate] = useState(
    () => shopDayKey(purchase.date),
  );
  const [selectedSupplierId, setSelectedSupplierId] = useState(purchase.counterpartyId || "");
  const [selectedPartySide, setSelectedPartySide] = useState<PartySelectionSide>("");
  const [supplierName, setSupplierName] = useState(purchase.supplierName);
  const [supplierContact, setSupplierContact] = useState(purchase.supplierContact || "");
  const [bookedForCounterpartyId, setBookedForCounterpartyId] = useState(
    purchase.bookedForCounterpartyId || "",
  );
  const [bookedForName, setBookedForName] = useState(
    purchase.bookedForCounterparty?.name || purchase.bookedForName || "",
  );
  const [metalId, setMetalId] = useState(purchase.metalId);
  const selectedMetal = metals.find((m) => m.id === metalId) || metals[0];
  const [metalPurities, setMetalPurities] = useState<PurityRow[]>(
    () => selectedMetal?.purities || [],
  );
  const [purityId, setPurityId] = useState(purchase.purityId);
  const [itemName, setItemName] = useState(purchase.itemName || "");
  const [denominationId, setDenominationId] = useState(purchase.denominationId || "");
  const [weightGrams, setWeightGrams] = useState(purchase.weightGrams);
  const [ratePerGram, setRatePerGram] = useState(purchase.ratePerGram);
  const [makingCharge, setMakingCharge] = useState(purchase.makingCharge || "");
  const [wastage, setWastage] = useState(purchase.wastage || "");
  const [discountAmount, setDiscountAmount] = useState(purchase.discountAmount || "");
  const [gstPct, setGstPct] = useState(purchase.gstPct || "");
  const [gstAmount, setGstAmount] = useState(purchase.gstAmount || "");
  const [notes, setNotes] = useState(purchase.notes || "");
  const [deliveryStatus, setDeliveryStatus] = useState<InvoiceDeliveryStatus>(
    deliveryStatusFromFlag(!!purchase.deliveryDone),
  );
  const [pendingInvoice, setPendingInvoice] = useState(Boolean(purchase.pendingInvoice));
  const [cashAmount, setCashAmount] = useState("");
  const [bankAmount, setBankAmount] = useState("");
  const [creditUsed, setCreditUsed] = useState("");
  const [writeOffAmount, setWriteOffAmount] = useState("");
  const [waiveExcess, setWaiveExcess] = useState(false);
  const [availableStoreCredit, setAvailableStoreCredit] = useState("0");
  const [availableVendorCredit, setAvailableVendorCredit] = useState("0");
  const [bankAccountId, setBankAccountId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [bankAccountError, setBankAccountError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const alreadyPaid = purchase.amountPaid || (purchase.paymentDone ? purchase.totalAmount : "0");
  const [purityPending, setPurityPending] = useState(false);

  useEffect(() => {
    if (!selectedSupplierId) {
      setAvailableStoreCredit("0");
      setAvailableVendorCredit("0");
      return;
    }
    let current = true;
    void getPartyDualBalanceAction(selectedSupplierId).then((res) => {
      if (!current) return;
      setAvailableStoreCredit(
        res.success && res.data
          ? new Decimal(res.data.cashOutstanding?.storeCreditBalance || 0).toFixed(2)
          : "0",
      );
      setAvailableVendorCredit(
        res.success && res.data
          ? new Decimal(res.data.cashOutstanding?.vendorCreditBalance || 0).toFixed(2)
          : "0",
      );
    });
    return () => {
      current = false;
    };
  }, [selectedSupplierId]);

  const weightNum = parseFloat(weightGrams) || 0;
  const purchaseBill = calculatePurchaseBilling({
    weightGrams,
    ratePerGram,
    makingCharge,
    wastage,
    discountAmount,
    gstPct,
    gstAmount: gstAmount.trim() === "" ? undefined : gstAmount,
  });
  const previewTotal =
    weightNum > 0 || purchaseBill.lineTotal.gt(0)
      ? purchaseBill.lineTotal.toFixed(2)
      : purchase.totalAmount;

  const applyDenomination = (id: string) => {
    setDenominationId(id);
    if (!id || !canEditMetal) return;
    const denom = denominations.find((d) => d.id === id);
    if (!denom) return;
    setMetalId(denom.metalId);
    setMetalPurities(metals.find((m) => m.id === denom.metalId)?.purities.filter((p) => p.isActive) || []);
    setPurityId(denom.purityId);
    setWeightGrams(String(denom.weightGrams));
    setItemName(denom.name);
    if (parseFloat(denom.premiumAmount) > 0) {
      setMakingCharge(String(denom.premiumAmount));
    }
  };

  const handleSupplierSelect = (
    id: string,
    row?: { name: string; phone?: string | null },
    side?: PartySelectionSide,
  ) => {
    setSelectedSupplierId(id);
    setSelectedPartySide(id ? side || "" : "");
    const s = row || allParties.find((x) => x.id === id);
    if (s) {
      setSupplierName(s.name);
      setSupplierContact(s.phone || "");
    } else if (!id) {
      setSupplierName("");
      setSupplierContact("");
    }
  };

  const activeCreditBook = resolvePartyCreditBook({
    partyId: selectedSupplierId,
    selectedSide: selectedPartySide,
    customers,
    parties: suppliers,
    fallbackBook: "VENDOR",
  });
  const activeAvailableCredit =
    activeCreditBook === "CUSTOMER" ? availableStoreCredit : availableVendorCredit;
  const activeCreditLabels = partyCreditLabels(activeCreditBook);

  const handleMetalChange = (newMetalId: string) => {
    if (!canEditMetal) return;
    setMetalId(newMetalId);
    const m = metals.find((x) => x.id === newMetalId);
    const p = m?.purities.filter((x) => x.isActive) || [];
    setMetalPurities(p);
    setPurityId(defaultPurityId(p, m?.code));
    setDenominationId("");
  };

  const showModalError = (msg: string, bankErr?: string) => {
    setFormError(msg);
    setBankAccountError(bankErr || null);
  };

  const handleSave = async () => {
    if (locked || loading || purityPending) return;
    setFormError(null);
    setBankAccountError(null);
    if (!supplierName.trim()) {
      showModalError("Please select a vendor");
      return;
    }
    if (canEditMetal && weightNum <= 0) {
      showModalError("Weight must be greater than 0");
      return;
    }
    if (canEditMetal && !purityId) {
      showModalError("Select a purity before saving");
      return;
    }
    const settlement = calculateCashBankSettlement({
      invoiceTotal: previewTotal,
      cashAmount,
      bankAmount,
      creditUsed,
      writeOffAmount,
      waiveExcess,
      alreadyPaid,
    });
    const hasSettlement =
      settlement.amountPaid.gt(0) ||
      settlement.creditUsed.gt(0) ||
      settlement.appliedWriteOff.gt(0);
    const deliveryDone = deliveryStatus === "DELIVERED";
    if (settlement.bank.gt(0) && !bankAccountId) {
      showModalError(
        "Select a bank account for the bank payment leg",
        "Select a bank account for the bank payment leg",
      );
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
      bookedForCounterpartyId: bookedForCounterpartyId || null,
      bookedForName: bookedForName.trim() || null,
      metalId: canEditMetal && metalId !== purchase.metalId ? metalId : undefined,
      purityId: canEditMetal && purityId !== purchase.purityId ? purityId : undefined,
      itemName: itemName.trim() || null,
      denominationId: denominationId || null,
      weightGrams: canEditMetal && weightGrams !== purchase.weightGrams ? weightGrams : undefined,
      ratePerGram: !rateLocked && isDraft ? ratePerGram : undefined,
      makingCharge: makingCharge.trim() || null,
      wastage: wastage.trim() || null,
      discountAmount: discountAmount.trim() || null,
      gstPct: gstPct.trim() || null,
      gstAmount: gstAmount.trim() || null,
      paymentMode: hasSettlement ? settlement.paymentMode : undefined,
      notes: notes.trim() || null,
      deliveryDone: deliveryDone !== Boolean(purchase.deliveryDone) ? deliveryDone : undefined,
      pendingInvoice: pendingInvoice !== Boolean(purchase.pendingInvoice) ? pendingInvoice : undefined,
      ...(
        hasSettlement
          ? {
              paymentStatus: settlement.paymentStatus,
              cashAmount: cashAmount || undefined,
              bankAmount: bankAmount || undefined,
              creditUsed: settlement.creditUsed.gt(0) ? settlement.creditUsed.toFixed(2) : undefined,
              creditBook: activeCreditBook,
              writeOffAmount: settlement.appliedWriteOff.gt(0) ? settlement.appliedWriteOff.toFixed(2) : undefined,
              waiveExcess,
              bankAccountId: bankAccountId || undefined,
            }
          : {}
      ),
    });
    setLoading(false);
    if (!res.success || !res.data) {
      showModalError(res.error || "Failed to update purchase");
      return;
    }
    const data = res.data as Partial<PurchaseRow>;
    const metal =
      data.metal || metals.find((m) => m.id === (data.metalId || metalId)) || purchase.metal;
    const resolvedPurityId = data.purityId || purityId;
    const purity =
      data.purity ||
      metalPurities.find((p) => p.id === resolvedPurityId) ||
      metals.find((m) => m.id === metal.id)?.purities.find((p) => p.id === resolvedPurityId) ||
      purchase.purity;
    const metalLabel =
      `${metal.name} ${purity.label}`.trim();
    const printSettlement = invoicePrintSettlement({
      invoiceTotal: data.totalAmount || previewTotal || purchase.totalAmount,
      amountPaid: settlement.totalPaid.toFixed(2),
    });
    const weightForPrint = String(data.weightGrams || weightGrams || purchase.weightGrams);
    const vouchers: PaymentVoucherSlip[] = (
      (res as { paymentVouchers?: PaymentVoucherSlip[] }).paymentVouchers || []
    ).map((v) => ({
      ...v,
      metalWeightGrams: weightForPrint,
      metalLabel,
      ...printSettlement,
    }));
    if (deliveryStatus === "DELIVERED" && !purchase.deliveryDone) {
      vouchers.push(
        buildMetalDeliverySlip({
          invoiceId: purchase.id,
          invoiceNumber: purchase.invoiceNumber,
          partyName: supplierName.trim() || purchase.supplierName,
          weightGrams: weightForPrint,
          metalLabel,
          direction: "IN",
          invoiceTotal: printSettlement.invoiceTotalAmount,
          amountPaid: printSettlement.invoiceAmountPaid,
        }) as PaymentVoucherSlip,
      );
    }
    onSaved(
      {
        ...purchase,
        ...data,
        bookedForCounterpartyId: data.bookedForCounterpartyId ?? (bookedForCounterpartyId || null),
        bookedForName: data.bookedForName ?? (bookedForName.trim() || null),
        bookedForCounterparty:
          data.bookedForCounterparty ??
          (bookedForCounterpartyId
            ? {
                id: bookedForCounterpartyId,
                name: bookedForName.trim() || purchase.bookedForCounterparty?.name || "",
                phone: null,
              }
            : null),
        itemName: data.itemName !== undefined ? data.itemName : itemName.trim() || null,
        denominationId: data.denominationId !== undefined ? data.denominationId : denominationId || null,
        metal,
        purity: { ...purity, fineness: String(purity.fineness) },
        paymentDone: data.paymentDone ?? purchase.paymentDone,
        deliveryDone: data.deliveryDone ?? purchase.deliveryDone,
        makingCharge: data.makingCharge !== undefined ? data.makingCharge : makingCharge.trim() || null,
        wastage: data.wastage !== undefined ? data.wastage : wastage.trim() || null,
        paymentStatus: data.paymentStatus ?? settlement.paymentStatus,
        paymentMode: data.paymentMode ?? purchase.paymentMode,
        amountPaid:
          data.amountPaid ??
          settlement.alreadyPaid
            .plus(settlement.creditUsed)
            .plus(settlement.appliedToInvoice)
            .plus(settlement.writeOff)
            .toFixed(2),
        creditUsed:
          data.creditUsed ??
          new Decimal(purchase.creditUsed || 0).plus(settlement.creditUsed).toFixed(2),
        excessCredit:
          data.excessCredit ??
          new Decimal(purchase.excessCredit || 0).plus(settlement.excessCredit).toFixed(2),
        writeOffAmount:
          data.writeOffAmount ??
          new Decimal(purchase.writeOffAmount || 0).plus(settlement.writeOff).toFixed(2),
      } as PurchaseRow,
      vouchers,
    );
  };

  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="flex max-h-[min(95vh,calc(100dvh-2rem))] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] shadow-2xl">
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-xl font-bold text-[var(--text-primary)]">{readOnly ? "View Purchase" : "Edit Purchase"}</h3>
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
              {purchase.status} · {formatDate(purchase.createdAt)} · {purchase.createdBy.name}
            </p>
          </div>
          <span className="shrink-0 rounded bg-[var(--gs-primary)]/10 px-2 py-0.5 font-mono text-xs font-bold text-[var(--gs-primary)]">
            {purchase.invoiceNumber}
          </span>
        </div>

        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 py-4 text-xs">
          <fieldset disabled={readOnly} className="m-0 min-w-0 space-y-3 border-0 p-0">
          {readOnly && (
            <div className="space-y-1 rounded-xl border border-[var(--gs-border)] p-3">
              <p className="font-semibold">{purchase.supplierName}{purchase.supplierContact ? ` · ${purchase.supplierContact}` : ""}</p>
              {(purchase.bookedForCounterparty?.name || purchase.bookedForName) && (
                <p>Booked for: {purchase.bookedForCounterparty?.name || purchase.bookedForName}</p>
              )}
              <p>{purchase.metal.name} · {purchase.purity.label} · {paymentOptionLabel(purchase.paymentMode)}</p>
              {purchase.fixedAt && <p>Rate fixed {formatDate(purchase.fixedAt)}{purchase.fixingNotes ? ` · ${purchase.fixingNotes}` : ""}</p>}
              {purchase.cancelReason && <p className="text-red-600">{purchase.cancelReason}</p>}
            </div>
          )}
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

          <PartyCustomerSelectRow
            customers={customers}
            parties={suppliers}
            value={selectedSupplierId}
            onChange={handleSupplierSelect}
            disabled={locked}
            returnTo="/purchases"
            partyLabel="Party"
            labelStyle={{ color: "#8b4513" }}
          />

          <UnifiedPartySelect
            customers={customers}
            parties={suppliers}
            value={bookedForCounterpartyId}
            onChange={(id, row) => {
              setBookedForCounterpartyId(id);
              setBookedForName(id ? row?.name || allParties.find((x) => x.id === id)?.name || "" : "");
            }}
            disabled={locked}
            label="Book for (Optional)"
            placeholder="Search party or customer to book for..."
            returnTo="/purchases"
            labelStyle={{ color: "#8b4513" }}
          />

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Denomination (coin / bar)
            </label>
            <select
              value={denominationId}
              disabled={locked}
              onChange={(e) => applyDenomination(e.target.value)}
              className="input-gold w-full text-sm"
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
            <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
              Item name
            </label>
            <ItemNameField
              options={itemNames}
              value={itemName}
              onChange={setItemName}
              onOptionsChange={onItemNamesChange}
              disabled={locked}
              className="input-gold w-full text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Metal
              </label>
              <select
                value={metalId}
                disabled={!canEditMetal || purityPending || loading}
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
                  onChange={(id) => {
                    if (id !== purityId) setDenominationId("");
                    setPurityId(id);
                  }}
                  onPuritiesChange={setMetalPurities}
                  onPendingChange={setPurityPending}
                  disabled={loading}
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

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                value={ratePerGram}
                disabled={locked || rateLocked || !isDraft}
                onChange={(e) => setRatePerGram(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Making (₹)
              </label>
              <input
                type="text"
                value={makingCharge}
                disabled={locked}
                onChange={(e) => setMakingCharge(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Wastage (₹)
              </label>
              <input
                type="text"
                value={wastage}
                disabled={locked}
                onChange={(e) => setWastage(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
                Discount (₹)
              </label>
              <input
                type="text"
                value={discountAmount}
                disabled={locked}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="input-gold w-full font-mono text-sm"
              />
            </div>
          </div>

          <GstFields
            gstPct={gstPct}
            gstAmount={gstAmount}
            taxable={purchaseBill.subtotal}
            disabled={locked}
            onPctChange={(pct, computed) => {
              setGstPct(pct);
              setGstAmount(computed);
            }}
            onAmountChange={setGstAmount}
          />

          <BillBreakupPanel
            title="Purchase total"
            metalAmount={purchaseBill.metalAmount}
            makingCharge={purchaseBill.makingCharge}
            wastage={purchaseBill.wastage}
            discountAmount={purchaseBill.discountAmount}
            subtotal={purchaseBill.subtotal}
            gstPct={purchaseBill.gstPct}
            gstAmount={purchaseBill.gstAmount}
            grandTotal={previewTotal}
          />

          <CashBankSettlementFields
            invoiceTotal={previewTotal}
            alreadyPaid={alreadyPaid}
            deliveryStatus={deliveryStatus}
            onDeliveryStatusChange={setDeliveryStatus}
            billStatus={{ pending: pendingInvoice, onChange: setPendingInvoice, completedLabel: "Received" }}
            deliveredLabel="Received"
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
            availableCredit={activeAvailableCredit}
            creditUsed={creditUsed}
            onCreditUsedChange={setCreditUsed}
            creditLabel={activeCreditLabels.creditLabel}
            excessLabel={activeCreditLabels.excessLabel}
            writeOffAmount={writeOffAmount}
            onWriteOffAmountChange={setWriteOffAmount}
            waiveExcess={waiveExcess}
            onWaiveExcessChange={setWaiveExcess}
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
          </fieldset>
        </div>

        <div className="flex flex-shrink-0 flex-col gap-2 border-t border-[var(--gs-border)] bg-[#fefdfb] px-5 py-4">
          {formError && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
              <span>{formError}</span>
              <button
                type="button"
                onClick={() => setFormError(null)}
                className="shrink-0 text-[10px] font-bold uppercase text-red-600 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border py-2.5 text-sm font-bold sm:w-auto sm:min-w-[6.5rem] sm:px-4"
              style={{ borderColor: "#c9a96e", color: "#6b3a2a" }}
            >
              {readOnly ? "Close" : "Cancel"}
            </button>
            {!locked && (
              <button
                type="button"
                disabled={loading || purityPending}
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
      <div className="max-h-[min(92vh,calc(100dvh-2rem))] w-full max-w-md overflow-y-auto bg-[var(--bg-card)] border border-[var(--border-primary)] rounded-2xl p-6 shadow-2xl space-y-4">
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
