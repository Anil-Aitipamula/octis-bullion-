"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Decimal from "decimal.js";
import {
  ArrowLeft,
  ArrowLeftRight,
  Plus,
  Search,
  Scale,
  FileText,
  CheckCircle,
  Clock,
  XCircle,
  Printer,
  Send,
  Loader2,
} from "lucide-react";
import { formatCurrency, formatGrams, formatDate } from "@/shared/utils/helpers";
import { getPartyDualBalanceAction } from "@/backend/actions/settlement-actions";
import { getAvailableStockAction } from "@/backend/actions/stock-actions";
import {
  saveExchangeAction,
  postExchangeAction,
  deleteExchangeDraftAction,
  deleteExchangeAction,
  recordExchangePaymentAction,
  setExchangePendingInvoiceAction,
  setExchangeDeliveryAction,
} from "@/backend/actions/exchange-actions";
import { DeleteRecordDialog, RecordAction } from "@/frontend/components/ui/record-dialogs";
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange, shopCalendarDay, shopDayKey } from "@/shared/utils/dates";
import { useRouter } from "next/navigation";
import { TxnDatePicker } from "@/frontend/components/ui/txn-date-picker";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";
import { suggestVoucherNumberAction } from "@/backend/actions/voucher-actions";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";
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
import { InvoicePrintDialog } from "@/frontend/components/invoices/invoice-print-dialog";
import { mapExchangeToTaxInvoice, type TaxInvoiceBillData } from "@/shared/print/tax-invoice";
import { appliedSettlementAfterPriceEdit, calculateCashBankSettlement } from "@/shared/utils/cash-bank-settlement";
import {
  partyCreditLabels,
  resolvePartyCreditBook,
  type PartySelectionSide,
} from "@/shared/utils/party-credit-book";
import { CashBankSettlementFields, DeliveryStatusSelect } from "@/frontend/components/trade/cash-bank-settlement-fields";
import { CorrectRecordedSettlement, useAutoCorrectRecordedSettlement } from "@/frontend/components/trade/correct-recorded-settlement";
import type { RecordedTradeSettlement } from "@/shared/types/recorded-trade-settlement";
import { BillStatusSelect } from "@/frontend/components/trade/bill-status-select";
import { ItemNameField } from "@/frontend/components/ui/item-name-field";
import type { ItemNameOption } from "@/shared/utils/item-name";
import { BillBreakupPanel, GstFields } from "@/frontend/components/trade/bill-breakup-panel";
import { resolveGstAmount } from "@/shared/utils/sale-billing";
import {
  INVOICE_PAYMENT_STATUS_OPTIONS,
  deliveryStatusFromFlag,
  paymentStatusFromAmounts,
  type InvoiceDeliveryStatus,
  type InvoicePaymentStatus,
} from "@/shared/utils/invoice-settlement";
import { isBankPurchase, paymentOptionLabel } from "@/shared/utils/purchase-summary";

type Mode = "EXCHANGE" | "PURCHASE" | "SELL";

interface Party {
  id: string;
  name: string;
  phone?: string | null;
  serialNumber?: string | null;
  alias?: string | null;
}

interface PurityOption {
  id: string;
  label: string;
  fineness: string;
}

interface MetalOption {
  id: string;
  name: string;
  code: string;
  purities: PurityOption[];
}

interface ItemRow {
  itemName: string;
  itemCount: string;
  metalId: string;
  purityId: string;
  grossWeight: string;
  touch: string;
  point: string;
  actualTouch: string;
  /** Gross × Actual purity ÷ 100. Display; stock uses fineWeight after point. */
  actualFine: string;
  fineWeight: string;
  applicableRate: string;
  metalValue: string;
  makingCharges: string;
  wastage: string;
  additionalCharges: string;
}

interface ExchangeRow {
  id: string;
  voucherNumber: string;
  date: string;
  metalId: string;
  metalName: string;
  metalCode: string;
  purityId: string;
  purityLabel: string;
  counterpartyId: string;
  partyName: string;
  contactNumber: string;
  ledgerAction: string;
  mode: Mode;
  makingType: string;
  makingAmount: string;
  grossWeight: string;
  fineWeight: string;
  targetFineWeight: string;
  purchaseRate: string;
  purchaseDiscount: string;
  purchaseReceipt: string;
  sellRate: string;
  sellDiscount: string;
  sellCharges: string;
  sellReceipt: string;
  gstPct: string;
  gstAmount: string;
  paymentMode: "CASH" | "BANK_TRANSFER" | "OTHER" | "UPI" | "RTGS_NEFT";
  bankAccountId: string;
  amountPaid?: string;
  creditUsed?: string;
  excessCredit?: string;
  excessWaived?: string;
  settlementDue?: string;
  paymentStatus?: InvoicePaymentStatus;
  pendingInvoice: boolean;
  deliveryDone?: boolean | null;
  status: "DRAFT" | "POSTED" | "CANCELLED";
  cancelReason: string;
  items: ItemRow[];
}

type BankAccountOption = {
  id: string;
  accountName: string;
  bankName: string;
  accountReference: string;
};

/** Parse decimal-safe; ignore partial/invalid typing (e.g. "1-", ".", "-"). */
function safeDecimal(value: string | number | null | undefined): Decimal | null {
  if (value == null) return null;
  const raw = String(value).trim();
  if (raw === "" || raw === "-" || raw === "." || raw === "-.") return null;
  if (!/^-?\d*\.?\d*$/.test(raw)) return null;
  try {
    const n = new Decimal(raw);
    return n.isFinite() ? n : null;
  } catch {
    return null;
  }
}

/**
 * Actual purity is entered by the user.
 * Purity = Actual purity + Point (point may be negative).
 * If point is blank, purity equals actual purity.
 */
function calcPurityFromActual(actualTouch: string, point: string) {
  const actual = safeDecimal(actualTouch);
  if (!actual) return "";
  const p = safeDecimal(point) || new Decimal(0);
  return actual.plus(p).toDecimalPlaces(4).toFixed(4);
}

/** Actual fine = gross × actual purity ÷ 100. */
function calcActualFine(gross: string, actualTouch: string) {
  const g = safeDecimal(gross);
  const t = safeDecimal(actualTouch);
  if (!g || !t || g.lte(0) || t.lte(0)) return "";
  return g.times(t).div(100).toDecimalPlaces(4).toFixed(4);
}

/** Fine = gross × purity ÷ 100. Stock and settlement use this after-point fine. */
function calcFineByPurity(gross: string, touch: string) {
  const g = safeDecimal(gross);
  const t = safeDecimal(touch);
  if (!g || !t || g.lte(0) || t.lte(0)) return "";
  return g.times(t).div(100).toDecimalPlaces(4).toFixed(4);
}

function calcPctFromFine(gross: string, fine: string) {
  const g = safeDecimal(gross);
  const f = safeDecimal(fine);
  if (!g || !f || g.lte(0) || f.lte(0)) return "";
  return f.div(g).times(100).toDecimalPlaces(4).toFixed(4);
}

function moneyFromFine(fineGrams: Decimal, rate: string, discount: string, charges = "") {
  if (fineGrams.lte(0)) return "0.00";
  const r = safeDecimal(rate);
  if (!r || r.lte(0)) return "";
  const d = safeDecimal(discount) || new Decimal(0);
  const c = safeDecimal(charges) || new Decimal(0);
  return fineGrams.times(r).minus(d).plus(c).toDecimalPlaces(2).toFixed(2);
}

/** Making + wastage + additional (₹) — voucher charges outside metal fine. */
function chargesMoney(making: string, wastage: string, additional: string) {
  return (safeDecimal(making) || new Decimal(0))
    .plus(safeDecimal(wastage) || 0)
    .plus(safeDecimal(additional) || 0)
    .toDecimalPlaces(2);
}

function applyChargesToMetal(
  metalMoney: string,
  charges: Decimal,
  side: "sell" | "purchase",
): { sell: string; purchase: string } {
  const metal = safeDecimal(metalMoney);
  if (metal == null) return { sell: "", purchase: "" };
  if (side === "sell") {
    return { sell: metal.plus(charges).toDecimalPlaces(2).toFixed(2), purchase: "" };
  }
  const net = metal.minus(charges);
  if (net.gt(0)) return { sell: "", purchase: net.toDecimalPlaces(2).toFixed(2) };
  if (net.lt(0)) return { sell: net.abs().toDecimalPlaces(2).toFixed(2), purchase: "" };
  return { sell: "", purchase: "" };
}

/** Add GST ₹ onto the settlement side that carries due. */
function applyGstToReceipts(
  next: { sell: string; purchase: string },
  gst: Decimal,
): { sell: string; purchase: string } {
  if (gst.lte(0)) return next;
  const sell = safeDecimal(next.sell) || new Decimal(0);
  const purchase = safeDecimal(next.purchase) || new Decimal(0);
  if (sell.gt(0) && purchase.lte(0)) {
    return { sell: sell.plus(gst).toDecimalPlaces(2).toFixed(2), purchase: "" };
  }
  if (purchase.gt(0) && sell.lte(0)) {
    return { sell: "", purchase: purchase.plus(gst).toDecimalPlaces(2).toFixed(2) };
  }
  if (sell.gte(purchase)) {
    return {
      sell: sell.plus(gst).toDecimalPlaces(2).toFixed(2),
      purchase: next.purchase,
    };
  }
  return {
    sell: next.sell,
    purchase: purchase.plus(gst).toDecimalPlaces(2).toFixed(2),
  };
}

const emptyItem = (): ItemRow => ({
  itemName: "",
  itemCount: "",
  metalId: "",
  purityId: "",
  grossWeight: "",
  touch: "",
  point: "",
  actualTouch: "",
  actualFine: "",
  fineWeight: "",
  applicableRate: "",
  metalValue: "",
  makingCharges: "",
  wastage: "",
  additionalCharges: "",
});

function draftFromRow(row: ItemRow): ItemRow {
  return {
    ...emptyItem(),
    ...row,
    itemName: row.itemName || "",
    itemCount: row.itemCount == null ? "" : String(row.itemCount),
    metalId: row.metalId || "",
    purityId: row.purityId || "",
    grossWeight: row.grossWeight == null ? "" : String(row.grossWeight),
    touch: row.touch == null ? "" : String(row.touch),
    point: row.point == null ? "" : String(row.point),
    actualTouch: row.actualTouch == null ? "" : String(row.actualTouch),
    actualFine:
      row.actualFine ||
      calcActualFine(
        row.grossWeight == null ? "" : String(row.grossWeight),
        row.actualTouch == null ? "" : String(row.actualTouch),
      ),
    fineWeight: row.fineWeight == null ? "" : String(row.fineWeight),
  };
}

function sumField(rows: ItemRow[], field: "grossWeight" | "fineWeight") {
  return rows.reduce((sum, row) => {
    if (!row[field].trim()) return sum;
    const value = Number(row[field]);
    if (!Number.isFinite(value)) return sum;
    return sum.plus(value);
  }, new Decimal(0));
}

function exchangeTxnLabel(mode: Mode) {
  if (mode === "PURCHASE") return "Purchase";
  if (mode === "SELL") return "Sell";
  return "Exchange";
}

function exchangeBillLabel(mode: Mode) {
  return mode === "SELL" ? "Issued" : "Received";
}

function exchangeRateDisplay(entry: ExchangeRow) {
  const sellDue = safeDecimal(entry.sellReceipt);
  if (sellDue && sellDue.gt(0) && entry.sellRate.trim()) return entry.sellRate;
  if (entry.purchaseRate.trim()) return entry.purchaseRate;
  if (entry.sellRate.trim()) return entry.sellRate;
  return "";
}

function exchangeTotalDisplay(entry: ExchangeRow) {
  const due = safeDecimal(entry.settlementDue);
  if (due && due.gt(0)) return due.toFixed(2);
  const sell = safeDecimal(entry.sellReceipt);
  if (sell && sell.gt(0)) return sell.toFixed(2);
  const purchase = safeDecimal(entry.purchaseReceipt);
  if (purchase && purchase.gt(0)) return purchase.toFixed(2);
  return "";
}

function exchangeMakingDisplay(entry: ExchangeRow) {
  if (entry.makingAmount.trim()) return entry.makingAmount;
  const fromItems = entry.items.reduce((sum, row) => {
    const value = safeDecimal(row.makingCharges);
    return value ? sum.plus(value) : sum;
  }, new Decimal(0));
  return fromItems.gt(0) ? fromItems.toFixed(2) : "";
}

export function ExchangesClient({
  role,
  customers,
  parties,
  metals,
  bankAccounts,
  initialItemNames,
  entries,
}: {
  role: string;
  customers: Party[];
  parties: Party[];
  metals: MetalOption[];
  bankAccounts: BankAccountOption[];
  initialItemNames: ItemNameOption[];
  entries: ExchangeRow[];
}) {
  const [itemNames, setItemNames] = useState<ItemNameOption[]>(initialItemNames);
  useEffect(() => {
    setItemNames(initialItemNames);
  }, [initialItemNames]);
  const allParties = [...customers, ...parties];
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [printInvoice, setPrintInvoice] = useState<TaxInvoiceBillData | null>(null);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [status, setStatus] = useState<"DRAFT" | "POSTED" | "CANCELLED" | "">("");
  const [voucherNumber, setVoucherNumber] = useState("");
  const [date, setDate] = useState("");
  const [metalId, setMetalId] = useState(metals[0]?.id || "");
  const [purityId, setPurityId] = useState(
    () => defaultPurityId(metals[0]?.purities || [], metals[0]?.code),
  );
  const [counterpartyId, setCounterpartyId] = useState("");
  const [selectedPartySide, setSelectedPartySide] = useState<PartySelectionSide>("");
  const [partyName, setPartyName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [ledgerAction, setLedgerAction] = useState("");
  const [mode, setMode] = useState<Mode>("EXCHANGE");
  const [makingType, setMakingType] = useState("");
  const [makingAmount, setMakingAmount] = useState("");
  const [wastage, setWastage] = useState("");
  const [additionalCharges, setAdditionalCharges] = useState("");
  const [gstPct, setGstPct] = useState("");
  const [gstAmount, setGstAmount] = useState("");
  const [items, setItems] = useState<ItemRow[]>([]);
  const [draft, setDraft] = useState<ItemRow>(emptyItem());
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const grossWeightRef = useRef<HTMLInputElement>(null);
  const actualPurityRef = useRef<HTMLInputElement>(null);
  const purityRef = useRef<HTMLInputElement>(null);
  const editFocusRef = useRef<"actual" | "purity" | "gross" | null>(null);

  function focusInput(input: HTMLInputElement | null) {
    requestAnimationFrame(() => {
      if (!input) return;
      input.focus();
      input.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }

  function focusGrossWeight() {
    focusInput(grossWeightRef.current);
  }

  function beginEditItem(index: number) {
    const row = items[index];
    if (!row) return;
    const draftRow = draftFromRow(row);
    setDraft(draftRow);
    setEditIndex(index);
    setError("");
    editFocusRef.current = !draftRow.actualTouch.trim()
      ? "actual"
      : !draftRow.touch.trim()
        ? "purity"
        : "gross";
  }

  useEffect(() => {
    if (editIndex == null || !editFocusRef.current) return;
    const which = editFocusRef.current;
    editFocusRef.current = null;
    const target =
      which === "actual"
        ? actualPurityRef.current
        : which === "purity"
          ? purityRef.current
          : grossWeightRef.current;
    if (!target) return;
    target.focus();
    target.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [editIndex]);

  const [targetFineWeight, setTargetFineWeight] = useState("");
  const [purchaseRate, setPurchaseRate] = useState("");
  const [purchaseDiscount, setPurchaseDiscount] = useState("");
  const [purchaseReceipt, setPurchaseReceipt] = useState("");
  const [sellRate, setSellRate] = useState("");
  const [sellDiscount, setSellDiscount] = useState("");
  const [sellCharges, setSellCharges] = useState("");
  const [sellReceipt, setSellReceipt] = useState("");
  const [paymentMode, setPaymentMode] = useState<"CASH" | "BANK_TRANSFER" | "OTHER" | "UPI" | "RTGS_NEFT">("CASH");
  const [bankAccountId, setBankAccountId] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [bankAmount, setBankAmount] = useState("");
  const [creditUsed, setCreditUsed] = useState("");
  const [creditTouched, setCreditTouched] = useState(false);
  const [writeOffAmount, setWriteOffAmount] = useState("");
  const [correction, setCorrection] = useState<RecordedTradeSettlement | null>(null);
  const [waiveExcess, setWaiveExcess] = useState(false);
  const [availableCustomerCredit, setAvailableCustomerCredit] = useState("0");
  const [availableVendorCredit, setAvailableVendorCredit] = useState("0");
  const [bankAccountError, setBankAccountError] = useState<string | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState<InvoiceDeliveryStatus>("DELIVERED");
  const [pendingInvoice, setPendingInvoice] = useState(false);
  const [alreadyPaid, setAlreadyPaid] = useState("0");
  const [position, setPosition] = useState<{
    gold: string;
    metal: string;
    cash: string;
    bank: string;
    cashLabel: "Receivable" | "Settled";
    bankLabel: "Payable" | "Settled";
  } | null>(null);
  const [availableStockGrams, setAvailableStockGrams] = useState("0.0000");
  const [checkingStock, setCheckingStock] = useState(false);
  const [deleting, setDeleting] = useState<ExchangeRow | null>(null);
  const [viewOnly, setViewOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [modeFilter, setModeFilter] = useState("ALL");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [partyFilter, setPartyFilter] = useState("ALL");
  const [metalFilter, setMetalFilter] = useState("ALL");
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

  const metal = metals.find((row) => row.id === metalId);
  const [purities, setPurities] = useState<PurityRow[]>(() => metal?.purities || []);
  const selectedPurity = purities.find((row) => row.id === purityId);

  useEffect(() => {
    const next = metal?.purities || [];
    setPurities(next);
    // Keep a valid purity so Ex. fine / Sell posts against the same Stock Master bucket.
    setPurityId((prev) =>
      !prev || next.some((p) => p.id === prev)
        ? prev || defaultPurityId(next, metal?.code)
        : defaultPurityId(next, metal?.code),
    );
  }, [metalId, metal]);

  useEffect(() => {
    let cancelled = false;
    if (!metalId || !purityId) {
      setAvailableStockGrams("0.0000");
      return;
    }
    setCheckingStock(true);
    void getAvailableStockAction(metalId, purityId).then((res) => {
      if (cancelled) return;
      setAvailableStockGrams(
        res.success && res.availableGrams ? res.availableGrams : "0.0000",
      );
      setCheckingStock(false);
    });
    return () => {
      cancelled = true;
    };
  }, [metalId, purityId, open]);

  const isAdmin = role === "ADMIN";
  /** Cancelled always locked. Posted metal/items editable for admin (stock reverse→repost). */
  const metalLocked = viewOnly || status === "CANCELLED" || (status === "POSTED" && !isAdmin);
  const paymentLocked = viewOnly || status === "CANCELLED";
  const locked = metalLocked;
  const grossTotal = useMemo(() => sumField(items, "grossWeight"), [items]);
  const fineTotal = useMemo(() => sumField(items, "fineWeight"), [items]);
  const fineEntered = items.some((row) => row.fineWeight.trim() !== "");
  const voucherCharges = useMemo(
    () => chargesMoney(makingAmount, wastage, additionalCharges),
    [makingAmount, wastage, additionalCharges],
  );

  /**
   * EXCHANGE gap (items fine vs Ex. fine weight):
   *   items fine < Ex. fine → shortfall → Sell only
   *   items fine > Ex. fine → excess → Purchase only
   *   equal (or Ex. fine blank) → charges-only Sell when making/wastage/additional &gt; 0
   */
  const exchangeGap = useMemo(() => {
    if (mode !== "EXCHANGE") {
      return { kind: "none" as const, grams: new Decimal(0), baki: "0.000" };
    }
    const itemsFine = fineTotal;
    const target = safeDecimal(targetFineWeight);
    if (!fineEntered || !target || target.lt(0)) {
      return { kind: "none" as const, grams: new Decimal(0), baki: "0.000" };
    }
    const diff = itemsFine.minus(target);
    if (diff.abs().lt(0.00005)) {
      return { kind: "equal" as const, grams: new Decimal(0), baki: "0.000" };
    }
    if (itemsFine.lt(target)) {
      return { kind: "shortfall" as const, grams: target.minus(itemsFine), baki: "0.000" };
    }
    return { kind: "excess" as const, grams: itemsFine.minus(target), baki: "0.000" };
  }, [mode, fineTotal, fineEntered, targetFineWeight]);

  const settlementTaxablePreview = useMemo(() => {
    // Pre-GST due estimate for GST % auto-calc (metal/charges path mirrored lightly).
    const charges = voucherCharges;
    let pre = new Decimal(0);
    if (mode === "SELL" || (mode === "EXCHANGE" && exchangeGap.kind === "shortfall")) {
      const metal = moneyFromFine(
        mode === "SELL" ? fineTotal : exchangeGap.grams,
        sellRate,
        sellDiscount,
        sellCharges,
      );
      pre = (safeDecimal(metal) || new Decimal(0)).plus(charges);
    } else if (mode === "PURCHASE" || (mode === "EXCHANGE" && exchangeGap.kind === "excess")) {
      const metal = moneyFromFine(
        mode === "PURCHASE" ? fineTotal : exchangeGap.grams,
        purchaseRate,
        purchaseDiscount,
      );
      pre = Decimal.max((safeDecimal(metal) || new Decimal(0)).minus(charges), 0);
    } else if (mode === "EXCHANGE" && charges.gt(0)) {
      pre = charges;
    }
    return Decimal.max(pre, 0).toDecimalPlaces(2);
  }, [
    mode,
    exchangeGap.kind,
    exchangeGap.grams,
    fineTotal,
    sellRate,
    sellDiscount,
    sellCharges,
    purchaseRate,
    purchaseDiscount,
    voucherCharges,
  ]);

  const resolvedGst = resolveGstAmount(
    settlementTaxablePreview,
    gstPct,
    gstAmount.trim() === "" ? undefined : gstAmount,
  );

  useEffect(() => {
    if (metalLocked) return;
    const charges = voucherCharges;
    const gst = resolvedGst.gstAmount;

    const commit = (next: { sell: string; purchase: string } | null) => {
      if (!next) return;
      const withGst = applyGstToReceipts(next, gst);
      if (withGst.sell !== sellReceipt) setSellReceipt(withGst.sell);
      if (withGst.purchase !== purchaseReceipt) setPurchaseReceipt(withGst.purchase);
    };

    if (mode === "EXCHANGE") {
      if (exchangeGap.kind === "shortfall") {
        const metal = moneyFromFine(exchangeGap.grams, sellRate, sellDiscount, sellCharges);
        const next = metal === ""
          ? (charges.gt(0) ? { sell: charges.toFixed(2), purchase: "" } : null)
          : applyChargesToMetal(metal, charges, "sell");
        commit(next);
      } else if (exchangeGap.kind === "excess") {
        const metal = moneyFromFine(exchangeGap.grams, purchaseRate, purchaseDiscount);
        const next = metal === ""
          ? (charges.gt(0) ? { sell: charges.toFixed(2), purchase: "" } : null)
          : applyChargesToMetal(metal, charges, "purchase");
        commit(next);
      } else if (charges.gt(0) || gst.gt(0)) {
        commit({ sell: charges.toFixed(2), purchase: "" });
      } else {
        if (sellReceipt !== "" && sellReceipt !== "0.00") setSellReceipt("");
        if (purchaseReceipt !== "" && purchaseReceipt !== "0.00") setPurchaseReceipt("");
      }
      return;
    }

    if (mode === "SELL") {
      const metal = moneyFromFine(fineTotal, sellRate, sellDiscount, sellCharges);
      const next = metal === ""
        ? (charges.gt(0) ? { sell: charges.toFixed(2), purchase: "" } : null)
        : applyChargesToMetal(metal, charges, "sell");
      commit(next);
      return;
    }

    if (mode === "PURCHASE") {
      const metal = moneyFromFine(fineTotal, purchaseRate, purchaseDiscount);
      const next = metal === ""
        ? (charges.gt(0) ? { sell: charges.toFixed(2), purchase: "" } : null)
        : applyChargesToMetal(metal, charges, "purchase");
      commit(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync cash from gap × rate + charges + GST
  }, [
    exchangeGap.kind,
    exchangeGap.grams.toString(),
    sellRate,
    sellDiscount,
    sellCharges,
    purchaseRate,
    purchaseDiscount,
    mode,
    metalLocked,
    voucherCharges.toString(),
    fineTotal.toString(),
    resolvedGst.gstAmount.toString(),
  ]);

  function resetForm() {
    setViewOnly(false);
    const today = shopCalendarDay(new Date());
    setEditingId("");
    setStatus("");
    setVoucherNumber("");
    setDate(today);
    void suggestVoucherNumberAction(VOUCHER_PREFIX.EXCHANGE, today).then((res) => {
      if (res.success) setVoucherNumber(res.data);
    });
    setMetalId(metals[0]?.id || "");
    setPurityId(defaultPurityId(metals[0]?.purities || [], metals[0]?.code));
    setCounterpartyId("");
    setPartyName("");
    setContactNumber("");
    setLedgerAction("");
    setMode("EXCHANGE");
    setMakingType("");
    setMakingAmount("");
    setWastage("");
    setAdditionalCharges("");
    setGstPct("");
    setGstAmount("");
    setItems([]);
    setDraft(emptyItem());
    setEditIndex(null);
    setTargetFineWeight("");
    setPurchaseRate("");
    setPurchaseDiscount("");
    setPurchaseReceipt("");
    setSellRate("");
    setSellDiscount("");
    setSellCharges("");
    setSellReceipt("");
    setPaymentMode("CASH");
    setBankAccountId("");
    setCashAmount("");
    setBankAmount("");
    setCreditUsed("");
    setCreditTouched(false);
    setWriteOffAmount("");
    setCorrection(null);
    setWaiveExcess(false);
    setAvailableCustomerCredit("0");
    setAvailableVendorCredit("0");
    setBankAccountError(null);
    setDeliveryStatus("DELIVERED");
    setPendingInvoice(false);
    setAlreadyPaid("0");
    setPosition(null);
    setError("");
    setOpen(true);
  }

  function printExchangeInvoice(entry: ExchangeRow) {
    setPrintInvoice(
      mapExchangeToTaxInvoice({
        voucherNumber: entry.voucherNumber,
        date: entry.date,
        partyName: entry.partyName,
        contactNumber: entry.contactNumber,
        metalName: entry.metalName,
        paymentMode: entry.paymentMode,
        mode: entry.mode,
        grossWeight: entry.grossWeight,
        fineWeight: entry.fineWeight,
        targetFineWeight: entry.targetFineWeight,
        purchaseReceipt: entry.purchaseReceipt,
        sellReceipt: entry.sellReceipt,
        gstPct: entry.gstPct,
        gstAmount: entry.gstAmount,
        items: entry.items.map((item) => ({
          itemName: item.itemName,
          grossWeight: item.grossWeight,
          fineWeight: item.fineWeight,
          touch: item.touch,
          actualTouch: item.actualTouch,
          metalValue: item.metalValue,
        })),
      }),
    );
  }

  function loadEntry(entry: ExchangeRow, readOnly = false) {
    setViewOnly(readOnly);
    setEditingId(entry.id);
    setStatus(entry.status);
    setVoucherNumber(entry.voucherNumber);
    setDate(shopDayKey(entry.date));
    setMetalId(entry.metalId);
    setPurityId(entry.purityId);
    setCounterpartyId(entry.counterpartyId);
    setPartyName(entry.partyName);
    setContactNumber(entry.contactNumber);
    setLedgerAction(entry.ledgerAction);
    setMode(entry.mode);
    setMakingType(entry.makingType);
    const itemMaking = entry.items.reduce((sum, row) => {
      const value = safeDecimal(row.makingCharges);
      return value ? sum.plus(value) : sum;
    }, new Decimal(0));
    const itemWastage = entry.items.reduce((sum, row) => {
      const value = safeDecimal(row.wastage);
      return value ? sum.plus(value) : sum;
    }, new Decimal(0));
    const itemAdditional = entry.items.reduce((sum, row) => {
      const value = safeDecimal(row.additionalCharges);
      return value ? sum.plus(value) : sum;
    }, new Decimal(0));
    setMakingAmount(
      entry.makingAmount.trim()
        ? entry.makingAmount
        : itemMaking.gt(0)
          ? itemMaking.toFixed(2)
          : "",
    );
    setWastage(itemWastage.gt(0) ? itemWastage.toFixed(4) : "");
    setAdditionalCharges(itemAdditional.gt(0) ? itemAdditional.toFixed(2) : "");
    setItems(
      entry.items.map((row) => ({
        ...row,
        actualFine: calcActualFine(row.grossWeight, row.actualTouch),
        makingCharges: "",
        wastage: "",
        additionalCharges: "",
      })),
    );
    setDraft(emptyItem());
    setEditIndex(null);
    setTargetFineWeight(entry.targetFineWeight || "");
    setPurchaseRate(entry.purchaseRate);
    setPurchaseDiscount(entry.purchaseDiscount);
    setPurchaseReceipt(entry.purchaseReceipt);
    setSellRate(entry.sellRate);
    setSellDiscount(entry.sellDiscount);
    setSellCharges(entry.sellCharges);
    setGstPct(entry.gstPct || "");
    setGstAmount(entry.gstAmount || "");
    setSellReceipt(entry.sellReceipt);
    setPaymentMode(entry.paymentMode || "CASH");
    setBankAccountId(entry.bankAccountId || "");
    setCashAmount("");
    setBankAmount("");
    setCreditUsed("");
    setCreditTouched(true);
    setWriteOffAmount("");
    setWaiveExcess(false);
    setAvailableCustomerCredit("0");
    setAvailableVendorCredit("0");
    setBankAccountError(null);
    setAlreadyPaid(entry.amountPaid || "0");
    setDeliveryStatus(deliveryStatusFromFlag(entry.deliveryDone ?? entry.status !== "CANCELLED"));
    setCorrection(null);
    setPendingInvoice(entry.pendingInvoice);
    setError("");
    setOpen(true);
    if (entry.counterpartyId) void loadBalance(entry.counterpartyId);
  }

  async function loadBalance(partyId: string) {
    const res = await getPartyDualBalanceAction(partyId);
    if (!res.success || !res.data) {
      setPosition(null);
      setAvailableCustomerCredit("0");
      setAvailableVendorCredit("0");
      return;
    }
    const balances = res.data.metalBalances || [];
    const sumFor = (code: string) =>
      balances
        .filter((row) => String(row.metalCode || "").toUpperCase() === code)
        .reduce((sum, row) => sum.plus(row.netWeightGrams || 0), new Decimal(0));
    const receivable = new Decimal(res.data.cashOutstanding?.customerReceivable || 0);
    const payable = new Decimal(res.data.cashOutstanding?.supplierPayable || 0);
    setPosition({
      gold: sumFor("GOLD").toFixed(4),
      metal: sumFor("SILVER").toFixed(4),
      cash: receivable.toFixed(2),
      bank: payable.toFixed(2),
      cashLabel: receivable.gt(0) ? "Receivable" : "Settled",
      bankLabel: payable.gt(0) ? "Payable" : "Settled",
    });
    setAvailableCustomerCredit(
      new Decimal(res.data.cashOutstanding?.storeCreditBalance || 0).toFixed(2),
    );
    setAvailableVendorCredit(
      new Decimal(res.data.cashOutstanding?.vendorCreditBalance || 0).toFixed(2),
    );
  }

  function addOrUpdateItem() {
    if (!draft.grossWeight.trim() || Number(draft.grossWeight) <= 0) {
      setError("Gross weight must be positive.");
      return;
    }
    const purity =
      draft.touch.trim() ||
      calcPurityFromActual(draft.actualTouch, draft.point);
    const actualFine =
      draft.actualFine.trim() ||
      calcActualFine(draft.grossWeight, draft.actualTouch);
    const fine =
      draft.fineWeight.trim() ||
      calcFineByPurity(draft.grossWeight, purity);
    const rowMetalId = draft.metalId || metalId;
    const rowMetal = metals.find((option) => option.id === rowMetalId);
    const rowPurityId =
      draft.purityId ||
      (rowMetalId === metalId ? purityId : "") ||
      defaultPurityId(rowMetal?.purities || [], rowMetal?.code);
    const row = {
      ...draft,
      metalId: rowMetalId,
      purityId: rowPurityId,
      touch: purity,
      actualFine,
      fineWeight: fine || "",
    };
    setError("");
    setItems((current) => {
      if (editIndex == null) return [...current, row];
      return current.map((entry, index) => (index === editIndex ? row : entry));
    });
    setDraft(emptyItem());
    setEditIndex(null);
    focusGrossWeight();
  }

  function updateDraftField(key: keyof ItemRow, value: string) {
    setDraft((current) => {
      const next = { ...current, [key]: value };
      if (key === "actualFine") {
        const actual = calcPctFromFine(next.grossWeight, value);
        if (actual) next.actualTouch = actual;
      }
      if (key === "fineWeight") {
        const purity = calcPctFromFine(next.grossWeight, value);
        if (purity) next.touch = purity;
      }
      if (key === "actualTouch" || key === "point" || key === "actualFine") {
        const purity = calcPurityFromActual(next.actualTouch, next.point);
        if (purity) next.touch = purity;
      }
      if (key === "grossWeight" || key === "actualTouch" || key === "point" || key === "actualFine") {
        const actualFine = calcActualFine(next.grossWeight, next.actualTouch);
        if (actualFine) next.actualFine = actualFine;
      }
      if (
        key === "grossWeight" ||
        key === "actualTouch" ||
        key === "point" ||
        key === "actualFine" ||
        key === "touch"
      ) {
        const fine = calcFineByPurity(next.grossWeight, next.touch);
        if (fine) next.fineWeight = fine;
      }
      return next;
    });
  }

  function payload(rows: ItemRow[]) {
    const resolvedPurityId =
      purityId ||
      rows.find((row) => (row.metalId || metalId) === metalId && row.purityId)?.purityId ||
      defaultPurityId(purities, metal?.code) ||
      undefined;
    return {
      id: editingId || undefined,
      voucherNumber,
      date,
      metalId,
      purityId: resolvedPurityId,
      counterpartyId: counterpartyId || undefined,
      partyName,
      contactNumber,
      ledgerAction,
      mode,
      makingType,
      makingAmount,
      targetFineWeight: mode === "EXCHANGE" ? targetFineWeight || fineTotal.toFixed(4) : undefined,
      purchaseRate,
      purchaseDiscount,
      purchaseReceipt: mode === "SELL" ? "" : purchaseReceipt,
      sellRate,
      sellDiscount,
      sellCharges,
      sellReceipt: mode === "PURCHASE" && !sellReceipt ? "" : sellReceipt,
      gstPct,
      gstAmount: gstAmount || resolvedGst.gstAmount.toFixed(2),
      paymentMode,
      pendingInvoice,
      deliveryDone: deliveryStatus === "DELIVERED",
      bankAccountId: bankAccountId || null,
      cashAmount,
      bankAmount,
      items: rows.map((row, index) => {
        const rowMetalId = row.metalId || metalId;
        const rowMetal = metals.find((option) => option.id === rowMetalId);
        const rowPurityId =
          (mode === "EXCHANGE" && rowMetalId === metalId ? resolvedPurityId : undefined) ||
          row.purityId ||
          (rowMetalId === metalId ? resolvedPurityId : undefined) ||
          defaultPurityId(rowMetal?.purities || [], rowMetal?.code);
        return {
          itemName: row.itemName,
          itemCount: row.itemCount,
          metalId: rowMetalId,
          purityId: rowPurityId,
          grossWeight: row.grossWeight,
          touch: row.touch,
          point: row.point,
          actualTouch: row.actualTouch,
          fineWeight: row.fineWeight,
          applicableRate: "",
          metalValue: row.metalValue,
          // Charges are voucher-level (not incoming metal). Persist on first item only.
          makingCharges: index === 0 ? makingAmount : "",
          wastage: index === 0 ? wastage : "",
          additionalCharges: index === 0 ? additionalCharges : "",
        };
      }),
    };
  }

  const settlementInvoiceTotal = useMemo(() => {
    const sell = safeDecimal(sellReceipt) || new Decimal(0);
    const purchase = safeDecimal(purchaseReceipt) || new Decimal(0);
    if (sell.gt(0) && purchase.gt(0)) return sell.minus(purchase).abs().toFixed(2);
    if (sell.gt(0)) return sell.toFixed(2);
    if (purchase.gt(0)) return purchase.toFixed(2);
    return "0";
  }, [sellReceipt, purchaseReceipt]);

  const exchangeDirectionIsVendor = useMemo(() => {
    const sell = safeDecimal(sellReceipt) || new Decimal(0);
    const purchase = safeDecimal(purchaseReceipt) || new Decimal(0);
    return purchase.gt(sell);
  }, [sellReceipt, purchaseReceipt]);

  const activeExchangeCreditBook = resolvePartyCreditBook({
    partyId: counterpartyId,
    selectedSide: selectedPartySide,
    customers,
    parties,
    fallbackBook: exchangeDirectionIsVendor ? "VENDOR" : "CUSTOMER",
  });

  const activeExchangeCreditAvailable =
    activeExchangeCreditBook === "VENDOR" ? availableVendorCredit : availableCustomerCredit;
  const activeExchangeCreditLabels = partyCreditLabels(activeExchangeCreditBook);
  const editingEntry = entries.find((entry) => entry.id === editingId);
  const previouslyApplied = correction ? "0" : appliedSettlementAfterPriceEdit(settlementInvoiceTotal, {
    ...editingEntry,
    amountPaid: alreadyPaid,
  });
  const canCorrectSettlement = isAdmin && !paymentLocked && !!editingEntry &&
    new Decimal(alreadyPaid).plus(editingEntry.excessCredit || 0).plus(editingEntry.excessWaived || 0).gt(0);
  const paymentFieldsVisible = mode !== "EXCHANGE" || exchangeGap.kind === "shortfall" ||
    exchangeGap.kind === "excess" || voucherCharges.gt(0) || new Decimal(settlementInvoiceTotal).gt(0) || !!correction;

  function changeRecordedSettlement(next: RecordedTradeSettlement | null) {
    setCorrection(next);
    setCashAmount(next?.cashAmount || "");
    setBankAmount(next?.bankAmount || "");
    setBankAccountId(next ? next.bankAccountId : editingEntry?.bankAccountId || "");
    setCreditUsed(next?.creditUsed || "");
    setWriteOffAmount(next?.writeOffAmount || "");
    setWaiveExcess(false);
    setBankAccountError(null);
    setError("");
  }
  const settlementLoading = useAutoCorrectRecordedSettlement({
    enabled: canCorrectSettlement,
    trade: "exchange",
    id: editingId || "",
    onLoaded: changeRecordedSettlement,
    onError: setError,
  });

  useEffect(() => {
    if (editingId || creditTouched) return;
    const avail = new Decimal(activeExchangeCreditAvailable || 0);
    const total = new Decimal(settlementInvoiceTotal || 0);
    if (avail.gt(0) && total.gt(0)) {
      setCreditUsed(Decimal.min(avail, total).toFixed(2));
    } else {
      setCreditUsed("");
    }
  }, [editingId, creditTouched, activeExchangeCreditAvailable, settlementInvoiceTotal]);

  const liveSettlement = useMemo(
    () =>
      calculateCashBankSettlement({
        invoiceTotal: settlementInvoiceTotal,
        cashAmount: paymentFieldsVisible ? cashAmount : undefined,
        bankAmount: paymentFieldsVisible ? bankAmount : undefined,
        creditUsed: paymentFieldsVisible ? creditUsed : undefined,
        writeOffAmount: paymentFieldsVisible ? writeOffAmount : undefined,
        waiveExcess: paymentFieldsVisible && waiveExcess,
        alreadyPaid: previouslyApplied,
      }),
    [
      settlementInvoiceTotal,
      paymentFieldsVisible,
      cashAmount,
      bankAmount,
      creditUsed,
      writeOffAmount,
      waiveExcess,
      previouslyApplied,
    ],
  );

  const settlementInput = {
    cashAmount: paymentFieldsVisible ? cashAmount : undefined,
    bankAmount: paymentFieldsVisible ? bankAmount : undefined,
    creditUsed: liveSettlement.creditUsed.gt(0) ? liveSettlement.creditUsed.toFixed(2) : undefined,
    creditBook: counterpartyId === editingEntry?.counterpartyId
      ? correction?.creditBook ?? activeExchangeCreditBook
      : activeExchangeCreditBook,
    writeOffAmount: liveSettlement.appliedWriteOff.gt(0) ? liveSettlement.appliedWriteOff.toFixed(2) : undefined,
    waiveExcess: paymentFieldsVisible && waiveExcess,
    bankAccountId: bankAccountId || null,
  };

  function save(postAfter: boolean) {
    if (settlementLoading) return;
    if (editIndex != null || (items.length > 0 && draft.grossWeight.trim())) {
      setError(editIndex != null ? "Click Update item to apply the edit before saving." : "Click Add item before saving.");
      return;
    }
    const rows = items.length > 0 ? items : (draft.grossWeight.trim() ? [draft] : []);
    if (rows.length === 0) {
      setError("Add at least one item.");
      return;
    }
    if (postAfter || status === "POSTED") {
      const missingFine = rows.find((row) => !row.fineWeight.trim() || Number(row.fineWeight) <= 0);
      if (missingFine) {
        setError("Enter purity or fine on every item before posting.");
        return;
      }
    }
    if ((postAfter || status === "POSTED") && liveSettlement.bank.gt(0) && !bankAccountId.trim()) {
      setBankAccountError("Select a bank account for the bank settlement leg.");
      setError("Select a bank account for the bank settlement leg.");
      return;
    }
    startTransition(async () => {
      const body = {
        ...payload(rows),
        ...settlementInput,
        settlementRevision: correction?.revision,
        paymentMode: postAfter ? liveSettlement.paymentMode : paymentMode,
      };
      const saved = await saveExchangeAction(body);
      if (!saved.success || !saved.data) {
        setError(saved.error || "Save failed");
        return;
      }
      if (!postAfter) {
        setError("");
        setOpen(false);
        router.refresh();
        return;
      }
      const posted = await postExchangeAction(saved.data.id, settlementInput);
      if (!posted.success) {
        setEditingId(saved.data.id);
        setVoucherNumber(saved.data.voucherNumber);
        setStatus("DRAFT");
        setError(posted.error || "Saved as draft, but posting failed");
        router.refresh();
        return;
      }
      setError("");
      setOpen(false);
      router.refresh();
    });
  }

  function updateBillStatus(id: string, next: boolean) {
    setError("");
    startTransition(async () => {
      const result = await setExchangePendingInvoiceAction({ id, pendingInvoice: next });
      if (!result.success) {
        setError(result.error || "Failed to update bill status");
        return;
      }
      if (id === editingId) setPendingInvoice(next);
      router.refresh();
    });
  }

  function updateDeliveryStatus(id: string, next: InvoiceDeliveryStatus) {
    setError("");
    startTransition(async () => {
      const result = await setExchangeDeliveryAction({ id, deliveryDone: next === "DELIVERED" });
      if (!result.success) {
        setError(result.error || "Failed to update delivery status");
        return;
      }
      if (id === editingId) setDeliveryStatus(next);
      router.refresh();
    });
  }

  function savePostedPayment() {
    if (!editingId) return;
    if (
      liveSettlement.amountPaid.lte(0) &&
      liveSettlement.creditUsed.lte(0) &&
      liveSettlement.appliedWriteOff.lte(0)
    ) {
      setError("Enter a cash, bank, credit, or write-off amount.");
      return;
    }
    if (liveSettlement.bank.gt(0) && !bankAccountId.trim()) {
      setBankAccountError("Select a bank account for the bank settlement leg.");
      setError("Select a bank account for the bank settlement leg.");
      return;
    }
    if (isAdmin) {
      save(false);
      return;
    }
    startTransition(async () => {
      const result = await recordExchangePaymentAction({ exchangeId: editingId, ...settlementInput });
      if (!result.success) {
        setError(result.error || "Payment failed");
        return;
      }
      setError("");
      setOpen(false);
      router.refresh();
    });
  }

  const fieldSm = "input-gold input-gold-sm";
  const fieldXs = "input-gold input-gold-xs";
  const labelClass = "mb-1 block text-xs font-bold uppercase";
  const labelStyle = { color: "#8b4513" } as const;

  const { dateFrom, dateTo } = useUrlDateRange();

  const partyOptions = useMemo(
    () => collectDistinctLabels(entries, (entry) => entry.partyName),
    [entries],
  );
  const purityOptions = useMemo(
    () =>
      collectDistinctLabels(
        entries.filter((entry) => metalFilter === "ALL" || entry.metalId === metalFilter),
        (entry) => entry.purityLabel,
      ),
    [entries, metalFilter],
  );
  const itemOptions = useMemo(
    () =>
      collectDistinctLabels(entries, (entry) =>
        (entry.items || []).map((item) => item.itemName),
      ),
    [entries],
  );

  const activeAdvancedFilterCount = countActiveFilterValues([
    { value: statusFilter, defaultValue: "ACTIVE" },
    { value: modeFilter, defaultValue: "ALL" },
    { value: partyFilter, defaultValue: "ALL" },
    { value: metalFilter, defaultValue: "ALL" },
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
    setStatusFilter("ACTIVE");
    setModeFilter("ALL");
    setPartyFilter("ALL");
    setMetalFilter("ALL");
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (statusFilter === "ACTIVE" && entry.status === "CANCELLED") return false;
      if (statusFilter !== "ALL" && statusFilter !== "ACTIVE" && entry.status !== statusFilter) return false;
      if (modeFilter !== "ALL" && entry.mode !== modeFilter) return false;
      if (partyFilter !== "ALL" && entry.partyName !== partyFilter) return false;
      if (metalFilter !== "ALL" && entry.metalId !== metalFilter) return false;
      if (purityFilter !== "ALL" && entry.purityLabel !== purityFilter) return false;
      const itemNamesList = (entry.items || []).map((item) => item.itemName || "").filter(Boolean);
      if (itemFilter !== "ALL" && !itemNamesList.includes(itemFilter)) return false;
      const entryPayMode = entry.paymentMode || "CASH";
      if (paymentModeFilter !== "ALL" && entryPayMode !== paymentModeFilter) return false;

      const rate = exchangeRateDisplay(entry);
      const total = exchangeTotalDisplay(entry);
      const making = exchangeMakingDisplay(entry);
      const payStatus =
        entry.paymentStatus ||
        paymentStatusFromAmounts(total || "0", entry.amountPaid || "0");
      if (paymentStatusFilter !== "ALL") {
        if (entry.status === "CANCELLED" || !(Number(total || 0) > 0)) return false;
        if (payStatus !== paymentStatusFilter) return false;
      }
      if (deliveryFilter !== "ALL") {
        if (entry.status === "CANCELLED") return false;
        const isDelivered = entry.deliveryDone ?? entry.status === "POSTED";
        if (deliveryFilter === "DELIVERED" && !isDelivered) return false;
        if (deliveryFilter === "PENDING" && isDelivered) return false;
      }
      if (billFilter !== "ALL") {
        if (entry.status === "CANCELLED") return false;
        if (billFilter === "PENDING" && !entry.pendingInvoice) return false;
        if (billFilter === "RECEIVED" && entry.pendingInvoice) return false;
      }
      const wt = entry.fineWeight || entry.grossWeight;
      if (!matchesNumberRange(wt, weightMin, weightMax)) return false;
      if (!matchesNumberRange(rate || 0, rateMin, rateMax)) return false;
      if (!matchesNumberRange(making || 0, makingMin, makingMax)) return false;
      if (!matchesNumberRange(total || 0, totalMin, totalMax)) return false;
      if (!inDateRange(entry.date, dateFrom, dateTo)) return false;
      if (!q) return true;
      return matchesTextFilter(
        [
          entry.voucherNumber,
          entry.partyName,
          entry.metalName,
          entry.purityLabel,
          entry.mode,
          ...itemNamesList,
        ]
          .filter(Boolean)
          .join(" "),
        q,
      );
    });
  }, [
    entries,
    search,
    statusFilter,
    modeFilter,
    partyFilter,
    metalFilter,
    purityFilter,
    itemFilter,
    paymentModeFilter,
    paymentStatusFilter,
    deliveryFilter,
    billFilter,
    weightMin,
    weightMax,
    rateMin,
    rateMax,
    makingMin,
    makingMax,
    totalMin,
    totalMax,
    dateFrom,
    dateTo,
  ]);

  const summary = useMemo(() => {
    const active = entries.filter((entry) => entry.status !== "CANCELLED");
    const drafts = active.filter((entry) => entry.status === "DRAFT").length;
    const posted = active.filter((entry) => entry.status === "POSTED").length;
    const gross = active.reduce((sum, entry) => sum.plus(entry.grossWeight || 0), new Decimal(0));
    const fine = active.reduce((sum, entry) => {
      if (!entry.fineWeight) return sum;
      return sum.plus(entry.fineWeight);
    }, new Decimal(0));
    return { active: active.length, drafts, posted, gross, fine };
  }, [entries]);

  const deleteDialog = deleting && (
    <DeleteRecordDialog
      record={deleting.voucherNumber}
      posted={deleting.status === "POSTED"}
      draft={deleting.status === "DRAFT"}
      onClose={() => setDeleting(null)}
      onDelete={async (reason) => {
        const result = deleting.status === "DRAFT"
          ? await deleteExchangeDraftAction(deleting.id, reason)
          : await deleteExchangeAction({ id: deleting.id, reason });
        if (result.success) {
          setError("");
          setOpen(false);
          router.refresh();
        }
        return result;
      }}
    />
  );
  const itemEditor = !locked ? (
    <div
      className="space-y-2 rounded-xl border p-3"
      style={{ background: "#fffdf8", borderColor: "#e8c990" }}
    >
      <p className="text-[10px] font-bold uppercase text-[var(--brown-light)]">
        {editIndex == null ? "Add item" : `Edit item ${editIndex + 1}`}
      </p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="min-w-0 sm:col-span-2">
          <div className="grid grid-cols-[minmax(0,1fr)_4.75rem] gap-1">
            <div className="min-w-0">
              <span className={labelClass} style={labelStyle}>
                Item name
              </span>
              <ItemNameField
                options={itemNames}
                value={draft.itemName}
                onChange={(nextName) => updateDraftField("itemName", nextName)}
                onOptionsChange={setItemNames}
                className={fieldSm}
                openOnTab
              />
            </div>
            <label className="min-w-0">
              <span className={labelClass} style={labelStyle}>
                Item count
              </span>
              <input
                inputMode="numeric"
                autoComplete="off"
                value={draft.itemCount || ""}
                onChange={(event) => updateDraftField("itemCount", event.target.value)}
                className={`${fieldSm} font-mono`}
              />
            </label>
          </div>
        </div>
        <label className="min-w-0">
          <span className={labelClass} style={labelStyle}>
            Metal type
          </span>
          <select
            value={draft.metalId || metalId}
            onChange={(event) =>
              setDraft({
                ...draft,
                metalId: event.target.value,
                purityId: "",
              })
            }
            className={fieldSm}
          >
            {metals.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          <span className={labelClass} style={labelStyle}>
            Gross weight
          </span>
          <input
            ref={grossWeightRef}
            inputMode="decimal"
            autoComplete="off"
            value={draft.grossWeight || ""}
            onChange={(event) => updateDraftField("grossWeight", event.target.value)}
            className={`${fieldSm} font-mono`}
          />
        </label>
        <label className="min-w-0">
          <span className={labelClass} style={labelStyle}>
            Actual purity %
          </span>
          <input
            ref={actualPurityRef}
            inputMode="decimal"
            autoComplete="off"
            value={draft.actualTouch || ""}
            onChange={(event) => updateDraftField("actualTouch", event.target.value)}
            className={`${fieldSm} font-mono`}
          />
        </label>
        <label className="min-w-0">
          <span className={labelClass} style={labelStyle}>
            Actual fine
          </span>
          <input
            value={draft.actualFine || ""}
            onChange={(event) => updateDraftField("actualFine", event.target.value)}
            className={`${fieldSm} font-mono`}
          />
        </label>
        <label className="min-w-0">
          <span className={labelClass} style={labelStyle}>
            Point
          </span>
          <input
            value={draft.point || ""}
            onChange={(event) => updateDraftField("point", event.target.value)}
            title="Added to Actual purity to get Purity (use negative to deduct)"
            className={`${fieldSm} font-mono`}
          />
        </label>
        <label className="min-w-0">
          <span className={labelClass} style={labelStyle}>
            Purity %
          </span>
          <input
            ref={purityRef}
            inputMode="decimal"
            autoComplete="off"
            value={draft.touch || ""}
            onChange={(event) => updateDraftField("touch", event.target.value)}
            className={`${fieldSm} font-mono`}
          />
        </label>
        <label className="min-w-0">
          <span className={labelClass} style={labelStyle}>
            Fine
          </span>
          <input
            value={draft.fineWeight || ""}
            onChange={(event) => updateDraftField("fineWeight", event.target.value)}
            className={`${fieldSm} font-mono`}
          />
        </label>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] text-[var(--text-muted)]">
          Actual purity is entered. Actual fine = Gross × Actual purity ÷ 100. Purity = Actual purity + Point. Fine = Gross × Purity ÷ 100.
        </p>
        {editIndex != null && (
          <button
            type="button"
            onClick={() => {
              setDraft(emptyItem());
              setEditIndex(null);
              setError("");
            }}
            className="px-2 py-2 text-xs font-semibold text-[var(--brown)]"
          >
            Cancel item edit
          </button>
        )}
        <button
          type="button"
          onClick={addOrUpdateItem}
          className="shrink-0 rounded-lg border border-[var(--gs-primary)] px-4 py-2 text-xs font-bold text-[var(--gs-primary)] hover:bg-[var(--gs-primary)]/10"
        >
          {editIndex == null ? "Add item" : "Update item"}
        </button>
      </div>
    </div>
  ) : null;

  if (open) {
    const viewedRecord = viewOnly ? entries.find((entry) => entry.id === editingId) : undefined;
    const sellDue = (safeDecimal(sellReceipt) || new Decimal(0)).gt(0);
    const purchaseDue = (safeDecimal(purchaseReceipt) || new Decimal(0)).gt(0);
    const showPurchase =
      purchaseDue ||
      mode === "PURCHASE" ||
      (mode === "EXCHANGE" && exchangeGap.kind === "excess");
    const showSell =
      sellDue ||
      mode === "SELL" ||
      (mode === "EXCHANGE" &&
        (exchangeGap.kind === "shortfall" ||
          ((exchangeGap.kind === "equal" || exchangeGap.kind === "none") &&
            voucherCharges.gt(0))));
    const showMoney = showPurchase || showSell || sellDue || purchaseDue || voucherCharges.gt(0);

    return (
      <div className="-mx-1 flex min-h-[calc(100dvh-7rem)] flex-col rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] lg:h-[calc(100dvh-7rem)] lg:overflow-hidden">
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (viewOnly) return;
            if (status === "POSTED" && isAdmin && !metalLocked) save(false);
            else if (status === "POSTED") savePostedPayment();
            else if (!metalLocked) save(false);
          }}
        >
          {/* Compact header */}
          <header className="flex flex-shrink-0 flex-wrap items-center gap-3 border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/25 px-4 py-3">
            <button
              type="button"
              onClick={() => {
                setError("");
                setOpen(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--gs-border)] px-2.5 py-1.5 text-xs font-bold text-[var(--brown)] hover:bg-white/70"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Register
            </button>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {editingId ? viewOnly ? "View Exchange" : "Edit Exchange" : "New Exchange"}
                {status ? (
                  <span
                    className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      status === "POSTED"
                        ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                        : status === "DRAFT"
                          ? "bg-amber-500/10 text-amber-700"
                          : "bg-red-500/10 text-red-700"
                    }`}
                  >
                    {status}
                  </span>
                ) : null}
              </h2>
              <p className="text-[10px] text-[var(--text-tertiary)]">
                Actual purity is entered · Purity = Actual purity + Point · Actual fine = Gross × Actual purity ÷ 100 · Fine = Gross × Purity ÷ 100
              </p>
            </div>
            <div className="ml-auto flex flex-wrap items-end gap-2">
              <TxnDatePicker
                value={date}
                onChange={setDate}
                disabled={locked}
                label="Date"
                labelClassName="mb-1 block text-[10px] font-bold uppercase tracking-wider"
                labelStyle={{ color: "#8b4513" }}
                className="w-[9.5rem]"
                inputClassName="input-gold input-gold-sm w-full"
                showClear={false}
              />
              <label className="w-36">
                <span className="mb-1 block text-[10px] font-bold uppercase text-[var(--brown-light)]">
                  Voucher
                </span>
                <input
                  disabled={locked}
                  value={voucherNumber}
                  onChange={(event) => setVoucherNumber(event.target.value)}
                  className={`${fieldSm} font-mono`}
                />
              </label>
            </div>
          </header>
          {viewedRecord && (
            <div className="space-y-1 border-b border-[var(--gs-border)] px-4 py-2 text-xs">
              <p className="font-semibold">{viewedRecord.partyName}{viewedRecord.contactNumber ? ` · ${viewedRecord.contactNumber}` : ""}</p>
              <p>{[viewedRecord.metalName, viewedRecord.purityLabel, viewedRecord.paymentMode.replaceAll("_", " ")].filter(Boolean).join(" · ")}</p>
              {viewedRecord.cancelReason && <p className="text-red-600">{viewedRecord.cancelReason}</p>}
            </div>
          )}

          <div className="grid flex-shrink-0 grid-cols-2 gap-2 border-b border-[var(--gs-border)] bg-white/70 px-4 py-2.5 sm:grid-cols-5">
            <Balance
              label="Shop stock"
              value={checkingStock ? "…" : formatGrams(availableStockGrams)}
              sub={
                selectedPurity
                  ? `${metal?.name || "Metal"} · ${selectedPurity.label}`
                  : "Vault (Stock Master)"
              }
            />
            <Balance
              label="Gold"
              value={position ? formatGrams(position.gold) : "—"}
              sub={position ? "Party metal" : "Select party"}
            />
            <Balance
              label="Metal"
              value={position ? formatGrams(position.metal) : "—"}
              sub={position ? "Silver fine" : "Select party"}
            />
            <Balance
              label="Cash"
              value={position ? formatCurrency(position.cash) : "—"}
              sub={position ? position.cashLabel : "Receivable"}
            />
            <Balance
              label="Bank"
              value={position ? formatCurrency(position.bank) : "—"}
              sub={position ? position.bankLabel : "Payable"}
            />
          </div>

          {/* 60 / 40 body */}
          <div className="grid min-h-0 flex-1 gap-0 lg:grid-cols-[minmax(0,3fr)_minmax(280px,2fr)]">
            {/* Left: party + items + outgoing */}
            <section className="min-h-0 space-y-3 overflow-y-auto border-b border-[var(--gs-border)] p-4 lg:border-b-0 lg:border-r">
              <div
                className="space-y-2 rounded-xl border p-3"
                style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {metals.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        if (option.id === metalId) return;
                        setMetalId(option.id);
                        setPurityId(defaultPurityId(option.purities, option.code));
                      }}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                        metalId === option.id
                          ? "border-[var(--gs-primary)] bg-[var(--gs-primary)] text-white"
                          : "border-[var(--gs-border)] text-[var(--brown)]"
                      }`}
                    >
                      {option.name}
                    </button>
                  ))}
                  <label className="ml-auto flex min-w-[9rem] flex-col gap-0.5">
                    <span className="text-[9px] font-bold uppercase text-[var(--brown-light)]">
                      Stock purity
                    </span>
                    <select
                      disabled={locked}
                      value={selectedPurity?.isActive !== false ? purityId : ""}
                      onChange={(event) => {
                        const nextPurityId = event.target.value;
                        setPurityId(nextPurityId);
                        setItems((current) => current.map((row) =>
                          (row.metalId || metalId) === metalId
                            ? { ...row, purityId: nextPurityId }
                            : row,
                        ));
                        setDraft((current) =>
                          (current.metalId || metalId) === metalId
                            ? { ...current, purityId: nextPurityId }
                            : current,
                        );
                      }}
                      className={`${fieldSm} min-w-[9rem]`}
                    >
                      <option value="" disabled>Select purity</option>
                      {purities.filter((row) => row.isActive !== false).map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.label}
                        </option>
                      ))}
                    </select>
                    {selectedPurity?.isActive === false && (
                      <span className="text-[10px] text-[var(--text-muted)]">Saved purity {selectedPurity.label} is disabled.</span>
                    )}
                  </label>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-[var(--gs-border)] bg-white/80 px-2.5 py-1.5">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <Scale className="h-3.5 w-3.5 text-[var(--gs-primary)]" />
                    <span className="font-semibold text-[var(--brown)]">
                      Shop vault · {metal?.name || "Metal"} {selectedPurity?.label || ""}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] font-bold text-[var(--brown)]">
                    {checkingStock ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--gs-primary)]" />
                    ) : (
                      formatGrams(availableStockGrams)
                    )}
                  </div>
                </div>
                <UnifiedPartySelect
                  customers={customers}
                  parties={parties}
                  value={counterpartyId}
                  disabled={locked}
                  returnTo="/exchanges"
                  label="Customer / Party"
                  placeholder="Search customer or party by name, mobile, alias..."
                  fieldClassName={fieldSm}
                  labelClassName={labelClass}
                  labelStyle={labelStyle}
                  onChange={(id, row, side) => {
                    setCounterpartyId(id);
                    setSelectedPartySide(id ? side || "" : "");
                    const party = row || allParties.find((entry) => entry.id === id);
                    if (party) {
                      setPartyName(party.name);
                      setContactNumber(party.phone || "");
                      void loadBalance(id);
                    } else {
                      setPartyName("");
                      setContactNumber("");
                      setPosition(null);
                    }
                  }}
                />
              </div>

              <div
                className="space-y-2 rounded-xl border p-3"
                style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase" style={{ color: "#9a7209" }}>
                    Incoming items
                  </h3>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    Gross {grossTotal.toFixed(4)} g · Fine{" "}
                    {fineEntered ? `${fineTotal.toFixed(4)} g` : "—"}
                  </span>
                </div>

                <div className="space-y-2">
                  {items.map((row, index) => {
                    const rowMetal = metals.find(
                      (option) => option.id === (row.metalId || metalId),
                    );
                    return (
                      <div
                        key={`${row.itemName}-${index}`}
                        className="space-y-1.5 rounded-xl border border-[var(--gs-border)] bg-white/80 p-2.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10px] font-bold uppercase text-[var(--brown-light)]">
                            Item {index + 1}
                          </p>
                          {!locked && (
                            <div className="shrink-0 whitespace-nowrap text-[11px]">
                              <button
                                type="button"
                                className="mr-2 font-semibold text-[var(--gs-primary)]"
                                onClick={() => beginEditItem(index)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="font-semibold text-red-500"
                                onClick={() => {
                                  setItems(items.filter((_, itemIndex) => itemIndex !== index));
                                  if (editIndex === index) {
                                    setDraft(emptyItem());
                                    setEditIndex(null);
                                  } else if (editIndex != null && index < editIndex) {
                                    setEditIndex(editIndex - 1);
                                  }
                                }}
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </div>
                        {editIndex === index && !locked ? (
                          itemEditor
                        ) : (
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <ItemFact label="Item name" value={row.itemName || "—"} />
                            <ItemFact label="Item count" value={row.itemCount || "—"} />
                            <ItemFact label="Metal type" value={rowMetal?.name || "—"} />
                            <ItemFact label="Gross weight" value={row.grossWeight ? `${row.grossWeight} g` : "—"} />
                            <ItemFact label="Actual purity %" value={row.actualTouch ? `${row.actualTouch}%` : "—"} />
                            <ItemFact
                              label="Actual fine"
                              value={
                                (row.actualFine || calcActualFine(row.grossWeight, row.actualTouch))
                                  ? `${row.actualFine || calcActualFine(row.grossWeight, row.actualTouch)} g`
                                  : "—"
                              }
                            />
                            <ItemFact label="Point" value={row.point || "—"} />
                            <ItemFact label="Purity %" value={row.touch ? `${row.touch}%` : "—"} />
                            <ItemFact label="Fine" value={row.fineWeight ? `${row.fineWeight} g` : "—"} />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {items.length === 0 && locked && (
                    <p className="rounded-xl border border-[var(--gs-border)] bg-white/70 px-3 py-6 text-center text-[var(--text-muted)]">
                      No items
                    </p>
                  )}

                  {editIndex == null ? itemEditor : null}
                </div>

                {mode === "EXCHANGE" && (
                  <div className="grid grid-cols-1 gap-2 border-t border-[var(--gs-border)] pt-2 sm:grid-cols-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-[var(--brown-light)]">
                        Outgoing metal
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        {metal?.name || "Metal"} · Ex. fine issued on post
                      </p>
                    </div>
                    <label>
                      <span className={labelClass} style={labelStyle}>
                        Ex. fine weight (g)
                      </span>
                      <input
                        disabled={locked}
                        value={targetFineWeight}
                        onChange={(event) => setTargetFineWeight(event.target.value)}
                        className={`${fieldSm} font-mono`}
                      />
                    </label>
                  </div>
                )}
              </div>

              <div
                className="space-y-2 rounded-xl border border-[var(--gs-border)] bg-white/80 p-3"
              >
                <h3 className="text-xs font-bold uppercase text-[var(--brown)]">
                  Charges
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="min-w-0">
                    <span className={labelClass} style={labelStyle}>
                      Making charges (₹)
                    </span>
                    <input
                      disabled={metalLocked}
                      value={makingAmount}
                      onChange={(event) => setMakingAmount(event.target.value)}
                      className={`${fieldSm} font-mono`}
                    />
                  </label>
                  <label className="min-w-0">
                    <span className={labelClass} style={labelStyle}>
                      Wastage (₹)
                    </span>
                    <input
                      disabled={metalLocked}
                      value={wastage}
                      onChange={(event) => setWastage(event.target.value)}
                      className={`${fieldSm} font-mono`}
                    />
                  </label>
                  <label className="min-w-0">
                    <span className={labelClass} style={labelStyle}>
                      Additional charges (₹)
                    </span>
                    <input
                      disabled={metalLocked}
                      value={additionalCharges}
                      onChange={(event) => setAdditionalCharges(event.target.value)}
                      className={`${fieldSm} font-mono`}
                    />
                  </label>
                </div>
                <GstFields
                  gstPct={gstPct}
                  gstAmount={gstAmount}
                  taxable={settlementTaxablePreview}
                  disabled={metalLocked}
                  onPctChange={(pct, computed) => {
                    setGstPct(pct);
                    setGstAmount(computed);
                  }}
                  onAmountChange={setGstAmount}
                />
                {(settlementTaxablePreview.gt(0) || resolvedGst.gstAmount.gt(0)) && (
                  <BillBreakupPanel
                    title="Settlement breakup"
                    metalAmount={Decimal.max(
                      settlementTaxablePreview.minus(voucherCharges),
                      0,
                    )}
                    makingCharge={makingAmount}
                    otherCharges={new Decimal(wastage || 0).plus(additionalCharges || 0)}
                    otherLabel="Wastage / additional"
                    discountAmount={
                      mode === "SELL" || exchangeGap.kind === "shortfall"
                        ? sellDiscount
                        : purchaseDiscount
                    }
                    subtotal={settlementTaxablePreview}
                    gstPct={resolvedGst.gstPct}
                    gstAmount={resolvedGst.gstAmount}
                    grandTotal={settlementTaxablePreview.plus(resolvedGst.gstAmount)}
                  />
                )}
              </div>
            </section>

            {/* Right: target + settlement + stock */}
            <aside className="min-h-0 space-y-3 overflow-y-auto bg-[var(--cream)]/30 p-4">
              <div className="flex gap-1 rounded-xl border border-[var(--gs-border)] bg-white/80 p-1">
                {(["EXCHANGE", "PURCHASE", "SELL"] as Mode[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    disabled={locked}
                    onClick={() => setMode(option)}
                    className={`flex-1 rounded-lg py-2 text-[11px] font-bold transition ${
                      mode === option
                        ? "bg-[var(--gs-primary)] text-white"
                        : "text-[var(--brown)] hover:bg-white"
                    }`}
                  >
                    {option === "EXCHANGE"
                      ? "Exchange"
                      : option === "PURCHASE"
                        ? "Purchase"
                        : "Sell"}
                  </button>
                ))}
              </div>

              {mode === "EXCHANGE" && (
                <section
                  className="space-y-2 rounded-xl border p-3"
                  style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
                >
                  <h3 className="text-xs font-bold uppercase" style={{ color: "#9a7209" }}>
                    Exchange target
                  </h3>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-[var(--brown-light)]">Items fine</span>
                      <p className="font-mono font-bold">
                        {fineEntered ? formatGrams(fineTotal.toFixed(4)) : "—"}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--brown-light)]">Ex. fine</span>
                      <p className="font-mono font-bold">
                        {targetFineWeight.trim()
                          ? formatGrams(
                              (safeDecimal(targetFineWeight) || fineTotal).toFixed(4),
                            )
                          : fineEntered
                            ? formatGrams(fineTotal.toFixed(4))
                            : "—"}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {exchangeGap.kind === "shortfall" && (
                      <>Fine &lt; Ex. fine · shortfall {formatGrams(exchangeGap.grams.toFixed(4))} → Sell</>
                    )}
                    {exchangeGap.kind === "excess" && (
                      <>Fine &gt; Ex. fine · excess {formatGrams(exchangeGap.grams.toFixed(4))} → Purchase</>
                    )}
                    {exchangeGap.kind === "equal" && <>Fine = Ex. fine · no Sell or Purchase</>}
                    {exchangeGap.kind === "none" && "Enter items fine and Ex. fine weight"}
                  </p>
                </section>
              )}

              {showPurchase && (
                <CalcPanel
                  title="Purchase settlement"
                  resultLabel="Payable"
                  locked={locked}
                  fine={
                    mode === "EXCHANGE"
                      ? `${exchangeGap.grams.toFixed(4)} g`
                      : fineEntered
                        ? `${fineTotal.toFixed(4)} g`
                        : "—"
                  }
                  amount={purchaseReceipt}
                  fields={[
                    ["Rate", purchaseRate, setPurchaseRate],
                    ["Discount", purchaseDiscount, setPurchaseDiscount],
                    ["Receipt", purchaseReceipt, setPurchaseReceipt],
                  ]}
                />
              )}
              {showSell && (
                <CalcPanel
                  title="Sell settlement"
                  resultLabel="Receivable"
                  locked={locked}
                  fine={
                    mode === "EXCHANGE"
                      ? `${exchangeGap.grams.toFixed(4)} g`
                      : fineEntered
                        ? `${fineTotal.toFixed(4)} g`
                        : "—"
                  }
                  amount={sellReceipt}
                  fields={[
                    ["Rate", sellRate, setSellRate],
                    ["Discount", sellDiscount, setSellDiscount],
                    ["Charges", sellCharges, setSellCharges],
                    ["Receipt", sellReceipt, setSellReceipt],
                  ]}
                />
              )}
              {canCorrectSettlement && (
                <CorrectRecordedSettlement
                  trade="exchange"
                  id={editingId}
                  correction={correction}
                  disabled={pending || settlementLoading}
                  onChange={changeRecordedSettlement}
                  onError={setError}
                />
              )}
              {(showMoney || correction) && (
                <section className="space-y-2">
                  {voucherCharges.gt(0) && (
                    <p className="rounded-lg border border-[var(--gs-border)] bg-white/80 px-3 py-2 text-[11px] text-[var(--brown)]">
                      Charges included: making {formatCurrency(makingAmount || "0")}
                      {" · "}wastage {formatCurrency(wastage || "0")}
                      {" · "}additional {formatCurrency(additionalCharges || "0")}
                      {" = "}
                      <span className="font-mono font-bold">
                        {formatCurrency(voucherCharges.toFixed(2))}
                      </span>
                    </p>
                  )}
                  <CashBankSettlementFields
                    invoiceTotal={settlementInvoiceTotal}
                    alreadyPaid={previouslyApplied}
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
                    }}
                    bankAccounts={bankAccounts}
                    bankAccountError={bankAccountError}
                    availableCredit={new Decimal(activeExchangeCreditAvailable)
                      .plus(counterpartyId === editingEntry?.counterpartyId ? correction?.creditUsed || 0 : 0).toFixed(2)}
                    creditUsed={creditUsed}
                    onCreditUsedChange={(v) => {
                      setCreditTouched(true);
                      setCreditUsed(v);
                    }}
                    creditLabel={activeExchangeCreditLabels.creditLabel}
                    excessLabel={activeExchangeCreditLabels.excessLabel}
                    writeOffAmount={writeOffAmount}
                    onWriteOffAmountChange={setWriteOffAmount}
                    waiveExcess={waiveExcess}
                    onWaiveExcessChange={setWaiveExcess}
                    disabled={paymentLocked || settlementLoading}
                    showDelivery={false}
                    labelStyle={{ color: "#8b4513" }}
                    onSettlementChange={(info) => setPaymentMode(info.paymentMode)}
                  />
                  <p className="text-[10px] text-[var(--text-muted)]">
                    Cash / bank like Sale &amp; Purchase. Leave blank to keep pending; enter less than
                    due for partial. Party is required when a receipt amount is set.
                  </p>
                </section>
              )}
              {mode !== "EXCHANGE" && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Delivery moves metal by purity. Purchase receives metal and Sell issues metal.
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block min-w-0">
                  <span className={labelClass} style={labelStyle}>Delivery</span>
                  <DeliveryStatusSelect
                    value={deliveryStatus}
                    onChange={(next) => {
                      if (status === "POSTED") updateDeliveryStatus(editingId, next);
                      else setDeliveryStatus(next);
                    }}
                    disabled={pending || paymentLocked || (status === "POSTED" && deliveryStatus === "DELIVERED" && !isAdmin)}
                    className={fieldSm}
                  />
                </label>
                <label className="block min-w-0">
                  <span className={labelClass} style={labelStyle}>Bill</span>
                  <BillStatusSelect
                    pending={pendingInvoice}
                    onChange={(next) => {
                      if (status === "POSTED") updateBillStatus(editingId, next);
                      else setPendingInvoice(next);
                    }}
                    completedLabel={exchangeBillLabel(mode)}
                    disabled={pending || paymentLocked}
                    className={fieldSm}
                  />
                </label>
              </div>

              {error && <p className="text-sm text-red-600">{error}</p>}
            </aside>
          </div>

          {/* Fixed footer */}
          <footer className="flex flex-shrink-0 flex-col gap-2 border-t border-[var(--gs-border)] bg-[#fefdfb] px-4 py-3">
            {error && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError("")}
                  className="shrink-0 text-[10px] font-bold uppercase text-red-600 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setError("");
                setOpen(false);
              }}
              className="w-full rounded-xl border py-2.5 text-sm font-bold sm:w-auto sm:px-4"
              style={{ borderColor: "#c9a96e", color: "#6b3a2a" }}
            >
              {viewOnly ? "Close" : "Cancel"}
            </button>
            {!metalLocked && status !== "POSTED" && (
              <>
                <button
                  type="submit"
                  disabled={pending}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--gs-primary)] px-4 py-2.5 text-sm font-bold text-[var(--gs-primary)] hover:bg-[var(--gs-primary)]/10 disabled:opacity-50 sm:w-auto"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => save(true)}
                  className="btn-gold flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50 sm:w-auto"
                >
                  Post Exchange
                </button>
              </>
            )}
            {status === "POSTED" && isAdmin && !metalLocked && (
              <button
                type="submit"
                disabled={pending || settlementLoading}
                className="btn-gold flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50 sm:w-auto"
              >
                Save Changes
              </button>
            )}
            {status === "POSTED" && !paymentLocked && !correction && (
              <button
                type="button"
                disabled={pending}
                onClick={() => savePostedPayment()}
                className="btn-gold flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50 sm:w-auto"
              >
                Save payment
              </button>
            )}
            {!viewOnly && editingId && (status === "DRAFT" || (status === "POSTED" && isAdmin)) && (
              <button type="button" className="rounded-xl border border-red-300 px-4 py-2.5 text-sm font-bold text-red-600" onClick={() => {
                const entry = entries.find((row) => row.id === editingId);
                if (entry) setDeleting(entry);
              }}>
                Delete
              </button>
            )}
            </div>
          </footer>
        </form>

        {deleteDialog}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            className="text-xs font-bold uppercase tracking-wider hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs" style={{ color: "#8b4513" }}>
          Draft → post. Exchange: compare item fine to Ex. Fine Weight → Sell shortfall / Purchase excess.
        </p>
        <button
          type="button"
          onClick={resetForm}
          className="btn-gold inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          New Exchange
        </button>
      </div>

      <GsKpiGrid cols={5}>
        <GsKpiCard
          label="Entries"
          value={summary.active}
          sub={`${filtered.length} in filtered list`}
          icon={ArrowLeftRight}
          tone="gold"
        />
        <GsKpiCard
          label="Drafts"
          value={summary.drafts}
          sub="Awaiting post"
          icon={Clock}
          tone="warm"
        />
        <GsKpiCard
          label="Posted"
          value={summary.posted}
          sub="Active vouchers"
          icon={CheckCircle}
          tone="success"
        />
        <GsKpiCard
          label="Gross weight"
          value={formatGrams(summary.gross.toFixed(4))}
          sub="Cancelled excluded"
          icon={Scale}
          tone="brown"
        />
        <GsKpiCard
          label="Fine weight"
          value={summary.fine.gt(0) ? formatGrams(summary.fine.toFixed(4)) : "—"}
          sub="Where entered"
          icon={FileText}
          tone="gold"
        />
      </GsKpiGrid>

      <div className="flex flex-wrap items-center gap-2">
        <DateFilterBar />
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
          className="input-gold !w-auto h-9 min-w-0 px-2.5 text-xs"
        >
          <option value="ACTIVE">Active (hide cancelled)</option>
          <option value="ALL">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="POSTED">Posted</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          className="input-gold !w-auto h-9 min-w-0 px-2.5 text-xs"
        >
          <option value="ALL">All Modes</option>
          <option value="EXCHANGE">Exchange</option>
          <option value="PURCHASE">Purchase</option>
          <option value="SELL">Sell</option>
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
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All parties</option>
            {partyOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Metal">
          <select
            value={metalFilter}
            onChange={(e) => {
              setMetalFilter(e.target.value);
              setPurityFilter("ALL");
            }}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All metals</option>
            {metals.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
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
            {purityOptions.map((label) => (
              <option key={label} value={label}>
                {label}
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
            {itemOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Payment mode">
          <select
            value={paymentModeFilter}
            onChange={(e) => setPaymentModeFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All modes</option>
            <option value="CASH">Cash</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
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
            <option value="RECEIVED">Issued / Received</option>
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
          <h2 className="text-sm font-bold text-[var(--brown)]">Exchange register</h2>
          <span className="rounded-full bg-[var(--cream-dark)] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
            Showing {filtered.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full min-w-[66rem] text-left text-[11px]">
            <thead>
              <tr>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Date</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Voucher</th>
                <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Party</th>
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
                  <td colSpan={14} className="p-8 text-center text-xs text-[var(--text-muted)]">
                    No exchange vouchers found. Add an exchange to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => {
                  const rate = exchangeRateDisplay(entry);
                  const total = exchangeTotalDisplay(entry);
                  const making = exchangeMakingDisplay(entry);
                  const payStatus =
                    entry.paymentStatus ||
                    paymentStatusFromAmounts(total || "0", entry.amountPaid || "0");
                  const wt = entry.fineWeight || entry.grossWeight;
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => entry.status !== "CANCELLED" && loadEntry(entry)}
                      className={`border-t border-[var(--gs-border)] transition-colors ${
                        entry.status === "CANCELLED"
                          ? "bg-red-500/5 opacity-60"
                          : "cursor-pointer hover:bg-[var(--cream)]/60"
                      }`}
                    >
                      <td className="whitespace-nowrap px-2 py-2 text-[var(--text-secondary)]">
                        {formatDate(entry.date)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 font-mono text-[11px] font-bold text-[var(--gs-primary)]">
                        {entry.voucherNumber}
                      </td>
                      <td
                        className="max-w-[7.5rem] truncate px-2 py-2 font-semibold text-[var(--text-primary)]"
                        title={entry.partyName}
                      >
                        {entry.partyName}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {entry.metalName}
                        </span>
                        {entry.purityLabel ? (
                          <span className="text-[var(--text-muted)]"> · {entry.purityLabel}</span>
                        ) : null}
                        <span className="mt-0.5 block text-[9px] font-bold uppercase text-[var(--brown-light)]">
                          {exchangeTxnLabel(entry.mode)}
                        </span>
                      </td>
                      <td
                        className="whitespace-nowrap px-2 py-2 text-right font-mono font-semibold text-amber-800"
                        title={`Gross ${formatGrams(entry.grossWeight)}`}
                      >
                        {formatGrams(wt)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[var(--text-secondary)]">
                        {rate ? formatCurrency(rate) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[var(--text-secondary)]">
                        {making ? formatCurrency(making) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-bold text-[var(--brown)]">
                        {total ? formatCurrency(total) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2">
                        <span
                          className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            isBankPurchase(entry.paymentMode) || entry.paymentMode === "OTHER"
                              ? "bg-[var(--brown)]/10 text-[var(--brown)]"
                              : entry.paymentMode === "CASH"
                                ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                                : "bg-[var(--cream-dark)] text-[var(--text-secondary)]"
                          }`}
                          title={paymentOptionLabel(entry.paymentMode || "CASH")}
                        >
                          {paymentOptionLabel(entry.paymentMode || "CASH")}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2">
                        {entry.status === "CANCELLED" ? (
                          <span className="text-[10px] font-bold text-red-600">Cancelled</span>
                        ) : !(Number(total || 0) > 0) ? (
                          <span className="text-[10px] text-[var(--text-muted)]">—</span>
                        ) : (
                          <span
                            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                              payStatus === "PAID"
                                ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                                : payStatus === "PARTIAL"
                                  ? "bg-amber-500/15 text-amber-800"
                                  : "bg-[var(--cream-dark)] text-[var(--text-muted)]"
                            }`}
                            title="Auto from cash + bank receipts vs settlement due"
                          >
                            {INVOICE_PAYMENT_STATUS_OPTIONS.find((o) => o.key === payStatus)
                              ?.shortLabel || payStatus}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2" onClick={(e) => e.stopPropagation()}>
                        {entry.status === "CANCELLED" ? (
                          <span className="text-[10px] font-bold text-red-600">—</span>
                        ) : (
                          <DeliveryStatusSelect
                            value={deliveryStatusFromFlag(entry.deliveryDone ?? entry.status === "POSTED")}
                            onChange={(next) => updateDeliveryStatus(entry.id, next)}
                            disabled={pending || (entry.status === "POSTED" && entry.deliveryDone !== false && !isAdmin)}
                            className="input-gold !w-auto min-w-0 py-1 pl-1.5 pr-1 text-[10px] font-semibold"
                          />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2" onClick={(e) => e.stopPropagation()}>
                        {entry.status === "CANCELLED" ? (
                          <span className="text-[10px] font-bold text-red-600">—</span>
                        ) : (
                          <BillStatusSelect
                            pending={entry.pendingInvoice}
                            onChange={(next) => updateBillStatus(entry.id, next)}
                            completedLabel={exchangeBillLabel(entry.mode)}
                            disabled={pending}
                            className="input-gold !w-auto min-w-0 py-1 pl-1.5 pr-1 text-[10px] font-semibold"
                          />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2">
                        <span
                          className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            entry.status === "POSTED"
                              ? "border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                              : entry.status === "DRAFT"
                                ? "border border-amber-500/20 bg-amber-500/10 text-amber-600"
                                : "border border-red-500/20 bg-red-500/10 text-red-600"
                          }`}
                        >
                          {entry.status === "POSTED" ? (
                            <CheckCircle className="h-3 w-3 shrink-0" />
                          ) : entry.status === "DRAFT" ? (
                            <Clock className="h-3 w-3 shrink-0" />
                          ) : (
                            <XCircle className="h-3 w-3 shrink-0" />
                          )}
                          {entry.status === "POSTED"
                            ? "Posted"
                            : entry.status === "DRAFT"
                              ? "Draft"
                              : "Cancel"}
                        </span>
                      </td>
                      <td
                        className="whitespace-nowrap px-2 py-2 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-0.5">
                          {entry.status !== "CANCELLED" && (
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => printExchangeInvoice(entry)}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--brown)] hover:bg-[var(--cream-dark)] disabled:opacity-40"
                              title="Print exchange invoice"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {entry.status !== "CANCELLED" && (
                            <RecordAction action="edit" label={(entry.status === "POSTED" && !isAdmin ? "Record payment for " : "Edit exchange ") + entry.voucherNumber} onClick={() => loadEntry(entry)} />
                          )}
                          <RecordAction action="view" label={"View exchange " + entry.voucherNumber} onClick={() => loadEntry(entry, true)} />
                          {entry.status === "DRAFT" && (
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() =>
                                startTransition(async () => {
                                  const result = await postExchangeAction(entry.id);
                                  if (!result.success) {
                                    setError(result.error || "Post failed");
                                  } else {
                                    setError("");
                                  }
                                  router.refresh();
                                })
                              }
                              className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 px-1.5 text-[9px] font-bold text-[var(--brown)] hover:bg-[var(--gs-primary)]/20"
                              title="Post to ledger"
                            >
                              <Send className="h-3 w-3 shrink-0" />
                              Post
                            </button>
                          )}
                          {(entry.status === "DRAFT" || isAdmin) && (
                            <RecordAction action="delete" label={"Delete exchange " + entry.voucherNumber} onClick={() => setDeleting(entry)} disabled={pending} />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {deleteDialog}

      {printInvoice && (
        <InvoicePrintDialog
          open
          bill={printInvoice}
          autoPrint
          onClose={() => setPrintInvoice(null)}
        />
      )}
    </div>
  );
}

function Balance({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div
      className="rounded-xl border px-3 py-2"
      style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
    >
      <p className="text-[9px] font-bold uppercase leading-none text-[var(--brown-light)]">{label}</p>
      <p className="mt-1 truncate font-mono text-sm font-bold text-[var(--text-primary)]">{value}</p>
      {sub ? (
        <p className="mt-0.5 truncate text-[10px] font-semibold text-[var(--brown)]">{sub}</p>
      ) : null}
    </div>
  );
}

function ItemFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[9px] font-bold uppercase text-[var(--brown-light)]">{label}</p>
      <p className="font-mono text-[11px] font-semibold text-[var(--text-primary)]">{value}</p>
    </div>
  );
}

function CalcPanel({
  title,
  resultLabel,
  fine,
  amount,
  fields,
  locked,
}: {
  title: string;
  resultLabel: "Receivable" | "Payable";
  fine: string;
  amount?: string;
  fields: [string, string, (value: string) => void][];
  locked: boolean;
}) {
  return (
    <section
      className="space-y-2 rounded-xl border p-3"
      style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
    >
      <h3 className="text-xs font-bold uppercase" style={{ color: "#9a7209" }}>
        {title}
      </h3>
      <p className="text-[11px] text-[var(--text-muted)]">Fine weight</p>
      <p className="font-mono font-bold">{fine}</p>
      {fields.map(([label, value, setValue]) => (
        <label key={label}>
          <span className="mb-1 block text-xs font-bold uppercase" style={{ color: "#8b4513" }}>
            {label}
          </span>
          <input
            disabled={locked}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="input-gold input-gold-sm font-mono"
          />
        </label>
      ))}
      <p className="text-[10px] font-bold uppercase text-[var(--brown-light)]">{resultLabel}</p>
      <p className="font-mono text-xs font-bold text-[var(--text-primary)]">
        {amount && amount !== "" ? formatCurrency(amount) : "—"}
      </p>
      <p className="text-[10px] text-[var(--text-muted)]">
        Amount = fine × rate (− discount + sell charges) ± making / wastage / additional
      </p>
    </section>
  );
}
