import Decimal from "decimal.js";
import {
  paymentModeFromSplit,
  paymentStatusFromAmounts,
  type InvoicePaymentStatus,
} from "@/shared/utils/invoice-settlement";

/** Parse money input; blank / invalid → 0. */
export function parseMoneyInput(value: string | number | Decimal | null | undefined): Decimal {
  if (value == null || value === "") return new Decimal(0);
  if (value instanceof Decimal) {
    return value.isFinite() && value.gte(0) ? value : new Decimal(0);
  }
  const raw = String(value).trim();
  if (raw === "" || raw === "-" || raw === "." || raw === "-.") return new Decimal(0);
  try {
    const n = new Decimal(raw);
    return n.isFinite() && n.gte(0) ? n : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

export type CashBankSettlement = {
  cash: Decimal;
  bank: Decimal;
  /** Store credit / vendor credit applied in this settlement */
  creditUsed: Decimal;
  /** cash + bank (this installment) */
  amountPaid: Decimal;
  /** Portion of cash + bank applied against remaining invoice due */
  appliedToInvoice: Decimal;
  /** Overpayment beyond remaining invoice due → credited to party store/vendor credit */
  excessCredit: Decimal;
  /** Prior vouchers + prior credit already applied against the invoice */
  alreadyPaid: Decimal;
  /** alreadyPaid + creditUsed + amountPaid */
  totalPaid: Decimal;
  invoiceTotal: Decimal;
  /** Remaining after this installment + creditUsed (never negative for display) */
  balanceDue: Decimal;
  paymentStatus: InvoicePaymentStatus;
  /** CASH | BANK_TRANSFER | OTHER (split) */
  paymentMode: "CASH" | "BANK_TRANSFER" | "OTHER";
  /** Human labels for UI */
  statusLabel: string;
  modeLabel: string;
};

/**
 * Gold Shop POS–style cash/bank + store-credit settlement.
 * Status is derived from amounts — no payment dropdown:
 *   0 paid → PENDING · less than total → PARTIAL · covers total → PAID
 * Payments exceeding remaining balance due flow into party store/vendor credit.
 */
export function calculateCashBankSettlement(opts: {
  invoiceTotal: string | number | Decimal;
  cashAmount?: string | number | null;
  bankAmount?: string | number | null;
  creditUsed?: string | number | Decimal | null;
  /** Already posted/applied against the invoice (edit / follow-up pay) */
  alreadyPaid?: string | number | Decimal | null;
}): CashBankSettlement {
  const invoiceTotal = new Decimal(opts.invoiceTotal || 0).toDecimalPlaces(2);
  const cash = parseMoneyInput(opts.cashAmount).toDecimalPlaces(2);
  const bank = parseMoneyInput(opts.bankAmount).toDecimalPlaces(2);
  const creditUsed = parseMoneyInput(opts.creditUsed).toDecimalPlaces(2);
  const amountPaid = cash.plus(bank).toDecimalPlaces(2);
  const alreadyPaid = new Decimal(opts.alreadyPaid || 0).toDecimalPlaces(2);

  const remainingBeforeCredit = Decimal.max(invoiceTotal.minus(alreadyPaid), 0).toDecimalPlaces(2);
  const effectiveCredit = Decimal.min(creditUsed, remainingBeforeCredit).toDecimalPlaces(2);
  const remainingBeforeCashBank = Decimal.max(remainingBeforeCredit.minus(effectiveCredit), 0).toDecimalPlaces(2);

  const appliedToInvoice = Decimal.min(amountPaid, remainingBeforeCashBank).toDecimalPlaces(2);
  const rawExcess = amountPaid.minus(remainingBeforeCashBank).toDecimalPlaces(2);
  const excessCredit = rawExcess.gt(0.009) ? rawExcess : new Decimal(0);

  const totalPaid = alreadyPaid.plus(creditUsed).plus(amountPaid).toDecimalPlaces(2);
  const balanceDue = Decimal.max(invoiceTotal.minus(alreadyPaid).minus(effectiveCredit).minus(amountPaid), 0).toDecimalPlaces(2);
  const paymentStatus = paymentStatusFromAmounts(invoiceTotal, totalPaid);
  const paymentMode = paymentModeFromSplit(cash, bank);

  return {
    cash,
    bank,
    creditUsed,
    amountPaid,
    appliedToInvoice,
    excessCredit,
    alreadyPaid,
    totalPaid,
    invoiceTotal,
    balanceDue,
    paymentStatus,
    paymentMode,
    statusLabel:
      excessCredit.gt(0)
        ? "Paid + Credit"
        : paymentStatus === "PAID"
          ? "Fully paid"
          : paymentStatus === "PARTIAL"
            ? "Partial payment"
            : "Pending",
    modeLabel:
      paymentMode === "OTHER"
        ? "Cash + Bank"
        : paymentMode === "BANK_TRANSFER"
          ? "Bank"
          : cash.gt(0)
            ? "Cash"
            : creditUsed.gt(0)
              ? "Credit"
              : "—",
  };
}

/**
 * Validate an installment before posting vouchers.
 * Allows 0 (pending) and allows overpay beyond invoice total (excess → store/vendor credit).
 * Rejects negative values and creditUsed exceeding remaining invoice due.
 */
export function validateCashBankSettlement(opts: {
  invoiceTotal: Decimal | string | number;
  cashAmount?: string | number | null;
  bankAmount?: string | number | null;
  creditUsed?: string | number | Decimal | null;
  alreadyPaid?: string | number | Decimal | null;
}): CashBankSettlement {
  const settlement = calculateCashBankSettlement(opts);
  if (settlement.cash.lt(0) || settlement.bank.lt(0) || settlement.creditUsed.lt(0)) {
    throw new Error("Cash, bank, and credit amounts cannot be negative.");
  }
  const remainingBeforeCredit = Decimal.max(
    settlement.invoiceTotal.minus(settlement.alreadyPaid),
    0,
  ).toDecimalPlaces(2);
  if (settlement.creditUsed.gt(remainingBeforeCredit.plus(0.009))) {
    throw new Error(
      `Applied credit (₹${settlement.creditUsed.toFixed(2)}) cannot exceed remaining balance due (₹${remainingBeforeCredit.toFixed(2)}).`,
    );
  }
  return settlement;
}
