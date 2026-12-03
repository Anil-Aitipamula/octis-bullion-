import Decimal from "decimal.js";
import {
  paymentModeFromSplit,
  paymentStatusFromAmounts,
  type InvoicePaymentStatus,
} from "@/shared/utils/invoice-settlement";

/** Parse money input; blank / invalid → 0. */
export function parseMoneyInput(value: string | number | null | undefined): Decimal {
  if (value == null || value === "") return new Decimal(0);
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
  /** cash + bank (this installment) */
  amountPaid: Decimal;
  /** Prior vouchers already posted against the invoice */
  alreadyPaid: Decimal;
  /** alreadyPaid + this installment */
  totalPaid: Decimal;
  invoiceTotal: Decimal;
  /** Remaining after this installment (never negative for display) */
  balanceDue: Decimal;
  paymentStatus: InvoicePaymentStatus;
  /** CASH | BANK_TRANSFER | OTHER (split) */
  paymentMode: "CASH" | "BANK_TRANSFER" | "OTHER";
  /** Human labels for UI */
  statusLabel: string;
  modeLabel: string;
};

/**
 * Gold Shop POS–style cash/bank settlement.
 * Status is derived from amounts — no payment dropdown:
 *   0 paid → PENDING · less than total → PARTIAL · covers total → PAID
 */
export function calculateCashBankSettlement(opts: {
  invoiceTotal: string | number | Decimal;
  cashAmount?: string | number | null;
  bankAmount?: string | number | null;
  /** Already posted against the invoice (edit / follow-up pay) */
  alreadyPaid?: string | number | Decimal | null;
}): CashBankSettlement {
  const invoiceTotal = new Decimal(opts.invoiceTotal || 0).toDecimalPlaces(2);
  const cash = parseMoneyInput(opts.cashAmount).toDecimalPlaces(2);
  const bank = parseMoneyInput(opts.bankAmount).toDecimalPlaces(2);
  const amountPaid = cash.plus(bank).toDecimalPlaces(2);
  const alreadyPaid = new Decimal(opts.alreadyPaid || 0).toDecimalPlaces(2);
  const totalPaid = alreadyPaid.plus(amountPaid).toDecimalPlaces(2);
  const balanceDue = Decimal.max(invoiceTotal.minus(totalPaid), 0).toDecimalPlaces(2);
  const paymentStatus = paymentStatusFromAmounts(invoiceTotal, totalPaid);
  const paymentMode = paymentModeFromSplit(cash, bank);

  return {
    cash,
    bank,
    amountPaid,
    alreadyPaid,
    totalPaid,
    invoiceTotal,
    balanceDue,
    paymentStatus,
    paymentMode,
    statusLabel:
      paymentStatus === "PAID"
        ? "Fully paid"
        : paymentStatus === "PARTIAL"
          ? "Partial payment"
          : "Pending",
    modeLabel:
      paymentMode === "OTHER" ? "Cash + Bank" : paymentMode === "BANK_TRANSFER" ? "Bank" : cash.gt(0) ? "Cash" : "—",
  };
}

/**
 * Validate an installment before posting vouchers.
 * Allows 0 (pending). Rejects negative and overpay beyond invoice total.
 */
export function validateCashBankSettlement(opts: {
  invoiceTotal: Decimal | string | number;
  cashAmount?: string | number | null;
  bankAmount?: string | number | null;
  alreadyPaid?: string | number | Decimal | null;
}): CashBankSettlement {
  const settlement = calculateCashBankSettlement(opts);
  if (settlement.cash.lt(0) || settlement.bank.lt(0)) {
    throw new Error("Cash and bank amounts cannot be negative.");
  }
  const maxThis = Decimal.max(
    settlement.invoiceTotal.minus(settlement.alreadyPaid),
    0,
  ).toDecimalPlaces(2);
  if (settlement.amountPaid.gt(maxThis.plus(0.009))) {
    throw new Error(
      `Cash + bank (₹${settlement.amountPaid.toFixed(2)}) cannot exceed balance due (₹${maxThis.toFixed(2)}).`,
    );
  }
  return settlement;
}
