"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatCurrency, formatDate, formatGrams, formatPartyLabel } from "@/shared/utils/helpers";
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Printer,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  Building,
  Coins,
  History,
  Lock,
} from "lucide-react";
import {
  createPaymentAction,
  cancelPaymentAction,
  editPaymentAction,
  getPartyOutstandingAction,
} from "@/backend/actions/payment-actions";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { PartyCustomerSelectRow } from "@/frontend/components/parties/party-customer-select-row";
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
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";
import { inDateRange, shopCalendarDay, shopDayKey } from "@/shared/utils/dates";
import { PaymentVoucherSlipDialog } from "@/frontend/components/payments/payment-voucher-slip-dialog";
import { RecordAction, RecordDetailsDialog } from "@/frontend/components/ui/record-dialogs";
import { invoicePrintSettlement } from "@/shared/print/invoice-voucher-print";
import Decimal from "decimal.js";
import {
  SHOP_EXPENSE_PRESETS,
  VOUCHER_KIND,
  findShopExpensePreset,
  type VoucherKind,
} from "@/shared/domain/shop-expense";

interface CounterpartyItem {
  id: string;
  name: string;
  phone: string | null;
  type: "SUPPLIER" | "CUSTOMER" | "BOTH";
  serialNumber?: string | null;
  alias?: string | null;
  vendorType?: string | null;
  vendor_type?: string | null;
}

interface PaymentItem {
  id: string;
  paymentNumber: string;
  type: "PAYMENT_MADE" | "PAYMENT_RECEIVED";
  counterpartyId: string | null;
  partyName: string;
  date: string;
  amount: string;
  paymentMode: string;
  bankAccountId: string | null;
  bankAccount: { id: string; accountName: string; bankName: string; accountReference: string } | null;
  referenceNumber: string | null;
  linkedPurchaseId: string | null;
  linkedSaleId: string | null;
  writeOffAmount?: string | null;
  excessWriteOffAmount?: string | null;
  cashDenominations: any;
  voucherKind?: VoucherKind | null;
  expenseCategory?: string | null;
  expenseSubcategory?: string | null;
  updatedAt: string;
  status: "POSTED" | "CANCELLED";
  cancelReason: string | null;
  cancelledAt: string | null;
  notes: string | null;
  counterparty: CounterpartyItem | null;
  purchase: { id: string; invoiceNumber: string; totalAmount: string; weightGrams?: string } | null;
  sale: { id: string; invoiceNumber: string; totalAmount: string; weightGrams?: string } | null;
  createdBy: { id: string; name: string; email: string } | null;
}

interface PaymentsClientProps {
  initialPayments: PaymentItem[];
  counterparties: CounterpartyItem[];
  purchases: Array<{
    id: string;
    invoiceNumber: string;
    counterpartyId: string | null;
    supplierName: string;
    totalAmount: string;
    weightGrams?: string;
    amountPaid?: string;
    creditUsed?: string;
    excessCredit?: string;
    excessWaived?: string;
    writeOffAmount?: string;
    paymentStatus?: string;
  }>;
  sales: Array<{
    id: string;
    invoiceNumber: string;
    counterpartyId: string | null;
    buyerName: string;
    totalAmount: string;
    weightGrams?: string;
    amountPaid?: string;
    creditUsed?: string;
    excessCredit?: string;
    excessWaived?: string;
    writeOffAmount?: string;
    paymentStatus?: string;
  }>;
  currentUser: {
    id: string;
    name: string;
    role: string;
  };
  bankAccounts: Array<{ id: string; accountName: string; bankName: string; accountReference: string; currentBalance: string }>;
  prefill?: {
    type?: "PAYMENT_RECEIVED" | "PAYMENT_MADE";
    partyId: string;
    saleId?: string;
    purchaseId?: string;
    amount: string;
    mode: string;
  } | null;
}

export function PaymentsClient({
  initialPayments,
  counterparties,
  purchases,
  sales,
  currentUser,
  bankAccounts,
  prefill = null,
}: PaymentsClientProps) {
  const router = useRouter();
  const [payments, setPayments] = useState<PaymentItem[]>(initialPayments);
  const [search, setSearch] = useState("");
  const [typeTab, setTypeTab] = useState<"ALL" | "PAYMENT_RECEIVED" | "PAYMENT_MADE">("ALL");
  const [statusTab, setStatusTab] = useState<"ALL" | "POSTED" | "CANCELLED">("ALL");
  const [modeFilter, setModeFilter] = useState("ALL");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [voucherKindFilter, setVoucherKindFilter] = useState("ALL");
  const [partyFilter, setPartyFilter] = useState("ALL");
  const [bankFilter, setBankFilter] = useState("ALL");
  const [invoiceLinkFilter, setInvoiceLinkFilter] = useState("ALL");
  const [referenceFilter, setReferenceFilter] = useState("");
  const [amountMin, setAmountMin] = useState("");
  const [amountMax, setAmountMax] = useState("");
  const { dateFrom, dateTo } = useUrlDateRange();
  const [partyPosition, setPartyPosition] = useState<{
    phone: string | null;
    net: string;
    label: string;
    storeCredit?: string;
    vendorCredit?: string;
  } | null>(null);

  // Create Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingPayment, setEditingPayment] = useState<PaymentItem | null>(null);
  const [editReason, setEditReason] = useState("");
  const [formType, setFormType] = useState<"PAYMENT_RECEIVED" | "PAYMENT_MADE">("PAYMENT_RECEIVED");
  const [voucherKind, setVoucherKind] = useState<VoucherKind>(VOUCHER_KIND.PARTY);
  const [expenseCategory, setExpenseCategory] = useState<string>("utilities");
  const [expenseSubcategory, setExpenseSubcategory] = useState<string>("Electricity");
  const [counterpartyId, setCounterpartyId] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState<"CASH" | "BANK_TRANSFER" | "UPI" | "RTGS_NEFT" | "OTHER">("CASH");
  const [bankAccountId, setBankAccountId] = useState("");
  const [date, setDate] = useState(() => shopCalendarDay(new Date()));
  const [referenceNumber, setReferenceNumber] = useState("");
  const [linkedPurchaseId, setLinkedPurchaseId] = useState("");
  const [linkedSaleId, setLinkedSaleId] = useState("");
  const [writeOffAmount, setWriteOffAmount] = useState("");
  const [notes, setNotes] = useState("");
  useEffect(() => {
    if (!prefill) return;
    const modes = ["CASH", "BANK_TRANSFER", "UPI", "RTGS_NEFT", "OTHER"] as const;
    setVoucherKind(VOUCHER_KIND.PARTY);
    setFormType(prefill.type === "PAYMENT_MADE" ? "PAYMENT_MADE" : "PAYMENT_RECEIVED");
    setCounterpartyId(prefill.partyId);
    setLinkedSaleId(prefill.saleId || "");
    setLinkedPurchaseId(prefill.purchaseId || "");
    setAmount(prefill.amount);
    setPaymentMode(modes.includes(prefill.mode as (typeof modes)[number]) ? prefill.mode as (typeof modes)[number] : "BANK_TRANSFER");
    setShowCreateModal(true);
  }, [prefill]);

  const [denoms, setDenoms] = useState<{ [key: string]: number }>({
    500: 0,
    200: 0,
    100: 0,
    50: 0,
    20: 0,
    10: 0,
    coins: 0,
  });

  // Slip & Ledger Modals
  const [selectedSlip, setSelectedSlip] = useState<PaymentItem | null>(null);
  const [viewPayment, setViewPayment] = useState<PaymentItem | null>(null);
  const [autoPrintSlip, setAutoPrintSlip] = useState(false);
  const [cancelModalItem, setCancelModalItem] = useState<PaymentItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [partyLedger, setPartyLedger] = useState<any | null>(null);
  const [loadingLedger, setLoadingLedger] = useState(false);

  // Status feedback
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setPayments(initialPayments);
  }, [initialPayments]);

  useEffect(() => {
    if (!counterpartyId) {
      setPartyPosition(null);
      return;
    }
    const party = counterparties.find((row) => row.id === counterpartyId);
    let current = true;
    void getPartyOutstandingAction(counterpartyId).then((res) => {
      if (!current || !res.success || !res.data) return;
      const net = Number(res.data.netOutstanding || 0);
      setPartyPosition({
        phone: party?.phone || res.data.counterparty?.phone || null,
        net: String(res.data.netOutstanding),
        label: net >= 0 ? "Receivable from party" : "Payable to party",
        storeCredit: String(res.data.storeCreditBalance || "0"),
        vendorCredit: String(res.data.vendorCreditBalance || "0"),
      });
    });
    return () => {
      current = false;
    };
  }, [counterpartyId, counterparties]);

  // Calculated physical cash sum
  const calculatedCashTotal =
    (denoms[500] || 0) * 500 +
    (denoms[200] || 0) * 200 +
    (denoms[100] || 0) * 100 +
    (denoms[50] || 0) * 50 +
    (denoms[20] || 0) * 20 +
    (denoms[10] || 0) * 10 +
    (denoms.coins || 0);

  const amountNum = parseFloat(amount) || 0;
  const cashDiff = amountNum - calculatedCashTotal;

  const partyOptions = collectDistinctLabels(payments, (p) => p.partyName);
  const activeAdvancedFilterCount = countActiveFilterValues([
    { value: modeFilter, defaultValue: "ALL" },
    { value: voucherKindFilter, defaultValue: "ALL" },
    { value: partyFilter, defaultValue: "ALL" },
    { value: bankFilter, defaultValue: "ALL" },
    { value: invoiceLinkFilter, defaultValue: "ALL" },
    { value: referenceFilter, defaultValue: "" },
    { value: amountMin, defaultValue: "" },
    { value: amountMax, defaultValue: "" },
  ]);

  const resetAllFilters = () => {
    setSearch("");
    setTypeTab("ALL");
    setStatusTab("ALL");
    setModeFilter("ALL");
    setVoucherKindFilter("ALL");
    setPartyFilter("ALL");
    setBankFilter("ALL");
    setInvoiceLinkFilter("ALL");
    setReferenceFilter("");
    setAmountMin("");
    setAmountMax("");
  };

  const supersededByEdit = (p: PaymentItem) =>
    p.status === "CANCELLED" && String(p.cancelReason || "").startsWith("Replaced by ");

  // Filtered Payments. An edit keeps the latest voucher; the old copy stays out of the register.
  const filtered = payments.filter((p) => {
    if (supersededByEdit(p)) return false;
    if (typeTab !== "ALL" && p.type !== typeTab) return false;
    if (statusTab !== "ALL" && p.status !== statusTab) return false;
    if (modeFilter !== "ALL" && p.paymentMode !== modeFilter) return false;
    if (voucherKindFilter !== "ALL" && (p.voucherKind || VOUCHER_KIND.PARTY) !== voucherKindFilter) {
      return false;
    }
    if (partyFilter !== "ALL" && p.partyName !== partyFilter) return false;
    if (bankFilter === "NONE" && p.bankAccountId) return false;
    if (bankFilter !== "ALL" && bankFilter !== "NONE" && p.bankAccountId !== bankFilter) {
      return false;
    }
    if (invoiceLinkFilter === "SALE" && !p.linkedSaleId) return false;
    if (invoiceLinkFilter === "PURCHASE" && !p.linkedPurchaseId) return false;
    if (invoiceLinkFilter === "LINKED" && !p.linkedSaleId && !p.linkedPurchaseId) return false;
    if (invoiceLinkFilter === "ON_ACCOUNT" && (p.linkedSaleId || p.linkedPurchaseId)) return false;
    if (
      referenceFilter.trim() &&
      !matchesTextFilter(
        [p.referenceNumber, p.purchase?.invoiceNumber, p.sale?.invoiceNumber, p.notes]
          .filter(Boolean)
          .join(" "),
        referenceFilter,
      )
    ) {
      return false;
    }
    if (!matchesNumberRange(p.amount, amountMin, amountMax)) return false;
    if (!inDateRange(p.date, dateFrom, dateTo)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchNumber = p.paymentNumber.toLowerCase().includes(q);
      const matchParty = p.partyName.toLowerCase().includes(q);
      const matchRef = (p.referenceNumber || "").toLowerCase().includes(q);
      const matchInv =
        (p.purchase?.invoiceNumber || "").toLowerCase().includes(q) ||
        (p.sale?.invoiceNumber || "").toLowerCase().includes(q);
      if (!matchNumber && !matchParty && !matchRef && !matchInv) return false;
    }
    return true;
  });

  // KPI Calculations
  const totalReceived = filtered
    .filter((p) => p.type === "PAYMENT_RECEIVED" && p.status === "POSTED")
    .reduce((acc, p) => acc.plus(p.amount), new Decimal(0));

  const totalPaid = filtered
    .filter((p) => p.type === "PAYMENT_MADE" && p.status === "POSTED")
    .reduce((acc, p) => acc.plus(p.amount), new Decimal(0));

  const netCashFlow = totalReceived.minus(totalPaid);

  // Receive / Pay: any customer or party. Capital toolbar still needs Owner/Partner.
  const availableCounterparties = counterparties.filter((c) => {
    if (voucherKind === VOUCHER_KIND.CAPITAL_IN || voucherKind === VOUCHER_KIND.CAPITAL_OUT) {
      const role = String(
        (c as { vendorType?: string | null; vendor_type?: string | null }).vendorType ||
          (c as { vendor_type?: string | null }).vendor_type ||
          "",
      ).toUpperCase();
      return role === "OWNER" || role === "PARTNER";
    }
    return true;
  });

  const expensePreset = findShopExpensePreset(expenseCategory);
  const paymentCustomers = availableCounterparties.filter(
    (c) => c.type === "CUSTOMER" || c.type === "BOTH",
  );
  const paymentVendors = availableCounterparties.filter(
    (c) => c.type === "SUPPLIER" || c.type === "BOTH",
  );

  // Linked invoice choices + bill-wise write-off preview
  const availablePurchases = purchases.filter((p) => p.counterpartyId === counterpartyId);
  const availableSales = sales.filter((s) => s.counterpartyId === counterpartyId);
  const activeLinkedInvoice =
    voucherKind === VOUCHER_KIND.PARTY
      ? formType === "PAYMENT_RECEIVED"
        ? sales.find((s) => s.id === linkedSaleId) || null
        : purchases.find((p) => p.id === linkedPurchaseId) || null
      : null;

  const billSummary = (() => {
    if (!activeLinkedInvoice) return null;
    const total = new Decimal(activeLinkedInvoice.totalAmount || 0).toDecimalPlaces(2);
    const sameInvoiceEdit = Boolean(
      editingPayment &&
        ((formType === "PAYMENT_RECEIVED" && editingPayment.linkedSaleId === activeLinkedInvoice.id) ||
          (formType === "PAYMENT_MADE" && editingPayment.linkedPurchaseId === activeLinkedInvoice.id)),
    );
    const isSale = formType === "PAYMENT_RECEIVED";
    const otherPaymentsSum = payments
      .filter((row) =>
        row.status === "POSTED" &&
        row.id !== editingPayment?.id &&
        (isSale ? row.linkedSaleId === activeLinkedInvoice.id : row.linkedPurchaseId === activeLinkedInvoice.id),
      )
      .reduce((sum, row) => sum.plus(row.amount || 0), new Decimal(0));
    const editingWo = sameInvoiceEdit
      ? new Decimal(editingPayment?.writeOffAmount || 0)
      : new Decimal(0);
    const editingExcessWo = sameInvoiceEdit
      ? new Decimal(editingPayment?.excessWriteOffAmount || 0)
      : new Decimal(0);
    const otherWriteOff = Decimal.max(
      0,
      new Decimal(activeLinkedInvoice.writeOffAmount || 0).minus(editingWo),
    );
    const otherWaivedExcess = Decimal.max(
      0,
      new Decimal(activeLinkedInvoice.excessWaived || 0).minus(editingExcessWo),
    );
    const creditUsed = new Decimal(activeLinkedInvoice.creditUsed || 0);
    const priorExcessCredit = new Decimal(activeLinkedInvoice.excessCredit || 0);
    const priorAppliedCash = Decimal.max(
      0,
      otherPaymentsSum.minus(priorExcessCredit).minus(otherWaivedExcess),
    );
    const rawAlreadySettled = Decimal.min(
      total,
      priorAppliedCash.plus(creditUsed).plus(otherWriteOff),
    ).toDecimalPlaces(2);
    const remainingBefore = Decimal.max(0, total.minus(rawAlreadySettled)).toDecimalPlaces(2);
    let enteredDec = new Decimal(0);
    try {
      enteredDec = amount.trim() ? new Decimal(amount).toDecimalPlaces(2) : new Decimal(0);
      if (!enteredDec.isFinite() || enteredDec.lt(0)) enteredDec = new Decimal(0);
    } catch {
      enteredDec = new Decimal(0);
    }
    const shortfall = Decimal.max(0, remainingBefore.minus(enteredDec)).toDecimalPlaces(2);
    const rawExcessRaw = Decimal.max(0, enteredDec.minus(remainingBefore)).toDecimalPlaces(2);
    const rawExcessAmt = rawExcessRaw.gt(0.009) ? rawExcessRaw : new Decimal(0);
    let parsedWo = new Decimal(0);
    try {
      parsedWo = writeOffAmount.trim()
        ? new Decimal(writeOffAmount).toDecimalPlaces(2)
        : new Decimal(0);
      if (!parsedWo.isFinite() || parsedWo.lt(0)) parsedWo = new Decimal(0);
    } catch {
      parsedWo = new Decimal(0);
    }
    const isShortfall = shortfall.gt(0);
    const isExcess = !isShortfall && rawExcessAmt.gt(0);
    const maxWriteOff = isShortfall ? shortfall : rawExcessAmt;
    const appliedWo = isShortfall ? Decimal.min(parsedWo, shortfall).toDecimalPlaces(2) : new Decimal(0);
    const appliedExcessWo = isExcess
      ? Decimal.min(parsedWo, rawExcessAmt).toDecimalPlaces(2)
      : new Decimal(0);
    const appliedTotalWo = appliedWo.plus(appliedExcessWo).toDecimalPlaces(2);
    const excessCredit = Decimal.max(0, rawExcessAmt.minus(appliedExcessWo)).toDecimalPlaces(2);
    const remainingAfter = Decimal.max(0, shortfall.minus(appliedWo)).toDecimalPlaces(2);
    return {
      invoiceNumber: activeLinkedInvoice.invoiceNumber,
      total,
      alreadySettled: rawAlreadySettled,
      remainingBefore,
      enteredDec,
      shortfall,
      rawExcessAmt,
      maxWriteOff,
      isExcess,
      excessCredit,
      appliedWo,
      appliedExcessWo,
      appliedTotalWo,
      parsedWo,
      remainingAfter,
    };
  })();

  // Handle Create Payment
  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending) return;
    setCreateError(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    const isExpense = voucherKind === VOUCHER_KIND.SHOP_EXPENSE;
    const isPartyVoucher = voucherKind === VOUCHER_KIND.PARTY;
    if (!isExpense && !counterpartyId) {
      setCreateError(
        voucherKind === VOUCHER_KIND.CAPITAL_IN || voucherKind === VOUCHER_KIND.CAPITAL_OUT
          ? "Select an owner or partner party"
          : "Please select a counterparty",
      );
      return;
    }
    if (isExpense && !expenseCategory) {
      setCreateError("Select an expense category");
      return;
    }
    if (editingPayment && editReason.trim().length < 3) {
      setCreateError("Enter a reason for the edit.");
      return;
    }
    if (amountNum <= 0) {
      setCreateError("Payment amount must be greater than zero");
      return;
    }
    if (paymentMode === "CASH" && calculatedCashTotal > 0 && cashDiff !== 0) {
      setCreateError(
        `Physical cash denominations total (₹${calculatedCashTotal}) does not match payment amount (₹${amountNum})`
      );
      return;
    }
    if (["BANK_TRANSFER", "UPI", "RTGS_NEFT"].includes(paymentMode) && !bankAccountId) {
      setCreateError("Select the bank account used for this payment.");
      return;
    }
    if (billSummary && billSummary.parsedWo.gt(0.009)) {
      if (billSummary.shortfall.gt(0)) {
        if (billSummary.parsedWo.gt(billSummary.shortfall.plus(0.009))) {
          setCreateError(
            `Write-off (₹${billSummary.parsedWo.toFixed(2)}) cannot exceed the remaining unpaid balance (₹${billSummary.shortfall.toFixed(2)}).`,
          );
          return;
        }
      } else if (billSummary.rawExcessAmt.gt(0)) {
        if (billSummary.parsedWo.gt(billSummary.rawExcessAmt.plus(0.009))) {
          setCreateError(
            `Write-off (₹${billSummary.parsedWo.toFixed(2)}) cannot exceed the overpayment excess (₹${billSummary.rawExcessAmt.toFixed(2)}).`,
          );
          return;
        }
      } else {
        setCreateError(
          `Write-off cannot be applied because ${billSummary.invoiceNumber} has no remaining balance or overpayment excess.`,
        );
        return;
      }
    }
    const requestedWriteOff =
      billSummary && billSummary.maxWriteOff.gt(0) && billSummary.parsedWo.gt(0)
        ? Decimal.min(billSummary.parsedWo, billSummary.maxWriteOff).toDecimalPlaces(2)
        : new Decimal(0);

    startTransition(async () => {
      const payload: any = {
        type: formType,
        counterpartyId: isExpense ? null : counterpartyId,
        amount: amountNum,
        paymentMode,
        bankAccountId: bankAccountId || null,
        date,
        referenceNumber: referenceNumber.trim() || null,
        linkedPurchaseId: isPartyVoucher ? linkedPurchaseId || null : null,
        linkedSaleId: isPartyVoucher ? linkedSaleId || null : null,
        writeOffAmount:
          isPartyVoucher && activeLinkedInvoice && requestedWriteOff.gt(0)
            ? requestedWriteOff.toFixed(2)
            : null,
        notes: notes.trim() || null,
        voucherKind,
        expenseCategory: isExpense ? expenseCategory : null,
        expenseSubcategory: isExpense ? expenseSubcategory || null : null,
      };

      if (paymentMode === "CASH" && calculatedCashTotal > 0) {
        payload.cashDenominations = denoms;
      }

      if (editingPayment) {
        try {
          const result = await editPaymentAction({
            paymentId: editingPayment.id,
            expectedUpdatedAt: editingPayment.updatedAt,
            reason: editReason,
            voucher: payload,
          });
          if (!result.success) {
            setCreateError(result.error || "Failed to save the voucher.");
            return;
          }
          const updatedRow = (result as { data?: PaymentItem | null }).data;
          if (updatedRow) {
            setPayments((current) =>
              current.map((row) => (row.id === updatedRow.id ? updatedRow : row)),
            );
          }
          setSuccessMsg(result.replaced
            ? `Voucher corrected. Replacement ${result.paymentNumber} posted.`
            : `Voucher ${result.paymentNumber} updated.`);
          setShowCreateModal(false);
          resetForm();
          router.refresh();
        } catch {
          setCreateError("The edit could not be confirmed. Check the Payments register before trying again.");
        }
        return;
      }

      let res: Awaited<ReturnType<typeof createPaymentAction>>;
      try {
        res = await createPaymentAction(payload);
      } catch {
        setCreateError("The posting result could not be confirmed. Check the Payments list before trying again.");
        return;
      }
      if (res.success && res.data) {
        const linkedSale = linkedSaleId ? sales.find((s) => s.id === linkedSaleId) : null;
        const linkedPurchase = linkedPurchaseId
          ? purchases.find((p) => p.id === linkedPurchaseId)
          : null;
        const invoiceTotal = linkedSale?.totalAmount || linkedPurchase?.totalAmount || null;
        const priorPaid = new Decimal(
          linkedSale?.amountPaid || linkedPurchase?.amountPaid || 0,
        );
        const created = res.data as unknown as PaymentItem;
        const thisPaid = new Decimal(created.amount || amountNum || 0);
        const thisWriteOff = new Decimal(
          created.writeOffAmount ||
            (billSummary?.shortfall.gt(0) && requestedWriteOff.gt(0) ? requestedWriteOff : 0),
        );
        const printSettlement = invoiceTotal
          ? invoicePrintSettlement({
              invoiceTotal,
              amountPaid: priorPaid.plus(thisPaid).plus(thisWriteOff).toFixed(2),
            })
          : null;
        const slip: PaymentItem & {
          invoiceTotalAmount?: string;
          invoiceAmountPaid?: string;
          invoiceBalanceDue?: string;
        } = {
          ...created,
          sale: linkedSale
            ? {
                id: linkedSale.id,
                invoiceNumber: linkedSale.invoiceNumber,
                totalAmount: linkedSale.totalAmount,
                weightGrams: linkedSale.weightGrams,
              }
            : created.sale,
          purchase: linkedPurchase
            ? {
                id: linkedPurchase.id,
                invoiceNumber: linkedPurchase.invoiceNumber,
                totalAmount: linkedPurchase.totalAmount,
                weightGrams: linkedPurchase.weightGrams,
              }
            : created.purchase,
          ...(printSettlement || {}),
        };
        setPayments((current) => [slip, ...current.filter((payment) => payment.id !== slip.id)]);
        setSuccessMsg(`${isExpense ? "Expense voucher" : "Payment"} ${res.data.paymentNumber} posted.`);
        setShowCreateModal(false);
        resetForm();
        setAutoPrintSlip(true);
        setSelectedSlip(slip);
        router.refresh();
      } else {
        setCreateError(res.error || (isExpense ? "Failed to post expense voucher." : "Failed to post payment."));
      }
    });
  };

  // Handle Cancel / Reversal
  const handleCancelPayment = () => {
    if (!cancelModalItem || !cancelReason.trim()) return;
    setCancelError(null);

    startTransition(async () => {
      const res = await cancelPaymentAction({
        paymentId: cancelModalItem.id,
        reason: cancelReason.trim(),
      });

      if (res.success && res.data) {
        setPayments((current) => current.map((p) =>
          p.id === cancelModalItem.id
            ? { ...p, status: "CANCELLED", cancelReason: cancelReason.trim(), cancelledAt: res.data.cancelledAt ? new Date(res.data.cancelledAt).toISOString() : null }
            : p,
        ));
        setSuccessMsg(`Payment ${cancelModalItem.paymentNumber} reversed successfully!`);
        setCancelModalItem(null);
        setCancelReason("");
        router.refresh();
      } else {
        setCancelError(res.error || "Failed to reverse payment");
      }
    });
  };

  // Load Party Ledger
  const handleOpenPartyLedger = async (cId: string | null) => {
    if (!cId) return;
    setLoadingLedger(true);
    setPartyLedger(null);
    try {
      const res = await getPartyOutstandingAction(cId);
      if (res.success && res.data) {
        setPartyLedger(res.data);
      } else {
        setErrorMsg(res.error || "Failed to load party ledger");
      }
    } catch {
      setErrorMsg("Failed to load party ledger");
    } finally {
      setLoadingLedger(false);
    }
  };

  const resetForm = () => {
    setCreateError(null);
    setEditingPayment(null);
    setEditReason("");
    setCounterpartyId("");
    setAmount("");
    setBankAccountId("");
    setReferenceNumber("");
    setLinkedPurchaseId("");
    setLinkedSaleId("");
    setWriteOffAmount("");
    setNotes("");
    setVoucherKind(VOUCHER_KIND.PARTY);
    setExpenseCategory("utilities");
    setExpenseSubcategory("Electricity");
    setDenoms({ 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0, coins: 0 });
  };

  const applyVoucherKind = (kind: VoucherKind) => {
    setVoucherKind(kind);
    setCounterpartyId("");
    setLinkedPurchaseId("");
    setLinkedSaleId("");
    setWriteOffAmount("");
    setPartyPosition(null);
    if (kind === VOUCHER_KIND.SHOP_EXPENSE) {
      setFormType("PAYMENT_MADE");
    } else if (kind === VOUCHER_KIND.CAPITAL_IN) {
      setFormType("PAYMENT_RECEIVED");
    } else if (kind === VOUCHER_KIND.CAPITAL_OUT) {
      setFormType("PAYMENT_MADE");
    }
  };

  const openVoucher = (kind: VoucherKind) => {
    resetForm();
    applyVoucherKind(kind);
    setShowCreateModal(true);
  };

  const openEditVoucher = (payment: PaymentItem) => {
    if (payment.paymentMode === "CHEQUE") return;
    resetForm();
    setEditingPayment(payment);
    setVoucherKind(payment.voucherKind || VOUCHER_KIND.PARTY);
    setFormType(payment.type);
    setCounterpartyId(payment.counterpartyId || "");
    setAmount(payment.amount);
    setPaymentMode(payment.paymentMode as typeof paymentMode);
    setBankAccountId(payment.bankAccountId || "");
    setDate(shopDayKey(payment.date) || shopCalendarDay(new Date()));
    setReferenceNumber(payment.referenceNumber || "");
    setLinkedPurchaseId(payment.linkedPurchaseId || "");
    setLinkedSaleId(payment.linkedSaleId || "");
    setWriteOffAmount(
      payment.writeOffAmount && Number(payment.writeOffAmount) > 0
        ? String(payment.writeOffAmount)
        : payment.excessWriteOffAmount && Number(payment.excessWriteOffAmount) > 0
          ? String(payment.excessWriteOffAmount)
          : "",
    );
    setNotes(payment.notes || "");
    setExpenseCategory(payment.expenseCategory || "utilities");
    setExpenseSubcategory(payment.expenseSubcategory || "");
    const cash = payment.cashDenominations;
    if (typeof cash === "string") {
      try {
        const counts = JSON.parse(cash);
        if (counts && typeof counts === "object") setDenoms(counts);
      } catch {
        // Older records can carry an empty or invalid denomination string.
      }
    } else if (cash) {
      setDenoms(cash);
    }
    setShowCreateModal(true);
  };

  return (
    <div className="space-y-6">
      {/* Toast Feedback */}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-red-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-[var(--gs-primary)]/10 border border-[var(--gs-primary)]/25 text-[var(--brown)] text-xs flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-semibold">{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-[var(--brown)] hover:text-[var(--gs-primary)]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            resetForm();
            setFormType("PAYMENT_RECEIVED");
            setVoucherKind(VOUCHER_KIND.PARTY);
            setShowCreateModal(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl btn-gold px-3.5 py-2 text-xs font-bold cursor-pointer"
        >
          <ArrowDownLeft className="h-3.5 w-3.5" />
          Receive Money
        </button>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setFormType("PAYMENT_MADE");
            setVoucherKind(VOUCHER_KIND.PARTY);
            setShowCreateModal(true);
          }}
          className="btn-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
          Pay Money
        </button>
        <button
          type="button"
          onClick={() => openVoucher(VOUCHER_KIND.SHOP_EXPENSE)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] px-3.5 py-2 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream-dark)]/50 cursor-pointer"
        >
          <Coins className="h-3.5 w-3.5 text-[var(--gs-primary)]" />
          Shop Expense
        </button>
        <button
          type="button"
          onClick={() => openVoucher(VOUCHER_KIND.CAPITAL_IN)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] px-3.5 py-2 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream-dark)]/50 cursor-pointer"
        >
          <Wallet className="h-3.5 w-3.5 text-[var(--gs-primary)]" />
          Capital In
        </button>
        <button
          type="button"
          onClick={() => openVoucher(VOUCHER_KIND.CAPITAL_OUT)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] px-3.5 py-2 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream-dark)]/50 cursor-pointer"
        >
          <ArrowUpRight className="h-3.5 w-3.5 text-[var(--gs-primary)]" />
          Drawing
        </button>
        <button
          type="button"
          onClick={() => router.push("/cash-closing")}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream)] cursor-pointer"
        >
          <Lock className="h-3.5 w-3.5 text-[var(--gs-primary)]" />
          Drawer Closing
        </button>
      </div>

      <GsKpiGrid cols={4}>
        <GsKpiCard
          label="Total received"
          value={formatCurrency(totalReceived.toFixed(2))}
          sub="Customer collections"
          icon={ArrowDownLeft}
          tone="success"
        />
        <GsKpiCard
          label="Total paid"
          value={formatCurrency(totalPaid.toFixed(2))}
          sub="Supplier disbursals"
          icon={ArrowUpRight}
          tone="gold"
        />
        <GsKpiCard
          label="Receipts minus payments"
          value={formatCurrency(netCashFlow.toFixed(2))}
          sub="All modes. Not a cash drawer or bank balance."
          icon={Wallet}
          tone={netCashFlow.gte(0) ? "success" : "alert"}
        />
        <GsKpiCard
          label="Total transactions"
          value={filtered.length}
          sub={`${payments.filter((p) => p.status === "POSTED").length} posted · ${payments.filter((p) => p.status === "CANCELLED" && !supersededByEdit(p)).length} reversed`}
          icon={History}
          tone="warm"
        />
      </GsKpiGrid>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-1">
          {(
            [
              { id: "ALL", label: "All" },
              { id: "PAYMENT_RECEIVED", label: "Receipts" },
              { id: "PAYMENT_MADE", label: "Payments" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                typeTab === tab.id
                  ? "bg-[var(--gs-primary)] text-white shadow-sm"
                  : "text-[var(--brown-light)] hover:bg-[var(--cream-dark)] hover:text-[var(--brown)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-1">
          {(["ALL", "POSTED", "CANCELLED"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusTab(st)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                statusTab === st
                  ? "bg-[var(--brown)] text-white shadow-sm"
                  : "text-[var(--brown-light)] hover:bg-[var(--cream-dark)] hover:text-[var(--brown)]"
              }`}
            >
              {st === "ALL" ? "All status" : st}
            </button>
          ))}
        </div>
        <DateFilterBar />
        <select
          value={modeFilter}
          onChange={(event) => setModeFilter(event.target.value)}
          className="input-gold !w-auto h-9 min-w-0 px-2.5 text-xs"
          aria-label="Payment mode"
        >
          <option value="ALL">All modes</option>
          <option value="CASH">Cash</option>
          <option value="BANK_TRANSFER">Bank transfer</option>
          <option value="UPI">UPI</option>
          <option value="RTGS_NEFT">RTGS / NEFT</option>
          <option value="OTHER">Other</option>
        </select>
        <div className="relative w-full min-w-0 sm:w-52 sm:shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-[var(--brown-light)]" />
          <input
            type="text"
            placeholder="Search voucher, party, ref..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-gold !w-full h-9 text-xs"
            style={{ paddingLeft: "2rem" }}
          />
        </div>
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
        <FilterField label="Category">
          <select
            value={voucherKindFilter}
            onChange={(e) => setVoucherKindFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All categories</option>
            <option value={VOUCHER_KIND.PARTY}>Party receipt / pay</option>
            <option value={VOUCHER_KIND.SHOP_EXPENSE}>Shop expense</option>
            <option value={VOUCHER_KIND.CAPITAL_IN}>Capital in</option>
            <option value={VOUCHER_KIND.CAPITAL_OUT}>Drawing</option>
          </select>
        </FilterField>
        <FilterField label="Counterparty">
          <select
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All counterparties</option>
            {partyOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Bank account">
          <select
            value={bankFilter}
            onChange={(e) => setBankFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All accounts</option>
            <option value="NONE">Cash / No bank</option>
            {bankAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.accountName} · {acc.bankName}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Linked invoice">
          <select
            value={invoiceLinkFilter}
            onChange={(e) => setInvoiceLinkFilter(e.target.value)}
            className="input-gold h-8 w-full px-2 text-xs"
          >
            <option value="ALL">All bills & on-account</option>
            <option value="LINKED">Any linked invoice</option>
            <option value="SALE">Sale invoice</option>
            <option value="PURCHASE">Purchase invoice</option>
            <option value="ON_ACCOUNT">On account</option>
          </select>
        </FilterField>
        <FilterField label="Ref / Invoice / Notes">
          <input
            type="text"
            value={referenceFilter}
            onChange={(e) => setReferenceFilter(e.target.value)}
            placeholder="UTR, SALE-..., notes"
            className="input-gold h-8 w-full px-2 text-xs"
          />
        </FilterField>
        <FilterRangeField
          label="Amount range (₹)"
          minValue={amountMin}
          maxValue={amountMax}
          onMinChange={setAmountMin}
          onMaxChange={setAmountMax}
        />
      </TableFiltersDrawer>

      <div className="overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex items-center justify-between border-b border-[var(--gs-border)] px-4 py-3">
          <h2 className="text-sm font-bold text-[var(--brown)]">Payments register</h2>
          <span className="rounded-full bg-[var(--cream-dark)] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
            Showing {filtered.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full text-left text-xs">
            <thead>
              <tr>
                <th className="px-3 py-2 font-semibold">Payment No. / Date</th>
                <th className="px-3 py-2 font-semibold">Type</th>
                <th className="px-3 py-2 font-semibold">Counterparty</th>
                <th className="px-3 py-2 font-semibold">Mode / Ref</th>
                <th className="px-3 py-2 font-semibold">Linked Invoice</th>
                <th className="px-3 py-2 text-right font-semibold">Amount</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--brown-light)]">
                    <Wallet className="mx-auto mb-2 h-8 w-8 opacity-30 text-[var(--gs-primary)]" />
                    <p className="font-medium text-[var(--brown)]">No payment transactions found</p>
                    <p className="mt-0.5 text-[11px]">Adjust filters or record a receipt / payment.</p>
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr
                    key={p.id}
                    className={`border-t border-[var(--gs-border)] transition-colors hover:bg-[var(--cream)]/60 ${
                      p.status === "CANCELLED" ? "opacity-60 bg-rose-500/5" : ""
                    }`}
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-mono font-bold text-[var(--gs-primary)]">{p.paymentNumber}</div>
                      <div className="text-[11px] text-[var(--brown-light)]">{formatDate(p.date)}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      {p.type === "PAYMENT_RECEIVED" ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                          <ArrowDownLeft className="h-3 w-3" />
                          RECEIVED
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                          <ArrowUpRight className="h-3 w-3" />
                          PAID
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[var(--text-primary)]">{p.partyName}</span>
                        {p.counterpartyId && (
                          <button
                            type="button"
                            onClick={() => handleOpenPartyLedger(p.counterpartyId)}
                            title="View Party Ledger & Outstanding"
                            className="cursor-pointer text-[var(--brown-light)] transition hover:text-[var(--gs-primary)]"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      {p.counterparty?.phone && (
                        <div className="font-mono text-[10px] text-[var(--brown-light)]">
                          {p.counterparty.phone}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded-md border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--brown)]">
                        {p.paymentMode}
                      </span>
                      {p.referenceNumber && (
                        <div className="mt-0.5 max-w-[120px] truncate font-mono text-[10px] text-[var(--brown-light)]">
                          Ref: {p.referenceNumber}
                        </div>
                      )}
                      {p.bankAccount && (
                        <div className="mt-0.5 text-[10px] text-[var(--brown-light)]">
                          {p.bankAccount.accountName}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {p.purchase ? (
                        <span className="font-mono text-[11px] text-amber-700">
                          Pur: {p.purchase.invoiceNumber}
                        </span>
                      ) : p.sale ? (
                        <span className="font-mono text-[11px] text-[var(--brown)]">
                          Sale: {p.sale.invoiceNumber}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[var(--brown-light)]">On Account</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div
                        className={`font-mono text-sm font-bold ${
                          p.type === "PAYMENT_RECEIVED" ? "text-[var(--brown)]" : "text-[var(--brown)]"
                        }`}
                      >
                        {formatCurrency(p.amount)}
                      </div>
                      {Number(p.writeOffAmount || 0) > 0 && (
                        <div className="font-mono text-[10px] font-semibold text-amber-800">
                          Write-off {formatCurrency(p.writeOffAmount!)}
                        </div>
                      )}
                      {Number(p.excessWriteOffAmount || 0) > 0 && (
                        <div className="font-mono text-[10px] font-semibold text-amber-800">
                          Excess write-off {formatCurrency(p.excessWriteOffAmount!)}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {p.status === "POSTED" ? (
                        <span className="rounded-full border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                          POSTED
                        </span>
                      ) : (
                        <div>
                          <span className="rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            REVERSED
                          </span>
                          {p.cancelReason && (
                            <div
                              className="mt-0.5 max-w-[120px] truncate text-[9px] text-rose-600/80"
                              title={p.cancelReason}
                            >
                              {p.cancelReason}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setAutoPrintSlip(false);
                            setSelectedSlip(p);
                          }}
                          title="Print Payment Slip"
                          className="rounded-lg p-1.5 text-[var(--brown-light)] hover:bg-[var(--cream-dark)] hover:text-[var(--brown)] transition cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        {p.status === "POSTED" && currentUser.role === "ADMIN" && p.paymentMode !== "CHEQUE" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => openEditVoucher(p)}
                            title="Edit voucher"
                            aria-label={`Edit voucher ${p.paymentNumber}`}
                            className="rounded-lg p-1.5 text-[var(--brown-light)] hover:bg-[var(--cream-dark)] hover:text-[var(--brown)] disabled:opacity-40"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <RecordAction action="view" label={`View payment ${p.paymentNumber}`} onClick={() => setViewPayment(p)} />
                        {p.status === "POSTED" && currentUser.role === "ADMIN" && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelModalItem(p);
                              setCancelReason("");
                              setCancelError(null);
                            }}
                            title="Delete and reverse payment"
                            aria-label={`Delete and reverse payment ${p.paymentNumber}`}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10 transition cursor-pointer"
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

      {viewPayment && (
        <RecordDetailsDialog
          title={`Payment ${viewPayment.paymentNumber}`}
          onClose={() => setViewPayment(null)}
          fields={[
            ["Date", shopDayKey(viewPayment.date)],
            ["Direction", viewPayment.type === "PAYMENT_RECEIVED" ? "Received" : "Paid"],
            ["Voucher type", (viewPayment.voucherKind || "PARTY").replaceAll("_", " ")],
            ["Party", viewPayment.partyName],
            ["Contact", viewPayment.counterparty?.phone],
            ["Amount", formatCurrency(viewPayment.amount)],
            ["Bill write-off", Number(viewPayment.writeOffAmount || 0) > 0 ? formatCurrency(viewPayment.writeOffAmount!) : null],
            ["Excess write-off", Number(viewPayment.excessWriteOffAmount || 0) > 0 ? formatCurrency(viewPayment.excessWriteOffAmount!) : null],
            ["Mode", viewPayment.paymentMode.replaceAll("_", " ")],
            ["Bank account", viewPayment.bankAccount && [viewPayment.bankAccount.accountName, viewPayment.bankAccount.bankName, viewPayment.bankAccount.accountReference].filter(Boolean).join(" · ")],
            ["Reference", viewPayment.referenceNumber],
            ["Linked invoice", viewPayment.purchase?.invoiceNumber || viewPayment.sale?.invoiceNumber],
            ["Expense category", viewPayment.expenseCategory],
            ["Expense subcategory", viewPayment.expenseSubcategory],
            ["Cash denominations", viewPayment.cashDenominations && typeof viewPayment.cashDenominations === "object"
              ? Object.entries(viewPayment.cashDenominations).filter(([, count]) => Number(count) > 0).map(([note, count]) => note === "coins" ? `Coins ₹${count}` : `₹${note} × ${count}`).join(", ")
              : viewPayment.cashDenominations],
            ["Notes", viewPayment.notes],
            ["Recorded by", viewPayment.createdBy?.name],
            ["Status", viewPayment.status],
            ["Reversed on", shopDayKey(viewPayment.cancelledAt)],
            ["Reversal reason", viewPayment.cancelReason],
          ]}
        />
      )}

      {/* ==================== CREATE PAYMENT MODAL ==================== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-voucher-title"
            className="flex max-h-[min(92vh,calc(100dvh-2rem))] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] shadow-2xl"
          >
            <div className="flex flex-shrink-0 items-center justify-between border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/25 px-6 py-4">
              <div className="flex items-center gap-2">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    formType === "PAYMENT_RECEIVED"
                      ? "bg-[var(--gs-primary)]/20 text-[var(--gs-primary)]"
                      : "bg-[var(--brown)]/15 text-[var(--brown)]"
                  }`}
                >
                  {formType === "PAYMENT_RECEIVED" ? (
                    <ArrowDownLeft className="w-4 h-4" />
                  ) : (
                    <ArrowUpRight className="w-4 h-4" />
                  )}
                </div>
                <h3 id="payment-voucher-title" className="font-bold text-base text-[var(--brown)]">
                  {editingPayment
                    ? `Edit ${editingPayment.paymentNumber}`
                    : voucherKind === VOUCHER_KIND.SHOP_EXPENSE
                    ? "Shop Expense Voucher"
                    : voucherKind === VOUCHER_KIND.CAPITAL_IN
                      ? "Capital Introduction"
                      : voucherKind === VOUCHER_KIND.CAPITAL_OUT
                        ? "Owner / Partner Drawing"
                        : formType === "PAYMENT_RECEIVED"
                          ? "Record Payment Received"
                          : "Record Payment Made"}
                </h3>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setShowCreateModal(false)}
                className="text-[var(--brown-light)] hover:text-[var(--brown)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {/* Direction — party vouchers only (no expense/capital kind tabs in modal) */}
            {voucherKind === VOUCHER_KIND.PARTY && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setFormType("PAYMENT_RECEIVED");
                    setCounterpartyId("");
                    setLinkedPurchaseId("");
                    setLinkedSaleId("");
                    setWriteOffAmount("");
                    setPartyPosition(null);
                  }}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    formType === "PAYMENT_RECEIVED"
                      ? "bg-[var(--gs-primary)] text-white"
                      : "text-[var(--brown-light)] hover:bg-[var(--cream-dark)] hover:text-[var(--brown)]"
                  }`}
                >
                  Money Received
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormType("PAYMENT_MADE");
                    setCounterpartyId("");
                    setLinkedPurchaseId("");
                    setLinkedSaleId("");
                    setWriteOffAmount("");
                    setPartyPosition(null);
                  }}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    formType === "PAYMENT_MADE"
                      ? "bg-[var(--brown)] text-white"
                      : "text-[var(--brown-light)] hover:bg-[var(--cream-dark)] hover:text-[var(--brown)]"
                  }`}
                >
                  Money Paid
                </button>
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              {voucherKind === VOUCHER_KIND.SHOP_EXPENSE && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="font-semibold text-[var(--brown)]">Category *</label>
                    <select
                      value={expenseCategory}
                      onChange={(e) => {
                        const slug = e.target.value;
                        setExpenseCategory(slug);
                        const preset = findShopExpensePreset(slug);
                        setExpenseSubcategory(
                          preset && "defaultSub" in preset ? preset.defaultSub || "" : "",
                        );
                      }}
                      className="input-gold w-full text-sm"
                      required
                    >
                      {SHOP_EXPENSE_PRESETS.map((p) => (
                        <option key={p.slug} value={p.slug}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-[var(--brown)]">Subcategory</label>
                    {expensePreset && "subs" in expensePreset && expensePreset.subs ? (
                      <select
                        value={expenseSubcategory}
                        onChange={(e) => setExpenseSubcategory(e.target.value)}
                        className="input-gold w-full text-sm"
                      >
                        {editingPayment && expenseSubcategory &&
                          !expensePreset.subs.some((subcategory) => subcategory === expenseSubcategory) && (
                            <option value={expenseSubcategory}>{expenseSubcategory}</option>
                          )}
                        {expensePreset.subs.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={expenseSubcategory}
                        onChange={(e) => setExpenseSubcategory(e.target.value)}
                        className="input-gold w-full text-sm"
                        placeholder="Optional detail"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Counterparty Selection */}
              {voucherKind === VOUCHER_KIND.PARTY && (
              <div className="space-y-1">
                <PartyCustomerSelectRow
                  customers={paymentCustomers}
                  parties={paymentVendors}
                  value={counterpartyId}
                  onChange={(id) => {
                    setCounterpartyId(id);
                    setLinkedPurchaseId("");
                    setLinkedSaleId("");
                    setWriteOffAmount("");
                  }}
                  required
                  returnTo="/payments"
                  customerLabel="Customer"
                  partyLabel="Vendor"
                  fieldClassName="input-gold w-full text-sm"
                  labelClassName="font-semibold text-[var(--brown)]"
                />
                {counterpartyId && (
                  <p className="text-[11px] text-[var(--brown-light)]">
                    {partyPosition?.phone ? `Contact ${partyPosition.phone}. ` : ""}
                    {partyPosition
                      ? `Outstanding ${formatCurrency(partyPosition.net)} (${partyPosition.label}). This is one rupee figure. Cash and bank are not separated.`
                      : "Loading the existing party outstanding..."}
                    {partyPosition && Number(partyPosition.storeCredit || 0) > 0
                      ? ` · Store credit: ${formatCurrency(partyPosition.storeCredit!)}`
                      : ""}
                    {partyPosition && Number(partyPosition.vendorCredit || 0) > 0
                      ? ` · Vendor credit: ${formatCurrency(partyPosition.vendorCredit!)}`
                      : ""}
                  </p>
                )}
              </div>
              )}
              {(voucherKind === VOUCHER_KIND.CAPITAL_IN || voucherKind === VOUCHER_KIND.CAPITAL_OUT) && (
              <div className="space-y-1">
                <label className="font-semibold text-[var(--brown)]">Owner / Partner *</label>
                <select
                  value={counterpartyId}
                  onChange={(e) => {
                    setCounterpartyId(e.target.value);
                    setLinkedPurchaseId("");
                    setLinkedSaleId("");
                  }}
                  className="input-gold w-full text-sm"
                  required
                >
                  <option value="">-- Select --</option>
                  {editingPayment?.counterpartyId &&
                    !availableCounterparties.some((party) => party.id === editingPayment.counterpartyId) && (
                      <option value={editingPayment.counterpartyId}>{editingPayment.partyName}</option>
                    )}
                  {availableCounterparties.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatPartyLabel(c)} {c.phone ? `(${c.phone})` : ""}
                    </option>
                  ))}
                </select>
                {availableCounterparties.length === 0 && (
                  <p className="text-[11px] text-[var(--brown-light)]">
                    No Owner/Partner parties yet. Add one under Parties with role Owner or Partner.
                  </p>
                )}
              </div>
              )}

              {/* Amount & Date */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-[var(--brown)]">Amount (INR) *</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 z-10 -translate-y-1/2 text-sm font-bold text-[var(--gs-primary)]">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="1"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="input-gold w-full pl-8 font-mono text-sm font-bold"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[var(--brown)]">Payment Date *</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="input-gold w-full text-sm"
                    required
                  />
                </div>
              </div>

              {/* Payment Mode & Reference */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-[var(--brown)]">Payment Mode *</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => { setPaymentMode(e.target.value as any); setBankAccountId(""); }}
                    className="input-gold w-full text-sm"
                  >
                    <option value="CASH">Cash at Counter</option>
                    <option value="BANK_TRANSFER">Bank Transfer (NEFT/RTGS)</option>
                    <option value="UPI">UPI / Online QR</option>
                    <option value="RTGS_NEFT">RTGS / NEFT</option>
                    <option value="OTHER">Other</option>
                  </select>
                  {paymentMode === "OTHER" && <p className="text-[10px] text-[var(--brown-light)]">External/unallocated: does not change a bank balance.</p>}
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[var(--brown)]">
                    Reference / UTR
                  </label>
                  <input
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    className="input-gold w-full text-sm"
                  />
                </div>
              </div>

              {["BANK_TRANSFER", "UPI", "RTGS_NEFT"].includes(paymentMode) && (
                <div className="space-y-1">
                  <label className="font-semibold text-[var(--brown)]">Bank account *</label>
                  <select
                    value={bankAccountId}
                    onChange={(e) => setBankAccountId(e.target.value)}
                    className="input-gold w-full text-sm"
                  >
                    <option value="">-- Select account --</option>
                    {editingPayment?.bankAccountId &&
                      !bankAccounts.some((account) => account.id === editingPayment.bankAccountId) && (
                        <option value={editingPayment.bankAccountId}>
                          {editingPayment.bankAccount?.accountName || "Previous bank account"}
                        </option>
                      )}
                    {bankAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.accountName} · {account.bankName} ({account.accountReference})
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-[var(--brown-light)]">
                    Transfer, UPI and RTGS/NEFT use the selected account.
                  </p>
                </div>
              )}

              {/* Cash Denominations */}
              {paymentMode === "CASH" && (
                <div className="space-y-2 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--gs-primary)]">
                      <Coins className="w-4 h-4" />
                      Physical Cash Denomination Counter
                    </span>
                    <span className="font-mono text-[11px] text-[var(--brown)]">
                      Denom Sum:{" "}
                      <strong
                        className={
                          cashDiff === 0 && calculatedCashTotal > 0
                            ? "text-[var(--gs-primary)]"
                            : "text-[var(--brown)]"
                        }
                      >
                        ₹{calculatedCashTotal.toLocaleString("en-IN")}
                      </strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-1 text-center sm:grid-cols-7">
                    {[
                      { note: 500, label: "₹500" },
                      { note: 200, label: "₹200" },
                      { note: 100, label: "₹100" },
                      { note: 50, label: "₹50" },
                      { note: 20, label: "₹20" },
                      { note: 10, label: "₹10" },
                      { note: "coins", label: "Coins ₹" },
                    ].map((item) => (
                      <div key={item.note} className="space-y-1">
                        <span className="font-mono text-[10px] text-[var(--brown-light)]">{item.label}</span>
                        <input
                          type="number"
                          min="0"
                          value={denoms[item.note] || ""}
                          onChange={(e) =>
                            setDenoms({
                              ...denoms,
                              [item.note]: parseInt(e.target.value) || 0,
                            })
                          }
                          className="input-gold w-full py-1 text-center font-mono text-xs font-bold"
                        />
                      </div>
                    ))}
                  </div>

                  {amountNum > 0 && calculatedCashTotal > 0 && cashDiff !== 0 && (
                    <div className="flex items-center gap-1 pt-1 text-[11px] text-red-600">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Difference: ₹{Math.abs(cashDiff).toLocaleString("en-IN")}{" "}
                      {cashDiff > 0 ? "short" : "excess"} of payment amount.
                    </div>
                  )}
                  {calculatedCashTotal === 0 && (
                    <p className="text-[10px] text-[var(--brown-light)]">
                      Optional. When entered, the cash count must match the voucher amount.
                    </p>
                  )}
                </div>
              )}

              {/* Optional Linked Invoice */}
              <div className="space-y-1">
                <label className="font-semibold text-[var(--brown)]">
                  Optional: Link to Invoice ({formType === "PAYMENT_RECEIVED" ? "Sale" : "Purchase"})
                </label>
                {voucherKind !== VOUCHER_KIND.PARTY ? (
                  <p className="text-[11px] text-[var(--brown-light)]">
                    Expense and capital vouchers are not linked to purchase/sale invoices.
                  </p>
                ) : formType === "PAYMENT_RECEIVED" ? (
                  <select
                    value={linkedSaleId}
                    onChange={(e) => {
                      setLinkedSaleId(e.target.value);
                      setWriteOffAmount("");
                    }}
                    className="input-gold w-full text-sm"
                  >
                    <option value="">-- None / On Account --</option>
                    {editingPayment?.sale && linkedSaleId === editingPayment.sale.id &&
                      !availableSales.some((sale) => sale.id === linkedSaleId) && (
                        <option value={linkedSaleId}>{editingPayment.sale.invoiceNumber}</option>
                      )}
                    {availableSales.map((s) => {
                      const due = Decimal.max(
                        0,
                        new Decimal(s.totalAmount || 0).minus(s.amountPaid || 0),
                      ).toFixed(2);
                      return (
                        <option key={s.id} value={s.id}>
                          {s.invoiceNumber} · Total {formatCurrency(s.totalAmount)} · Due {formatCurrency(due)}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <select
                    value={linkedPurchaseId}
                    onChange={(e) => {
                      setLinkedPurchaseId(e.target.value);
                      setWriteOffAmount("");
                    }}
                    className="input-gold w-full text-sm"
                  >
                    <option value="">-- None / On Account --</option>
                    {editingPayment?.purchase && linkedPurchaseId === editingPayment.purchase.id &&
                      !availablePurchases.some((purchase) => purchase.id === linkedPurchaseId) && (
                        <option value={linkedPurchaseId}>{editingPayment.purchase.invoiceNumber}</option>
                      )}
                    {availablePurchases.map((p) => {
                      const due = Decimal.max(
                        0,
                        new Decimal(p.totalAmount || 0).minus(p.amountPaid || 0),
                      ).toFixed(2);
                      return (
                        <option key={p.id} value={p.id}>
                          {p.invoiceNumber} · Total {formatCurrency(p.totalAmount)} · Due {formatCurrency(due)}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              {billSummary && (
                <div className="space-y-2 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)]/65 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[var(--brown)]">
                      Bill {billSummary.invoiceNumber} · Total {formatCurrency(billSummary.total.toFixed(2))}
                    </span>
                    <span className="font-mono text-[var(--brown-light)]">
                      Prior settled: {formatCurrency(billSummary.alreadySettled.toFixed(2))} · Due before voucher: {formatCurrency(billSummary.remainingBefore.toFixed(2))}
                    </span>
                  </div>

                  {(billSummary.shortfall.gt(0) ||
                    billSummary.rawExcessAmt.gt(0) ||
                    billSummary.parsedWo.gt(0)) && (
                    <div className="space-y-1.5 rounded-lg border border-[#e8c990] bg-[#fdf8f0] p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="block text-[11px] font-bold text-[var(--brown)]">
                            {billSummary.isExcess
                              ? `Write-off excess (avoid ${formType === "PAYMENT_RECEIVED" ? "Store Credit" : "Vendor Credit"})`
                              : `Bill-wise Write-off (close remaining ${formatCurrency(billSummary.shortfall.toFixed(2))})`}
                          </span>
                          <span className="block text-[10px] text-[var(--text-muted)]">
                            {billSummary.isExcess
                              ? `Leave 0 to credit ₹${billSummary.rawExcessAmt.toFixed(2)} to ${formType === "PAYMENT_RECEIVED" ? "Store Credit" : "Vendor Credit"}; enter up to ₹${billSummary.rawExcessAmt.toFixed(2)} to write it off instead.`
                              : `Closes this bill without keeping ₹${billSummary.shortfall.toFixed(2)} in party balance or credit.`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-[var(--brown)]">₹</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={billSummary.maxWriteOff.lte(0)}
                            value={writeOffAmount}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === "" || raw === ".") {
                                setWriteOffAmount(raw);
                                return;
                              }
                              try {
                                const val = new Decimal(raw);
                                if (!val.isFinite() || val.lt(0)) return;
                                setWriteOffAmount(
                                  val.gt(billSummary.maxWriteOff)
                                    ? billSummary.maxWriteOff.toFixed(2)
                                    : raw,
                                );
                              } catch {
                                /* ignore partial numeric */
                              }
                            }}
                            placeholder="0.00"
                            className="input-gold h-7 w-24 text-right font-mono text-xs"
                          />
                          {((billSummary.isExcess && billSummary.excessCredit.gt(0)) ||
                            (!billSummary.isExcess && billSummary.remainingAfter.gt(0))) && (
                            <button
                              type="button"
                              onClick={() => setWriteOffAmount(billSummary.maxWriteOff.toFixed(2))}
                              className="rounded border border-[#d6b372] bg-white px-2 py-1 text-[10px] font-bold text-[#8b4513] hover:bg-[#f7ebd4] cursor-pointer"
                            >
                              Write off {formatCurrency(billSummary.maxWriteOff.toFixed(2))}
                            </button>
                          )}
                          {billSummary.appliedTotalWo.gt(0) && (
                            <button
                              type="button"
                              onClick={() => setWriteOffAmount("")}
                              className="rounded border border-[var(--gs-border)] px-1.5 py-1 text-[10px] font-semibold text-[var(--brown)] hover:bg-white cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                      {!billSummary.isExcess && (
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-[var(--brown-light)]">
                            Remaining on bill after voucher
                          </span>
                          <span className={`font-mono ${billSummary.remainingAfter.lte(0) ? "text-emerald-700" : "text-amber-800"}`}>
                            {billSummary.remainingAfter.lte(0)
                              ? "₹0.00 · Bill Closed"
                              : formatCurrency(billSummary.remainingAfter.toFixed(2))}
                          </span>
                        </div>
                      )}
                      {billSummary.appliedExcessWo.gt(0) && (
                        <div className="flex items-center justify-between rounded bg-amber-100/70 px-2 py-1 text-[11px] font-bold text-amber-900">
                          <span>Excess written off (not credited)</span>
                          <span className="font-mono">{formatCurrency(billSummary.appliedExcessWo.toFixed(2))}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {billSummary.excessCredit.gt(0) && (
                    <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800">
                      <span>
                        Overpayment → {formType === "PAYMENT_RECEIVED" ? "Store Credit" : "Vendor Credit"}
                      </span>
                      <span className="font-mono">+{formatCurrency(billSummary.excessCredit.toFixed(2))}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Notes */}
              <div className="space-y-1">
                <label className="font-semibold text-[var(--brown)]">Remarks / Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input-gold w-full text-sm"
                />
              </div>

              {editingPayment && (
                <div className="space-y-1">
                  <label htmlFor="payment-edit-reason" className="font-semibold text-[var(--brown)]">
                    Reason for edit *
                  </label>
                  <input
                    id="payment-edit-reason"
                    type="text"
                    required
                    minLength={3}
                    maxLength={180}
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    className="input-gold w-full text-sm"
                  />
                  <p className="text-[11px] text-[var(--brown-light)]">
                    The same voucher stays posted. Amount, date, party, direction, mode, and invoice update the posting on this number.
                  </p>
                </div>
              )}
              {/* Submit Buttons */}
              {createError && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {createError}
                </p>
              )}
              <div className="flex items-center justify-end gap-3 border-t border-[var(--gs-border)] pt-3">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] px-4 py-2 font-semibold text-[var(--brown)] hover:bg-[var(--cream-dark)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2 font-bold text-white ${
                    formType === "PAYMENT_RECEIVED"
                      ? "btn-gold"
                      : "bg-[var(--brown)] hover:opacity-90"
                  }`}
                >
                  {isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>{editingPayment ? "Save Changes" : voucherKind === VOUCHER_KIND.SHOP_EXPENSE ? "Post Expense" : "Post Payment"}</span>
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PARTY OUTSTANDING / LEDGER MODAL ==================== */}
      {(partyLedger || loadingLedger) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
          <div className="flex max-h-[min(92vh,calc(100dvh-2rem))] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] shadow-2xl">
            <div className="flex flex-shrink-0 items-center justify-between border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/25 px-6 py-4">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-[var(--brown)]">
                  <Building className="h-4 w-4 text-[var(--gs-primary)]" />
                  <span>Party Outstanding & Ledger Statement</span>
                </h3>
                {partyLedger && (
                  <p className="mt-0.5 text-xs text-[var(--brown-light)]">
                    {partyLedger.counterparty.name} [{partyLedger.counterparty.type}]
                  </p>
                )}
              </div>
              <button
                onClick={() => setPartyLedger(null)}
                className="text-[var(--brown-light)] hover:text-[var(--brown)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">

            {loadingLedger ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--brown-light)]">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--gs-primary)]" />
                <span>Computing live outstanding balance...</span>
              </div>
            ) : partyLedger ? (
              <div className="space-y-5 text-xs">
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-3.5">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--brown-light)]">
                      Total Purchases
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[var(--brown)]">
                      {formatCurrency(partyLedger.totalPurchasesAmount.toString())}
                    </div>
                    <div className="mt-1 text-[10px] text-[var(--brown-light)]">
                      Paid: {formatCurrency(partyLedger.totalPaymentsMade.toString())}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-3.5">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--brown-light)]">
                      Total Sales
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[var(--gs-primary)]">
                      {formatCurrency(partyLedger.totalSalesAmount.toString())}
                    </div>
                    <div className="mt-1 text-[10px] text-[var(--brown-light)]">
                      Received: {formatCurrency(partyLedger.totalPaymentsReceived.toString())}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/10 p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--brown)]">
                      Net Outstanding
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[var(--brown)]">
                      {formatCurrency(partyLedger.netOutstanding.toString())}
                    </div>
                    <div className="mt-1 text-[10px] text-[var(--brown-light)]">
                      {partyLedger.netOutstanding >= 0 ? "Receivable from Party" : "Payable to Party"}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[var(--brown)]">
                    Transaction History & Payments
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-[var(--gs-border)]">
                    <table className="w-full min-w-[52rem] text-left text-xs">
                      <thead className="bg-[var(--cream-dark)] text-[10px] uppercase text-[var(--brown)]">
                        <tr>
                          <th className="px-3 py-2.5">Date</th>
                          <th className="px-3 py-2.5">Type</th>
                          <th className="px-3 py-2.5">Reference</th>
                          <th className="px-3 py-2.5">Metal</th>
                          <th className="px-3 py-2.5 text-right">Weight</th>
                          <th className="px-3 py-2.5 text-right">Rate/g</th>
                          <th className="px-3 py-2.5">Mode</th>
                          <th className="px-3 py-2.5 text-right">Cash</th>
                          <th className="px-3 py-2.5 text-right">Bank</th>
                          <th className="px-3 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--gs-border)]">
                        {partyLedger.recentTransactions.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="py-6 text-center text-[var(--brown-light)]">
                              No history recorded yet for this party.
                            </td>
                          </tr>
                        ) : (
                          partyLedger.recentTransactions.map((tx: any, idx: number) => (
                            <tr key={`${tx.id}-${idx}`} className="hover:bg-[var(--cream)]/60">
                              <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--brown-light)]">
                                {formatDate(tx.date)}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    tx.type === "SALE" || tx.type === "PAYMENT_RECEIVED"
                                      ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                                      : "bg-[var(--cream-dark)] text-[var(--brown)]"
                                  }`}
                                >
                                  {tx.typeLabel || tx.type}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--gs-primary)]">{tx.reference}</td>
                              <td className="whitespace-nowrap px-3 py-2 text-[var(--brown)]">{tx.metal || "—"}</td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--brown)]">
                                {tx.weightGrams ? formatGrams(tx.weightGrams) : "—"}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--brown)]">
                                {tx.ratePerGram && Number(tx.ratePerGram) > 0 ? formatCurrency(tx.ratePerGram) : "—"}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-[var(--brown)]">{tx.mode || "—"}</td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--brown)]">
                                {tx.cashAmount ? formatCurrency(tx.cashAmount) : "—"}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--brown)]">
                                {tx.bankAmount ? formatCurrency(tx.bankAmount) : "—"}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold text-[var(--brown)]">
                                {formatCurrency(tx.amount.toString())}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : null}
            </div>
          </div>
        </div>
      )}

      {/* ==================== CANCELLATION / REVERSAL MODAL ==================== */}
      {cancelModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-red-500/30 bg-[var(--bg-card)] p-6">
            <div className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" />
              <h3 className="text-base font-bold text-[var(--brown)]">Delete and reverse payment</h3>
            </div>

            <p className="text-xs leading-relaxed text-[var(--brown-light)]">
              Deleting <strong>{cancelModalItem.paymentNumber}</strong> ({formatCurrency(cancelModalItem.amount)})
              reverses its ledger effects and records the cancellation in the audit trail.
            </p>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--brown)]">
                Reason for Reversal *
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="input-gold w-full text-xs"
                required
              />
            </div>

            {cancelError && <p role="alert" className="text-xs text-red-600">{cancelError}</p>}
            <div className="flex items-center justify-end gap-3 border-t border-[var(--gs-border)] pt-2">
              <button
                type="button"
                onClick={() => setCancelModalItem(null)}
                className="rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] px-3.5 py-1.5 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream-dark)]"
              >
                Back
              </button>
              <button
                type="button"
                disabled={!cancelReason.trim() || isPending}
                onClick={handleCancelPayment}
                className="px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete and reverse</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gold Shop A4 TaxInvoice payment voucher (exact template + size) */}
      {selectedSlip && (
        <PaymentVoucherSlipDialog
          open
          vouchers={[
            (() => {
              const linkedSale =
                (selectedSlip.linkedSaleId &&
                  sales.find((s) => s.id === selectedSlip.linkedSaleId)) ||
                null;
              const linkedPurchase =
                (selectedSlip.linkedPurchaseId &&
                  purchases.find((p) => p.id === selectedSlip.linkedPurchaseId)) ||
                null;
              const invoiceTotal =
                selectedSlip.sale?.totalAmount ||
                selectedSlip.purchase?.totalAmount ||
                linkedSale?.totalAmount ||
                linkedPurchase?.totalAmount ||
                null;
              const amountPaid =
                linkedSale?.amountPaid || linkedPurchase?.amountPaid || null;
              const settlement =
                invoiceTotal != null
                  ? invoicePrintSettlement({
                      invoiceTotal,
                      amountPaid: amountPaid ?? selectedSlip.amount,
                    })
                  : null;
              const fromCreate = selectedSlip as PaymentItem & {
                invoiceTotalAmount?: string;
                invoiceAmountPaid?: string;
                invoiceBalanceDue?: string;
              };
              return {
                ...selectedSlip,
                metalWeightGrams:
                  selectedSlip.sale?.weightGrams ||
                  selectedSlip.purchase?.weightGrams ||
                  linkedSale?.weightGrams ||
                  linkedPurchase?.weightGrams ||
                  null,
                invoiceTotalAmount:
                  fromCreate.invoiceTotalAmount ?? settlement?.invoiceTotalAmount ?? null,
                invoiceAmountPaid:
                  fromCreate.invoiceAmountPaid ?? settlement?.invoiceAmountPaid ?? null,
                invoiceBalanceDue:
                  fromCreate.invoiceBalanceDue ?? settlement?.invoiceBalanceDue ?? null,
              };
            })(),
          ]}
          autoPrint={autoPrintSlip}
          onClose={() => {
            setSelectedSlip(null);
            setAutoPrintSlip(false);
          }}
        />
      )}
    </div>
  );
}
