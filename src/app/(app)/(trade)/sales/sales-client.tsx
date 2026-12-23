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
  Eye,
  Send,
  Trash2,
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
  deleteSaleAction,
  deleteSaleDraftAction,
  fixSaleRateAction,
  setSalePendingInvoiceAction,
  updateSaleAction,
} from "@/backend/actions/sale-actions";
import { getPartyDualBalanceAction } from "@/backend/actions/settlement-actions";
import { BillStatusSelect } from "@/frontend/components/trade/bill-status-select";
import { ItemNameField } from "@/frontend/components/ui/item-name-field";
import type { ItemNameOption } from "@/shared/utils/item-name";
import { isDeletedTrade } from "@/shared/utils/draft-deletion";
import { CorrectRecordedSettlement, useAutoCorrectRecordedSettlement } from "@/frontend/components/trade/correct-recorded-settlement";
import type { RecordedTradeSettlement } from "@/shared/types/recorded-trade-settlement";
import type { SaleItemPriceInput } from "@/backend/validations/sale";
import { getPaymentsListAction } from "@/backend/actions/payment-actions";
import { fulfillRateBlockAction } from "@/backend/actions/rate-block-actions";
import { getAvailableStockAction } from "@/backend/actions/stock-actions";
import { outstandingMeaning } from "@/shared/domain/outstanding-sign";
import { formatCurrency, formatGrams, formatDate } from "@/shared/utils/helpers";
import { isBankPurchase, paymentOptionLabel, summarizePurchases } from "@/shared/utils/purchase-summary";
import {
  calculateSaleBill,
  calculateSaleLineBilling,
  gstOverrideForEdit,
} from "@/shared/utils/sale-billing";
import {
  deliveryStatusFromFlag,
  INVOICE_DELIVERY_STATUS_OPTIONS,
  INVOICE_PAYMENT_STATUS_OPTIONS,
  paymentStatusFromAmounts,
  type InvoiceDeliveryStatus,
  type InvoicePaymentStatus,
} from "@/shared/utils/invoice-settlement";
import { appliedSettlementAfterPriceEdit, calculateCashBankSettlement } from "@/shared/utils/cash-bank-settlement";
import {
  partyCreditLabels,
  resolvePartyCreditBook,
  type PartySelectionSide,
} from "@/shared/utils/party-credit-book";
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";
import { UnifiedPartySelect } from "@/frontend/components/parties/party-customer-select-row";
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
import { CashBankSettlementFields } from "@/frontend/components/trade/cash-bank-settlement-fields";
import { BillBreakupPanel, GstFields } from "@/frontend/components/trade/bill-breakup-panel";
import { InvoicePrintDialog } from "@/frontend/components/invoices/invoice-print-dialog";
import { mapSaleToTaxInvoice, type TaxInvoiceBillData } from "@/shared/print/tax-invoice";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange, shopDayKey } from "@/shared/utils/dates";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";
import { useSuggestedVoucher } from "@/frontend/hooks/use-suggested-voucher";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";
import type { PaymentMode, TransactionStatus } from "@/backend/db/types";
import { useRouter } from "next/navigation";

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
  wastage?: string | null;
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
  itemName: string;
  denominationId: string;
  metalId: string;
  purityId: string;
  weightGrams: string;
  ratePerGram: string;
  makingCharge: string;
  wastage: string;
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
  bookedForCounterpartyId?: string | null;
  bookedForName?: string | null;
  metalId: string;
  purityId: string;
  weightGrams: string;
  ratePerGram: string;
  totalAmount: string;
  amountPaid?: string;
  creditUsed?: string;
  excessCredit?: string;
  excessWaived?: string;
  writeOffAmount?: string;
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
  bookedForCounterparty?: { id: string; name: string; phone?: string | null } | null;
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
  initialItemNames: ItemNameOption[];
  userRole: "ADMIN" | "STAFF";
}

export function SalesClient({
  initialSales,
  metals,
  buyers,
  parties,
  bankAccounts,
  bookings,
  initialItemNames,
  userRole,
}: SalesClientProps) {
  const [sales, setSales] = useState(initialSales);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [metalFilter, setMetalFilter] = useState<string>("ALL");
  const [rateStatusFilter, setRateStatusFilter] = useState("ALL");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [buyerFilter, setBuyerFilter] = useState("ALL");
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
  const [makingMin, setMakingMin] = useState("");
  const [makingMax, setMakingMax] = useState("");
  const [totalMin, setTotalMin] = useState("");
  const [totalMax, setTotalMax] = useState("");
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
  const [viewRecord, setViewRecord] = useState(false);
  function openRecord(record: SaleRow, readOnly = false) {
    setViewRecord(readOnly);
    setSelectedSale(record);
  }
  const [cancellingSale, setCancellingSale] = useState<SaleRow | null>(null);
  const [fixingSale, setFixingSale] = useState<SaleRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const deletingDraft = cancellingSale?.status === "DRAFT";
  const reversingPosted = cancellingSale?.status === "POSTED";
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
  const [itemNames, setItemNames] = useState<ItemNameOption[]>(initialItemNames);
  useEffect(() => {
    setItemNames(initialItemNames);
  }, [initialItemNames]);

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
            metalName: item.metal?.name || sale.metal?.name,
            metalCode: item.metal?.code || sale.metal?.code,
            purityLabel: item.purity?.label || sale.purity?.label,
            weightGrams: item.weightGrams,
            ratePerGram: item.ratePerGram,
            makingCharge: item.makingCharge,
            wastage: item.wastage,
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

  const buyerOptions = collectDistinctLabels(sales, (s) => s.counterparty?.name || s.buyerName);
  const bookedForOptions = collectDistinctLabels(
    sales,
    (s) => s.bookedForCounterparty?.name || s.bookedForName,
  );
  const purityOptions = collectDistinctLabels(sales, (s) => {
    const lineLabels = (s.items || [])
      .filter((item) => metalFilter === "ALL" || item.metalId === metalFilter)
      .map((item) => item.purity?.label);
    const headerMatch = metalFilter === "ALL" || s.metalId === metalFilter ? [s.purity?.label] : [];
    return [...headerMatch, ...lineLabels];
  });
  const itemOptions = collectDistinctLabels(sales, (s) =>
    (s.items || []).map((item) => item.itemName),
  );

  const activeAdvancedFilterCount = countActiveFilterValues([
    { value: statusFilter, defaultValue: "ALL" },
    { value: rateStatusFilter, defaultValue: "ALL" },
    { value: metalFilter, defaultValue: "ALL" },
    { value: buyerFilter, defaultValue: "ALL" },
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
    { value: makingMin, defaultValue: "" },
    { value: makingMax, defaultValue: "" },
    { value: totalMin, defaultValue: "" },
    { value: totalMax, defaultValue: "" },
  ]);

  const resetAllFilters = () => {
    setSearch("");
    setStatusFilter("ALL");
    setRateStatusFilter("ALL");
    setMetalFilter("ALL");
    setBuyerFilter("ALL");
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
    setMakingMin("");
    setMakingMax("");
    setTotalMin("");
    setTotalMax("");
  };

  const filtered = sales.filter((s) => {
    const customerLabel = s.counterparty?.name || s.buyerName || "";
    const bookedForLabel = s.bookedForCounterparty?.name || s.bookedForName || "";
    const itemLabels = (s.items || []).map((item) => item.itemName || "").filter(Boolean);
    const matchesSearch =
      !search.trim() ||
      matchesTextFilter(
        [s.invoiceNumber, customerLabel, s.buyerName, bookedForLabel, ...itemLabels, s.notes]
          .filter(Boolean)
          .join(" "),
        search,
      );

    if (isDeletedTrade(s)) return false;
    const matchesStatus = statusFilter === "ALL" || s.status === statusFilter;
    const matchesMetal = metalFilter === "ALL"
      || s.metalId === metalFilter
      || (s.items || []).some((item) => item.metalId === metalFilter);
    const matchesDate = inDateRange(s.date, dateFrom, dateTo);
    const matchesRateStatus =
      rateStatusFilter === "ALL" || (s.rateStatus ?? "FIXED") === rateStatusFilter;
    const matchesBuyer = buyerFilter === "ALL" || customerLabel === buyerFilter;
    const matchesBookedFor =
      bookedForFilter === "ALL"
        ? true
        : bookedForFilter === "__NONE__"
          ? !bookedForLabel
          : bookedForLabel === bookedForFilter;
    const matchesPurity =
      purityFilter === "ALL" ||
      s.purity?.label === purityFilter ||
      (s.items || []).some((item) => item.purity?.label === purityFilter);
    const matchesItem = itemFilter === "ALL" || itemLabels.includes(itemFilter);
    const matchesMode = paymentModeFilter === "ALL" || s.paymentMode === paymentModeFilter;
    const resolvedPaymentStatus =
      s.paymentStatus ||
      paymentStatusFromAmounts(
        s.totalAmount,
        s.amountPaid || (s.paymentDone ? s.totalAmount : "0"),
      );
    const matchesPaymentStatus =
      paymentStatusFilter === "ALL" ||
      (s.status !== "CANCELLED" && resolvedPaymentStatus === paymentStatusFilter);
    const matchesDelivery =
      deliveryFilter === "ALL" ||
      (s.status !== "CANCELLED" && deliveryStatusFromFlag(!!s.deliveryDone) === deliveryFilter);
    const matchesBill =
      billFilter === "ALL" ||
      (s.status !== "CANCELLED" &&
        (billFilter === "PENDING" ? Boolean(s.pendingInvoice) : !s.pendingInvoice));
    const matchesWeight = matchesNumberRange(s.weightGrams, weightMin, weightMax);
    const matchesRate = matchesNumberRange(s.ratePerGram, rateMin, rateMax);
    const matchesMaking = matchesNumberRange(s.makingCharge || 0, makingMin, makingMax);
    const matchesTotal = matchesNumberRange(s.totalAmount, totalMin, totalMax);

    return (
      matchesSearch &&
      matchesStatus &&
      matchesMetal &&
      matchesDate &&
      matchesRateStatus &&
      matchesBuyer &&
      matchesBookedFor &&
      matchesPurity &&
      matchesItem &&
      matchesMode &&
      matchesPaymentStatus &&
      matchesDelivery &&
      matchesBill &&
      matchesWeight &&
      matchesRate &&
      matchesMaking &&
      matchesTotal
    );
  });

  const summary = summarizePurchases(filtered);
  const totalWeight = filtered.reduce((sum, row) => {
    if (row.status === "CANCELLED") return sum;
    return sum.plus(row.weightGrams || 0);
  }, new Decimal(0));

  const setBillPending = (sale: SaleRow, next: boolean) => {
    startTransition(async () => {
      const res = await setSalePendingInvoiceAction(sale.id, next);
      if (!res.success) {
        setErrorMsg(res.error || "Could not update bill status");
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
        <div className="relative w-full min-w-0 sm:w-52 sm:shrink-0">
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
        <FilterField label="Customer / Party">
          <select
            value={buyerFilter}
            onChange={(e) => setBuyerFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All customers</option>
            {buyerOptions.map((b) => (
              <option key={b} value={b}>
                {b}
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
            <option value="DELIVERED">Delivered</option>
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
            <option value="RECEIVED">Issued</option>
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
          label="Making (₹)"
          minValue={makingMin}
          maxValue={makingMax}
          onMinChange={setMakingMin}
          onMaxChange={setMakingMax}
        />
        <FilterRangeField
          label="Total (₹)"
          minValue={totalMin}
          maxValue={totalMax}
          onMinChange={setTotalMin}
          onMaxChange={setTotalMax}
        />
      </TableFiltersDrawer>

      <div className="overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex items-center justify-between border-b border-[var(--gs-border)] px-4 py-3">
          <h2 className="text-sm font-bold text-[var(--brown)]">Sale register</h2>
          <span className="rounded-full bg-[var(--cream-dark)] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
            Showing {filtered.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full min-w-[66rem] text-left text-[11px]">
            <thead>
              <tr>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Date</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Invoice</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Customer</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Booked For</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Metal</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Wt</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Rate/g</th>
                <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Making</th>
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
                  <td colSpan={15} className="p-8 text-center text-xs text-[var(--text-muted)]">
                    No sale transactions found. Add a sale to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => s.status !== "CANCELLED" && openRecord(s)}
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
                      className="max-w-[9.5rem] px-2 py-2"
                      title={
                        [
                          s.counterparty?.name || s.buyerName || "Walk-in",
                          s.buyerContact || s.counterparty?.phone || "",
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      }
                    >
                      <div className="truncate font-semibold text-[var(--text-primary)]">
                        {s.counterparty?.name || s.buyerName || "Walk-in"}
                      </div>
                      {(s.buyerContact || s.counterparty?.phone) && (
                        <div className="truncate text-[10px] font-normal text-[var(--text-muted)]">
                          {s.buyerContact || s.counterparty?.phone}
                        </div>
                      )}
                    </td>
                    <td
                      className="max-w-[7.5rem] truncate px-2 py-2 text-[var(--text-secondary)]"
                      title={s.bookedForCounterparty?.name || s.bookedForName || ""}
                    >
                      {s.bookedForCounterparty?.name || s.bookedForName ? (
                        <span className="font-medium text-[var(--brown)]">
                          {s.bookedForCounterparty?.name || s.bookedForName}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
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
                      <span
                        className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          isBankPurchase(s.paymentMode)
                            ? "bg-[var(--brown)]/10 text-[var(--brown)]"
                            : s.paymentMode === "CASH"
                            ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                            : "bg-[var(--cream-dark)] text-[var(--text-secondary)]"
                        }`}
                        title={paymentOptionLabel(s.paymentMode)}
                      >
                        {paymentOptionLabel(s.paymentMode)}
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
                    <td className="whitespace-nowrap px-2 py-2" onClick={(e) => e.stopPropagation()}>
                      {s.status === "CANCELLED" ? (
                        <span className="text-[10px] font-bold text-red-600">—</span>
                      ) : (
                        <BillStatusSelect
                          pending={Boolean(s.pendingInvoice)}
                          onChange={(pending) => setBillPending(s, pending)}
                          completedLabel="Issued"
                          disabled={isPending}
                          className="input-gold !w-auto min-w-0 py-1 pl-1.5 pr-1 text-[10px] font-semibold"
                        />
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
                        {s.status === "POSTED" ? "Posted" : s.status === "DRAFT" ? "Draft" :
                          "Cancelled"}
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
                        {s.status !== "CANCELLED" && (
                          <button
                            type="button"
                            onClick={() => openRecord(s)}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)]"
                            title="Edit sale"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openRecord(s, true)}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)]"
                          title="View sale"
                          aria-label={`View sale ${s.invoiceNumber}`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {isBankPurchase(s.paymentMode) && s.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setBillPending(s, !s.pendingInvoice)}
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
                        {s.status === "DRAFT" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              setCancelError(null);
                              setCancellingSale(s);
                            }}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-red-500/30 bg-red-500/10 text-red-600 hover:bg-red-500/20 disabled:opacity-40"
                            title="Delete draft"
                            aria-label={`Delete sale draft ${s.invoiceNumber}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {s.status !== "DRAFT" && isAdmin && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              setCancelError(null);
                              setCancellingSale(s);
                            }}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-red-500/30 bg-red-500/10 text-red-500 hover:bg-red-500/20"
                            title={s.status === "POSTED" ? "Delete and reverse sale" : "Delete sale"}
                            aria-label={`Delete sale ${s.invoiceNumber}`}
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

      {/* New Sale Modal */}
      {showNewModal && (
        <NewSaleModal
          key={paramRateBlockId || "new-sale"}
          metals={metals}
          buyers={buyers}
          parties={parties}
          bankAccounts={bankAccounts}
          itemNames={itemNames}
          onItemNamesChange={setItemNames}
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
          readOnly={viewRecord}
          metals={metals}
          buyers={buyers}
          parties={parties}
          bankAccounts={bankAccounts}
          itemNames={itemNames}
          onItemNamesChange={setItemNames}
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
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sale-cancel-title"
            className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-primary)] rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 id="sale-cancel-title" className="text-base font-bold text-red-500 flex items-center gap-2">
              <Trash2 className="h-4 w-4" />
              <span>{reversingPosted ? "Delete and reverse sale" : deletingDraft ? "Delete draft" : "Delete sale"} {cancellingSale.invoiceNumber}</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {cancellingSale.status === "CANCELLED"
                ? "This removes the voucher from the register and records the deletion."
                : deletingDraft
                ? isAdmin
                  ? "This removes the draft from the register and reverses linked payments or credit."
                  : "This removes the draft from the register. An admin must delete drafts with linked payments or credit."
                : `This action will return ${formatGrams(cancellingSale.weightGrams)} of stock in the ledger and reverse linked financial postings.`}
            </p>
            <div className="space-y-1">
              <label htmlFor="sale-cancel-reason" className="block text-xs font-semibold text-[var(--text-secondary)]">
                {reversingPosted ? "Reason for reversal" : "Reason for deletion"}
              </label>
              <textarea
                id="sale-cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full p-2.5 text-xs rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)]"
              />
            </div>
            {cancelError && <p role="alert" className="text-xs text-red-600">{cancelError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isPending}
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
                    setCancelError(null);
                    const remove = deletingDraft ? deleteSaleDraftAction : deleteSaleAction;
                    const res = await remove({
                      id: cancellingSale.id,
                      reason: cancelReason,
                    });
                    if (res.success) {
                      setSales((rows) => rows.filter((row) => row.id !== cancellingSale.id));
                      setCancellingSale(null);
                      setCancelReason("");
                    } else {
                      setCancelError(res.error || "Failed to delete sale");
                    }
                  });
                }}
                className="px-4 py-2 text-xs rounded-xl bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50 flex items-center gap-2"
              >
                {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {reversingPosted ? "Delete and reverse" : "Delete"}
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

const SALE_FORM_FIELD = "input-gold input-gold-sm";
const SALE_FORM_LABEL = "mb-1 block text-[10px] font-semibold uppercase tracking-wide text-[var(--brown)]";
const SALE_FORM_PANEL = "min-w-0 space-y-3 rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-3 sm:p-4";
const SALE_FORM_FRAME = "flex max-h-[calc(100dvh-1rem)] w-full max-w-[64rem] flex-col overflow-hidden rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] shadow-lg sm:max-h-[calc(100dvh-2rem)]";
const SALE_FORM_COLUMNS = "grid gap-4 min-[850px]:grid-cols-[minmax(0,1fr)_minmax(16rem,0.54fr)] min-[850px]:items-start";

function NewSaleModal({
  metals,
  buyers,
  parties,
  bankAccounts,
  itemNames,
  onItemNamesChange,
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
  itemNames: ItemNameOption[];
  onItemNamesChange: (next: ItemNameOption[]) => void;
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
  const [selectedPartySide, setSelectedPartySide] = useState<PartySelectionSide>("");
  const [buyerName, setBuyerName] = useState(prefillBuyer?.name || "");
  const [buyerContact, setBuyerContact] = useState(prefillBuyer?.phone || "");
  const [bookedForCounterpartyId, setBookedForCounterpartyId] = useState("");
  const [bookedForName, setBookedForName] = useState("");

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
  const [itemName, setItemName] = useState("");
  const [denominationId, setDenominationId] = useState("");
  const [weightGrams, setWeightGrams] = useState("");
  const [ratePerGram, setRatePerGram] = useState("");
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
  const [makingCharge, setMakingCharge] = useState("");
  const [wastage, setWastage] = useState("");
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
      itemName: `${metal.name} ${purity.label}`.trim(),
      denominationId: "",
      metalId: metal.id,
      purityId: purity.id,
      weightGrams: prefillRateBlock.weight || "",
      ratePerGram: prefillRateBlock.rate || "",
      makingCharge: "",
      wastage: "",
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
      setAvailableStoreCredit("0");
      setCreditUsed("");
      setCreditTouched(false);
      return;
    }
    let current = true;
    void getPartyDualBalanceAction(selectedBuyerId).then((res) => {
      if (!current) return;
      if (!res.success || !res.data) {
        setPartyPosition(null);
        setAvailableStoreCredit("0");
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
      setAvailableStoreCredit(
        new Decimal(res.data.cashOutstanding?.storeCreditBalance || 0).toFixed(2),
      );
      setAvailableVendorCredit(
        new Decimal(res.data.cashOutstanding?.vendorCreditBalance || 0).toFixed(2),
      );
    });
    return () => {
      current = false;
    };
  }, [selectedBuyerId]);

  // Reset purity to the selected metal's default.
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
    side?: PartySelectionSide,
  ) => {
    setSelectedBuyerId(id);
    setSelectedPartySide(id ? side || "" : "");
    setCreditTouched(false);
    setCreditUsed("");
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

  const activeCreditBook = resolvePartyCreditBook({
    partyId: selectedBuyerId,
    selectedSide: selectedPartySide,
    customers: buyers,
    parties,
    fallbackBook: "CUSTOMER",
  });
  const activeAvailableCredit =
    activeCreditBook === "CUSTOMER" ? availableStoreCredit : availableVendorCredit;
  const activeCreditLabels = partyCreditLabels(activeCreditBook);

  const weightNum = parseFloat(weightGrams) || 0;
  const rateNum = parseFloat(ratePerGram) || 0;
  const availableNum = parseFloat(availableStockGrams) || 0;
  const isInsufficient = weightNum > availableNum;
  const selectedPurity = metalPurities.find((p) => p.id === purityId);

  const editorLine = (): DraftLine => ({
    itemName: itemName.trim() || `${selectedMetal?.name || ""} ${selectedPurity?.label || ""}`.trim(),
    denominationId,
    metalId,
    purityId,
    weightGrams,
    ratePerGram,
    makingCharge,
    wastage,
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

  const lineAmount = (line: DraftLine) =>
    calculateSaleLineBilling({
      weightGrams: line.weightGrams,
      ratePerGram: line.ratePerGram,
      makingCharge: line.makingCharge,
      wastage: line.wastage,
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
  const totalWastage = bill.wastage;
  const totalOther = bill.otherCharges;
  const totalDiscount = bill.discountAmount;
  const metalAmount = bill.metalAmount;
  const previewTotal = totalAmount.toFixed(2);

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
    setItemName("");
    setDenominationId("");
    setWeightGrams("");
    setRatePerGram("");
    setMakingCharge("");
    setWastage("");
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
      creditUsed: postImmediately ? creditUsed : "0",
      writeOffAmount: postImmediately ? writeOffAmount : "0",
      waiveExcess: postImmediately ? waiveExcess : false,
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
      bookedForCounterpartyId: bookedForCounterpartyId || null,
      bookedForName: bookedForName.trim() || null,
      rateType,
      paymentMode: settlement.paymentMode,
      notes: notes.trim() || undefined,
      deliveryDone: deliveryStatus === "DELIVERED",
      pendingInvoice,
      paymentStatus: postImmediately ? settlement.paymentStatus : "PENDING",
      cashAmount: postImmediately && settlement.cash.gt(0) ? settlement.cash.toFixed(2) : undefined,
      bankAmount: postImmediately && settlement.bank.gt(0) ? settlement.bank.toFixed(2) : undefined,
      creditUsed: postImmediately && settlement.creditUsed.gt(0) ? settlement.creditUsed.toFixed(2) : undefined,
      creditBook: postImmediately ? activeCreditBook : undefined,
      writeOffAmount:
        postImmediately && settlement.appliedWriteOff.gt(0)
          ? settlement.appliedWriteOff.toFixed(2)
          : undefined,
      waiveExcess: postImmediately ? waiveExcess : undefined,
      bankAccountId: postImmediately && bankAccountId ? bankAccountId : undefined,
      items: source.map((line) => ({
        itemName: line.itemName || undefined,
        denominationId: line.denominationId || undefined,
        metalId: line.metalId,
        purityId: line.purityId,
        weightGrams: line.weightGrams,
        ratePerGram: parseFloat(line.ratePerGram) > 0 ? line.ratePerGram : "0",
        makingCharge: line.makingCharge.trim() || undefined,
        wastage: line.wastage.trim() || undefined,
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
              metalName: metal?.name,
              metalCode: metal?.code,
              purityLabel: purity?.label,
              weightGrams: line.weightGrams,
              ratePerGram: line.ratePerGram,
              makingCharge: line.makingCharge,
              wastage: line.wastage,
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

  const field = SALE_FORM_FIELD;
  const lbl = SALE_FORM_LABEL;
  const lblColor = { color: "#8b4513" } as const;
  const resultingCash = partyPosition
    ? new Decimal(partyPosition.cash).plus(totalAmount).toFixed(2)
    : null;

  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="new-sale-heading" className={SALE_FORM_FRAME}>
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-4 py-3">
          <div className="min-w-0">
            <h3 id="new-sale-heading" className="text-lg font-bold text-[var(--text-primary)]">New Sale</h3>
          </div>
          <span className="shrink-0 rounded bg-[var(--gs-primary)]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--gs-primary)]">
            {invoiceNumber}
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[var(--cream)]/30 p-3 text-xs sm:p-4">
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

          <div className={SALE_FORM_COLUMNS}>
            <div className="min-w-0 space-y-4">
              <section className={SALE_FORM_PANEL}>
                <div className="grid max-w-[25rem] grid-cols-2 gap-3">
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

                <UnifiedPartySelect
                  customers={buyers}
                  parties={parties}
                  value={selectedBuyerId}
                  onChange={handleBuyerSelect}
                  required
                  returnTo="/sales"
                  label="Customer / Party"
                  placeholder="Search customer or party by name, mobile, alias..."
                  fieldClassName={field}
                  labelClassName={lbl}
                  labelStyle={lblColor}
                />

                <UnifiedPartySelect
                  customers={buyers}
                  parties={parties}
                  value={bookedForCounterpartyId}
                  onChange={(id, row) => {
                    setBookedForCounterpartyId(id);
                    setBookedForName(id ? row?.name || allParties.find((x) => x.id === id)?.name || "" : "");
                  }}
                  label="Book for (Optional)"
                  placeholder="Search customer or party to book for..."
                  returnTo="/sales"
                  fieldClassName={field}
                  labelClassName={lbl}
                  labelStyle={lblColor}
                />
              </section>
              <section className={SALE_FORM_PANEL} aria-labelledby="sale-entry-heading">
                <h4 id="sale-entry-heading" className="text-sm font-bold text-[var(--brown)]">
                  {editingIndex == null ? "Item details" : "Editing item " + (editingIndex + 1)}
                </h4>
                <div className="grid grid-cols-2 gap-3">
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
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div className="min-w-0">
                    <label className={lbl} style={lblColor}>Rate agreement</label>
                    <div className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setRateType("FIXED")}
                        aria-pressed={rateType === "FIXED"}
                        className={`rounded-md px-4 py-1.5 text-[11px] font-bold transition ${
                          rateType === "FIXED"
                            ? "bg-[var(--brown)] text-white"
                            : "text-[var(--brown)] hover:bg-white/60"
                        }`}
                      >
                        Fixed
                      </button>
                      <button
                        type="button"
                        onClick={() => setRateType("UNFIXED")}
                        aria-pressed={rateType === "UNFIXED"}
                        className={`rounded-md px-4 py-1.5 text-[11px] font-bold transition ${
                          rateType === "UNFIXED"
                            ? "bg-[var(--brown)] text-white"
                            : "text-[var(--brown)] hover:bg-white/60"
                        }`}
                      >
                        Unfixed
                      </button>
                    </div>
                  </div>
                  <div className="flex min-w-0 items-center gap-3 rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] px-2.5 py-1.5">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <Scale className="h-3.5 w-3.5 shrink-0 text-[var(--brown-light)]" />
                      <span className="font-semibold text-[var(--text-secondary)]">
                        Stock · {selectedMetal?.name} {metalPurities.find((p) => p.id === purityId)?.label}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] font-bold shrink-0 text-[var(--brown)]">
                      {checkingStock ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        formatGrams(availableStockGrams)
                      )}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="min-w-0">
                    <label className={lbl} style={lblColor}>Weight (g)</label>
                    <input
                      type="text"
                      value={weightGrams}
                      onChange={(e) => setWeightGrams(e.target.value)}
                      className={`${field} font-mono ${
                        isInsufficient
                          ? "border-red-500 text-red-500"
                          : "border-[var(--gs-primary)] bg-[var(--cream)] text-[var(--brown)]"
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
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <label className={lbl} style={lblColor}>Making / premium (₹)</label>
                    <input
                      type="text"
                      value={makingCharge}
                      onChange={(e) => setMakingCharge(e.target.value)}
                      className={`${field} font-mono`}
                    />
                  </div>
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <label className={lbl} style={lblColor}>Wastage (₹)</label>
                    <input
                      type="text"
                      value={wastage}
                      onChange={(e) => setWastage(e.target.value)}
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
                    wastage,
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
                <div className="space-y-2.5 border-t border-[var(--gs-border)] pt-3">
                  <div className="min-w-0">
                    <label className={lbl} style={lblColor}>Item name</label>
                    <ItemNameField
                      options={itemNames}
                      value={itemName}
                      onChange={setItemName}
                      onOptionsChange={onItemNamesChange}
                      className={field}
                    />
                  </div>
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
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--gs-border)] pt-3">
                  <p className="text-[11px] text-[var(--text-secondary)]">Use Add item to enter multiple lines.</p>
                  <button
                    type="button"
                    onClick={rememberLine}
                    className="rounded-lg border border-[var(--gs-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--gs-primary)] hover:bg-[var(--gs-primary)]/10"
                  >
                    {editingIndex == null ? "Add item" : "Update item"}
                  </button>
                </div>
              </section>
              {lines.length > 0 && (
                <section
                  className="space-y-1.5 rounded-xl border p-2.5"
                  style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[10px] font-bold uppercase" style={{ color: "#9a7209" }}>
                      Items on this sale
                    </h4>
                    <span className="text-[10px] text-[var(--text-muted)]">{lines.length} item{lines.length === 1 ? "" : "s"}</span>
                  </div>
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
                          <th className="py-1 pr-2 text-right">Wastage</th>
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
                              </td>
                              <td className="py-1.5 pr-2">{metal?.name} · {purity?.label}{line.origin ? ` · ${line.origin}` : ""}</td>
                              <td className="py-1.5 pr-2 font-mono">{purity ? Number(purity.fineness).toFixed(4) : "—"}</td>
                              <td className="py-1.5 pr-2 text-right font-mono">{formatGrams(line.weightGrams)}</td>
                              <td className="py-1.5 pr-2 text-right font-mono">{line.bookingRatePerGram ? formatCurrency(line.bookingRatePerGram) : "—"}</td>
                              <td className="py-1.5 pr-2 text-right font-mono">{parseFloat(line.ratePerGram) > 0 ? formatCurrency(line.ratePerGram) : "—"}</td>
                              <td className="py-1.5 pr-2 text-right font-mono">{line.makingCharge ? formatCurrency(line.makingCharge) : "—"}</td>
                              <td className="py-1.5 pr-2 text-right font-mono">{line.wastage ? formatCurrency(line.wastage) : "—"}</td>
                              <td className="py-1.5 pr-2 text-right font-mono">{line.discountAmount ? formatCurrency(line.discountAmount) : "—"}</td>
                              <td className="py-1.5 pr-2 text-right font-mono">{line.otherCharges ? formatCurrency(line.otherCharges) : "—"}</td>
                              <td className="py-1.5 pr-2 text-right font-mono">{formatCurrency(lineAmount(line).toFixed(2))}</td>
                              <td className="py-1.5 text-right whitespace-nowrap">
                                <button type="button" className="mr-2 font-semibold text-[var(--gs-primary)]" onClick={() => {
                                  setEditingIndex(index);
                                  setMetalId(line.metalId);
                                  const chosen = metals.find((entry) => entry.id === line.metalId);
                                  setPurityId(line.purityId || chosen?.purities.find((entry) => entry.isActive)?.id || "");
                                  setItemName(line.itemName);
                                  setDenominationId(line.denominationId || "");
                                  setWeightGrams(line.weightGrams);
                                  setRatePerGram(line.ratePerGram);
                                  setMakingCharge(line.makingCharge);
                                  setWastage(line.wastage);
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
                </section>
              )}
              <div className="min-w-0">
                <label className={lbl} style={lblColor}>Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={field}
                />
              </div>
            </div>
            <aside className="min-w-0 space-y-3 min-[850px]:row-span-2" aria-label="Sale summary and settlement">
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
                  wastage={totalWastage}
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
                <div className="grid grid-cols-2 gap-1.5 min-[850px]:grid-cols-2 xl:grid-cols-4">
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
                billStatus={{ pending: pendingInvoice, onChange: setPendingInvoice, completedLabel: "Issued" }}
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
                labelStyle={lblColor}
              />
            </aside>
            <div className="min-w-0 space-y-3">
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
          </div>

        </div>

          <div className="grid flex-shrink-0 grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-t border-[var(--gs-border)] px-3 py-2.5 sm:flex sm:justify-end sm:px-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-2.5 py-2 text-xs font-bold sm:min-w-[5.5rem] sm:px-3"
              style={{ borderColor: "#c9a96e", color: "#6b3a2a" }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSave(false)}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--gs-primary)] px-2 py-2 text-xs font-bold text-[var(--gs-primary)] hover:bg-[var(--gs-primary)]/10 disabled:opacity-50 sm:px-3"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSave(true)}
              className="btn-gold flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold disabled:opacity-50 sm:px-3"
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

const SALE_PRICE_FIELDS = [
  ["ratePerGram", "Rate / g (₹)"],
  ["makingCharge", "Making (₹)"],
  ["wastage", "Wastage (₹)"],
  ["otherCharges", "Other charges (₹)"],
  ["discountAmount", "Discount (₹)"],
  ["gstPct", "GST %"],
  ["gstAmount", "GST amount (₹)"],
] as const;

function EditSaleModal({
  sale,
  metals,
  buyers,
  parties,
  bankAccounts,
  itemNames,
  onItemNamesChange,
  isAdmin,
  readOnly,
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
  itemNames: ItemNameOption[];
  onItemNamesChange: (next: ItemNameOption[]) => void;
  isAdmin: boolean;
  readOnly: boolean;
  onClose: () => void;
  onError: (msg: string) => void;
  onSaved: (updated: SaleRow) => void;
  onFixRate?: () => void;
}) {
  const isDraft = sale.status === "DRAFT";
  const locked = readOnly || sale.status === "CANCELLED";
  const multiItem = (sale.items?.length || 0) > 1;
  /** Draft: any staff. Posted single-line: admin (stock reverse→repost). */
  const canEditMetal = !locked && !multiItem && (isDraft || isAdmin);
  const allParties = [...buyers, ...parties];

  const [invoiceNumber, setInvoiceNumber] = useState(sale.invoiceNumber);
  const [date, setDate] = useState(() => shopDayKey(sale.date));
  const [selectedBuyerId, setSelectedBuyerId] = useState(sale.counterpartyId || "");
  const [selectedPartySide, setSelectedPartySide] = useState<PartySelectionSide>("");
  const [buyerName, setBuyerName] = useState(sale.buyerName);
  const [buyerContact, setBuyerContact] = useState(sale.buyerContact || "");
  const [bookedForCounterpartyId, setBookedForCounterpartyId] = useState(
    sale.bookedForCounterpartyId || "",
  );
  const [bookedForName, setBookedForName] = useState(
    sale.bookedForCounterparty?.name || sale.bookedForName || "",
  );
  const [metalId, setMetalId] = useState(sale.metalId);
  const selectedMetal = metals.find((m) => m.id === metalId) || metals[0];
  const [metalPurities, setMetalPurities] = useState<PurityRow[]>(
    () => selectedMetal?.purities || [],
  );
  const [purityId, setPurityId] = useState(sale.purityId);
  const [itemName, setItemName] = useState(sale.items?.[0]?.itemName || "");
  const [weightGrams, setWeightGrams] = useState(sale.weightGrams);
  const [ratePerGram, setRatePerGram] = useState(sale.ratePerGram);
  const [makingCharge, setMakingCharge] = useState(sale.makingCharge || "");
  const [wastage, setWastage] = useState(sale.items?.[0]?.wastage || "");
  const [otherCharges, setOtherCharges] = useState(sale.items?.[0]?.otherCharges || "");
  const [discountAmount, setDiscountAmount] = useState(sale.items?.[0]?.discountAmount || "");
  const [gstPct, setGstPct] = useState(sale.items?.[0]?.gstPct || "");
  const [gstAmount, setGstAmount] = useState(() => sale.items?.[0] ? gstOverrideForEdit(sale.items[0]) : "");
  const [itemPriceEdits, setItemPriceEdits] = useState<Record<string, SaleItemPriceInput>>({});
  const [notes, setNotes] = useState(sale.notes || "");
  const [deliveryStatus, setDeliveryStatus] = useState<InvoiceDeliveryStatus>(
    deliveryStatusFromFlag(!!sale.deliveryDone),
  );
  const [pendingInvoice, setPendingInvoice] = useState(Boolean(sale.pendingInvoice));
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
  const [correction, setCorrection] = useState<RecordedTradeSettlement | null>(null);
  const recordedAmount = sale.amountPaid || (sale.paymentDone ? sale.totalAmount : "0");
  const [purityPending, setPurityPending] = useState(false);

  useEffect(() => {
    if (!selectedBuyerId) {
      setAvailableStoreCredit("0");
      setAvailableVendorCredit("0");
      return;
    }
    let current = true;
    void getPartyDualBalanceAction(selectedBuyerId).then((res) => {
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
  }, [selectedBuyerId]);

  const lineBilling = calculateSaleLineBilling({
    weightGrams,
    ratePerGram,
    makingCharge,
    wastage,
    otherCharges,
    discountAmount,
    gstPct,
    gstAmount: gstAmount.trim() === "" ? undefined : gstAmount,
  });
  const pricedItems = multiItem ? (sale.items || []).map((line) => {
    const id = line.id || "";
    const edit = itemPriceEdits[id];
    const price = edit || {
      id,
      ratePerGram: line.ratePerGram,
      makingCharge: line.makingCharge || "",
      wastage: line.wastage || "",
      otherCharges: line.otherCharges || "",
      discountAmount: line.discountAmount || "",
      gstPct: line.gstPct || "",
      gstAmount: gstOverrideForEdit(line),
    };
    const billing = calculateSaleLineBilling({ ...price, weightGrams: line.weightGrams });
    const total = edit ? billing.lineTotal : new Decimal(line.totalAmount);
    return { line, price, total, gstAmount: billing.gstAmount };
  }) : [];
  const previewTotal = multiItem
    ? pricedItems.reduce((total, item) => total.plus(item.total), new Decimal(0)).toFixed(2)
    : lineBilling.lineTotal.toFixed(2);
  const alreadyPaid = correction ? "0" : appliedSettlementAfterPriceEdit(previewTotal, {
    ...sale,
    amountPaid: recordedAmount,
  });
  const canCorrectSettlement = isAdmin && !locked && new Decimal(recordedAmount)
    .plus(sale.excessCredit || 0).plus(sale.excessWaived || 0).gt(0);

  function changeRecordedSettlement(next: RecordedTradeSettlement | null) {
    setCorrection(next);
    setCashAmount(next?.cashAmount || "");
    setBankAmount(next?.bankAmount || "");
    setBankAccountId(next?.bankAccountId || "");
    setCreditUsed(next?.creditUsed || "");
    setWriteOffAmount(next?.writeOffAmount || "");
    setWaiveExcess(false);
    setBankAccountError(null);
    setFormError(null);
  }
  const settlementLoading = useAutoCorrectRecordedSettlement({
    enabled: canCorrectSettlement,
    trade: "sale",
    id: sale.id,
    onLoaded: changeRecordedSettlement,
    onError: setFormError,
  });

  const handleBuyerSelect = (
    id: string,
    row?: { name: string; phone?: string | null },
    side?: PartySelectionSide,
  ) => {
    setSelectedBuyerId(id);
    setSelectedPartySide(id ? side || "" : "");
    const s = row || allParties.find((x) => x.id === id);
    if (s) {
      setBuyerName(s.name);
      setBuyerContact(s.phone || "");
    } else if (!id) {
      setBuyerName("");
      setBuyerContact("");
    }
  };

  const activeCreditBook = resolvePartyCreditBook({
    partyId: selectedBuyerId,
    selectedSide: selectedPartySide,
    customers: buyers,
    parties,
    fallbackBook: "CUSTOMER",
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
  };

  const showModalError = (msg: string, bankErr?: string) => {
    setFormError(msg);
    setBankAccountError(bankErr || null);
  };

  const handleSave = async () => {
    if (locked || loading || purityPending || settlementLoading) return;
    setFormError(null);
    setBankAccountError(null);
    if (!buyerName.trim()) {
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
      creditUsed,
      writeOffAmount,
      waiveExcess,
      alreadyPaid,
    });
    const hasSettlement =
      settlement.amountPaid.gt(0) ||
      settlement.creditUsed.gt(0) ||
      settlement.appliedWriteOff.gt(0);
    if (hasSettlement && !selectedBuyerId) {
      showModalError("Select a party or customer before recording a payment");
      return;
    }
    if (canEditMetal && !purityId) {
      showModalError("Select a purity before saving");
      return;
    }
    const deliveryDone = deliveryStatus === "DELIVERED";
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
      bookedForCounterpartyId: bookedForCounterpartyId || null,
      bookedForName: bookedForName.trim() || null,
      metalId: canEditMetal && metalId !== sale.metalId ? metalId : undefined,
      purityId: canEditMetal && purityId !== sale.purityId ? purityId : undefined,
      itemName: !multiItem ? itemName.trim() || null : undefined,
      weightGrams: canEditMetal && weightGrams !== sale.weightGrams ? weightGrams : undefined,
      ratePerGram: !multiItem && ratePerGram !== sale.ratePerGram ? ratePerGram : undefined,
      itemPrices: multiItem ? Object.values(itemPriceEdits) : undefined,
      settlementRevision: correction?.revision,
      makingCharge: !multiItem ? makingCharge.trim() || null : undefined,
      wastage: !multiItem ? wastage.trim() || null : undefined,
      otherCharges: sale.items?.length === 1 ? otherCharges.trim() || null : undefined,
      discountAmount: sale.items?.length === 1 ? discountAmount.trim() || null : undefined,
      gstPct: !multiItem ? gstPct.trim() || null : undefined,
      gstAmount: !multiItem
        ? gstAmount.trim() || (lineBilling.gstAmount.gt(0) ? lineBilling.gstAmount.toFixed(2) : null)
        : undefined,
      paymentMode: correction || hasSettlement ? settlement.paymentMode : undefined,
      notes: notes.trim() || null,
      deliveryDone: deliveryDone !== Boolean(sale.deliveryDone) ? deliveryDone : undefined,
      pendingInvoice: pendingInvoice !== Boolean(sale.pendingInvoice) ? pendingInvoice : undefined,
      ...(
        correction || hasSettlement
          ? {
              paymentStatus: settlement.paymentStatus,
              cashAmount: settlement.cash.toFixed(2),
              bankAmount: settlement.bank.toFixed(2),
              creditUsed: settlement.creditUsed.gt(0) ? settlement.creditUsed.toFixed(2) : undefined,
              creditBook: selectedBuyerId === sale.counterpartyId
                ? correction?.creditBook ?? activeCreditBook
                : activeCreditBook,
              writeOffAmount: settlement.appliedWriteOff.gt(0) ? settlement.appliedWriteOff.toFixed(2) : undefined,
              waiveExcess,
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
    const metal =
      data.metal || metals.find((m) => m.id === (data.metalId || metalId)) || sale.metal;
    const resolvedPurityId = data.purityId || purityId;
    const purity =
      data.purity ||
      metalPurities.find((p) => p.id === resolvedPurityId) ||
      metals.find((m) => m.id === metal.id)?.purities.find((p) => p.id === resolvedPurityId) ||
      sale.purity;
    onSaved({
      ...sale,
      ...data,
      bookedForCounterpartyId: data.bookedForCounterpartyId ?? (bookedForCounterpartyId || null),
      bookedForName: data.bookedForName ?? (bookedForName.trim() || null),
      bookedForCounterparty:
        data.bookedForCounterparty ??
        (bookedForCounterpartyId
          ? {
              id: bookedForCounterpartyId,
              name: bookedForName.trim() || sale.bookedForCounterparty?.name || "",
              phone: null,
            }
          : null),
      metal,
      purity: { ...purity, fineness: String(purity.fineness) },
      paymentDone: data.paymentDone ?? sale.paymentDone,
      deliveryDone: data.deliveryDone ?? sale.deliveryDone,
      makingCharge: data.makingCharge !== undefined ? data.makingCharge : makingCharge.trim() || null,
      paymentStatus: data.paymentStatus ?? settlement.paymentStatus,
      paymentMode: data.paymentMode ?? sale.paymentMode,
      amountPaid:
        data.amountPaid ??
        settlement.alreadyPaid
          .plus(settlement.creditUsed)
          .plus(settlement.appliedToInvoice)
          .plus(settlement.writeOff)
          .toFixed(2),
      creditUsed:
        data.creditUsed ??
        new Decimal(sale.creditUsed || 0).plus(settlement.creditUsed).toFixed(2),
      excessCredit:
        data.excessCredit ??
        new Decimal(sale.excessCredit || 0).plus(settlement.excessCredit).toFixed(2),
      writeOffAmount:
        data.writeOffAmount ??
        new Decimal(sale.writeOffAmount || 0).plus(settlement.writeOff).toFixed(2),
      buyerName: data.buyerName ?? (buyerName.trim() || sale.buyerName),
      buyerContact: data.buyerContact !== undefined ? data.buyerContact : (buyerContact.trim() || sale.buyerContact),
      items:
        data.items && data.items.length > 0
          ? data.items
          : sale.items?.map((item, idx) =>
              idx === 0 && !multiItem
                ? {
                    ...item,
                    itemName: itemName.trim() || null,
                    metalId: data.metalId ?? item.metalId,
                    purityId: data.purityId ?? item.purityId,
                    metal,
                    purity: { ...purity, fineness: String(purity.fineness) },
                    weightGrams: String(data.weightGrams ?? item.weightGrams),
                    ratePerGram: String(data.ratePerGram ?? item.ratePerGram),
                    makingCharge: data.makingCharge ?? null,
                    wastage: lineBilling.wastage.gt(0) ? lineBilling.wastage.toFixed(2) : null,
                    gstPct: lineBilling.gstPct.gt(0) ? lineBilling.gstPct.toFixed(2) : null,
                    gstAmount: lineBilling.gstAmount.gt(0) ? lineBilling.gstAmount.toFixed(2) : null,
                    totalAmount: String(data.totalAmount ?? previewTotal),
                  }
                : item,
            ),
    } as SaleRow);
  };

  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="edit-sale-heading" className={SALE_FORM_FRAME}>
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-5 py-4">
          <div className="min-w-0">
            <h3 id="edit-sale-heading" className="text-lg font-bold text-[var(--text-primary)]">{readOnly ? "View Sale" : "Edit Sale"}</h3>
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
              {sale.status} · {formatDate(sale.createdAt)} · {sale.createdBy.name}
            </p>
          </div>
          <span className="shrink-0 rounded bg-[var(--gs-primary)]/10 px-2 py-0.5 font-mono text-xs font-bold text-[var(--gs-primary)]">
            {sale.invoiceNumber}
          </span>
        </div>

        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[var(--cream)]/30 p-3 text-xs sm:p-4">
          <fieldset disabled={readOnly} className="m-0 min-w-0 space-y-3 border-0 p-0">
          {readOnly && (
            <div className={SALE_FORM_PANEL}>
              <p className="font-semibold">{sale.buyerName}{sale.buyerContact ? ` · ${sale.buyerContact}` : ""}</p>
              {(sale.bookedForCounterparty?.name || sale.bookedForName) && (
                <p>Booked for: {sale.bookedForCounterparty?.name || sale.bookedForName}</p>
              )}
              <p>Payment mode {paymentOptionLabel(sale.paymentMode)}</p>
              {sale.fixedAt && <p>Rate fixed {formatDate(sale.fixedAt)}{sale.fixingNotes ? ` · ${sale.fixingNotes}` : ""}</p>}
              {sale.cancelReason && <p className="text-red-600">{sale.cancelReason}</p>}
              {Boolean(sale.items?.length) && (
                <div className="overflow-x-auto">
                  <table className="table-gold w-full text-left">
                    <thead>
                      <tr>
                        <th>Item</th><th>Metal</th><th>Weight</th><th>Rate/g</th><th>Making</th>
                        <th>Wastage</th><th>Other</th><th>Discount</th><th>GST</th><th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sale.items?.map((line, index) => (
                        <tr key={line.id || index}>
                          <td>{line.itemName || `Item ${index + 1}`}</td>
                          <td>{[line.metal?.name || sale.metal.name, line.purity?.label || sale.purity.label].join(" · ")}</td>
                          <td>{formatGrams(line.weightGrams)}</td>
                          <td>{formatCurrency(line.ratePerGram)}</td>
                          <td>{formatCurrency(line.makingCharge)}</td>
                          <td>{formatCurrency(line.wastage)}</td>
                          <td>{formatCurrency(line.otherCharges)}</td>
                          <td>{formatCurrency(line.discountAmount)}</td>
                          <td>{formatCurrency(line.gstAmount)}{line.gstPct ? ` (${line.gstPct}%)` : ""}</td>
                          <td>{formatCurrency(line.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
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
          <div className={SALE_FORM_COLUMNS}>
            <section className={SALE_FORM_PANEL} aria-label="Sale details">
              <div className="grid max-w-[25rem] grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className={SALE_FORM_LABEL}>
                    Invoice
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    disabled={locked}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className={SALE_FORM_FIELD + " font-mono"}
                  />
                </div>
                <div className="min-w-0">
                  <label className={SALE_FORM_LABEL}>
                    Sale Date
                  </label>
                  <input
                    type="date"
                    value={date}
                    disabled={locked}
                    onChange={(e) => setDate(e.target.value)}
                    className={SALE_FORM_FIELD}
                  />
                </div>
              </div>

              <UnifiedPartySelect
                customers={buyers}
                parties={parties}
                value={selectedBuyerId}
                onChange={handleBuyerSelect}
                disabled={locked}
                returnTo="/sales"
                label="Customer / Party"
                placeholder="Search customer or party by name, mobile, alias..."
                fieldClassName={SALE_FORM_FIELD}
                labelClassName={SALE_FORM_LABEL}
                labelStyle={{ color: "#8b4513" }}
              />

              <UnifiedPartySelect
                customers={buyers}
                parties={parties}
                value={bookedForCounterpartyId}
                onChange={(id, row) => {
                  setBookedForCounterpartyId(id);
                  setBookedForName(id ? row?.name || allParties.find((x) => x.id === id)?.name || "" : "");
                }}
                disabled={locked}
                label="Book for (Optional)"
                placeholder="Search customer or party to book for..."
                returnTo="/sales"
                fieldClassName={SALE_FORM_FIELD}
                labelClassName={SALE_FORM_LABEL}
                labelStyle={{ color: "#8b4513" }}
              />

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className={SALE_FORM_LABEL}>
                    Metal
                  </label>
                  <select
                    value={metalId}
                    disabled={!canEditMetal || purityPending || loading}
                    onChange={(e) => handleMetalChange(e.target.value)}
                    className={SALE_FORM_FIELD}
                  >
                    {metals.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className={SALE_FORM_LABEL}>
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
                      onPendingChange={setPurityPending}
                      disabled={loading}
                      className={SALE_FORM_FIELD}
                    />
                  ) : (
                    <input
                      type="text"
                      readOnly
                      value={multiItem ? "Multi-item" : sale.purity.label}
                      className={SALE_FORM_FIELD}
                    />
                  )}
                </div>
              </div>
              {!isDraft && canEditMetal && (
                <p className="text-[10px] text-[var(--brown-light)]">
                  Changing metal, purity, or weight reverses and re-posts vault stock for this invoice.
                </p>
              )}

              {!multiItem && (
                <div className="min-w-0">
                  <label className={SALE_FORM_LABEL}>
                    Item name
                  </label>
                  <ItemNameField
                    options={itemNames}
                    value={itemName}
                    onChange={setItemName}
                    onOptionsChange={onItemNamesChange}
                    disabled={locked}
                    className={SALE_FORM_FIELD}
                  />
                </div>
              )}

              <div className="min-w-0">
                <label className={SALE_FORM_LABEL}>
                  Rate Agreement
                </label>
                <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] p-1">
                  <button
                    type="button"
                    disabled
                    className={`rounded-md px-3 py-1.5 text-[11px] font-bold ${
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
                    className={`rounded-md px-3 py-1.5 text-[11px] font-bold ${
                      sale.rateStatus === "UNFIXED"
                        ? "bg-amber-500 text-white"
                        : "text-[var(--brown)]"
                    }`}
                  >
                    Unfixed (Fix Later)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="min-w-0">
                  <label className={SALE_FORM_LABEL}>
                    Weight (Grams)
                  </label>
                  <input
                    type="text"
                    value={weightGrams}
                    disabled={!canEditMetal}
                    onChange={(e) => setWeightGrams(e.target.value)}
                    className={SALE_FORM_FIELD + " border-[var(--gs-primary)] bg-[var(--cream)] font-mono text-[var(--brown)]"}
                  />
                </div>
                <div className="min-w-0">
                  <label className={SALE_FORM_LABEL}>
                    Rate / g (₹)
                  </label>
                  <input
                    type="text"
                    value={multiItem ? "Multiple" : ratePerGram}
                    disabled={locked || multiItem}
                    onChange={(e) => setRatePerGram(e.target.value)}
                    className={SALE_FORM_FIELD + " font-mono"}
                  />
                </div>
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <label className={SALE_FORM_LABEL}>
                    Making / premium (₹)
                  </label>
                  <input
                    type="text"
                    value={makingCharge}
                    disabled={locked || multiItem}
                    onChange={(e) => setMakingCharge(e.target.value)}
                    className={SALE_FORM_FIELD + " font-mono"}
                  />
                </div>
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <label className={SALE_FORM_LABEL}>
                    Wastage (₹)
                  </label>
                  <input
                    type="text"
                    value={wastage}
                    disabled={locked || multiItem}
                    onChange={(e) => setWastage(e.target.value)}
                    className={SALE_FORM_FIELD + " font-mono"}
                  />
                </div>
              </div>

              {multiItem && !readOnly && (
                <section aria-label="Item pricing" className="space-y-2">
                  <h4 className={SALE_FORM_LABEL}>Item pricing</h4>
                  {pricedItems.map(({ line, price, total, gstAmount: lineGst }, index) => (
                    <div key={price.id || index} className="space-y-2 rounded-lg border border-[var(--gs-border)] p-2.5">
                      <div className="flex flex-wrap justify-between gap-1 text-xs font-semibold">
                        <span>{line.itemName || line.metal?.name || sale.metal.name} · {formatGrams(line.weightGrams)}</span>
                        <span className="font-mono">{formatCurrency(total.toFixed(2))}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {SALE_PRICE_FIELDS.map(([field, label]) => (
                          <label key={field} className="min-w-0">
                            <span className={SALE_FORM_LABEL}>{label}</span>
                            <input
                              value={price[field]}
                              inputMode="decimal"
                              className={SALE_FORM_FIELD + " font-mono"}
                              disabled={locked || !price.id}
                              placeholder={field === "gstAmount" ? lineGst.toFixed(2) : "0"}
                              onChange={(e) => {
                                const value = e.target.value;
                                setItemPriceEdits((edits) => ({
                                  ...edits,
                                  [price.id]: { ...(edits[price.id] || price), [field]: value },
                                }));
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {sale.items?.length === 1 && (
                <div className="grid grid-cols-2 gap-3">
                  <label>
                    <span className={SALE_FORM_LABEL}>Other charges (₹)</span>
                    <input disabled={locked} value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} className={SALE_FORM_FIELD + " font-mono"} />
                  </label>
                  <label>
                    <span className={SALE_FORM_LABEL}>Discount (₹)</span>
                    <input disabled={locked} value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} className={SALE_FORM_FIELD + " font-mono"} />
                  </label>
                </div>
              )}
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
              <div className="min-w-0">
                <label className={SALE_FORM_LABEL}>
                  Notes / Reference
                </label>
                <input
                  type="text"
                  value={notes}
                  disabled={locked}
                  onChange={(e) => setNotes(e.target.value)}
                  className={SALE_FORM_FIELD}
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
            </section>
            <aside className="min-w-0 space-y-3" aria-label="Sale summary and settlement">
              <BillBreakupPanel
                title="Sale total"
                metalAmount={multiItem ? undefined : lineBilling.metalAmount}
                makingCharge={multiItem ? sale.makingCharge : lineBilling.makingCharge}
                wastage={multiItem ? undefined : lineBilling.wastage}
                otherCharges={multiItem ? undefined : lineBilling.otherCharges}
                discountAmount={multiItem ? undefined : lineBilling.discountAmount}
                subtotal={multiItem ? undefined : lineBilling.subtotal}
                gstPct={multiItem ? undefined : lineBilling.gstPct}
                gstAmount={multiItem ? undefined : lineBilling.gstAmount}
                grandTotal={previewTotal}
              />

              {canCorrectSettlement && (
                <CorrectRecordedSettlement
                  trade="sale"
                  id={sale.id}
                  correction={correction}
                  disabled={loading || settlementLoading}
                  onChange={changeRecordedSettlement}
                  onError={setFormError}
                />
              )}
              <CashBankSettlementFields
                invoiceTotal={previewTotal}
                alreadyPaid={alreadyPaid}
                deliveryStatus={deliveryStatus}
                onDeliveryStatusChange={setDeliveryStatus}
                billStatus={{ pending: pendingInvoice, onChange: setPendingInvoice, completedLabel: "Issued" }}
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
                availableCredit={new Decimal(activeAvailableCredit)
                  .plus(selectedBuyerId === sale.counterpartyId ? correction?.creditUsed || 0 : 0).toFixed(2)}
                creditUsed={creditUsed}
                onCreditUsedChange={setCreditUsed}
                creditLabel={activeCreditLabels.creditLabel}
                excessLabel={activeCreditLabels.excessLabel}
                writeOffAmount={writeOffAmount}
                onWriteOffAmountChange={setWriteOffAmount}
                waiveExcess={waiveExcess}
                onWaiveExcessChange={setWaiveExcess}
                disabled={locked || settlementLoading}
              />
            </aside>
          </div>
          </fieldset>
        </div>

        <div className="flex flex-shrink-0 flex-col gap-2 border-t border-[var(--gs-border)] bg-[var(--bg-card)] px-5 py-4">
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
                disabled={loading || purityPending || settlementLoading}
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
