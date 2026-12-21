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

export function appliedSettlementAfterPriceEdit(
  invoiceTotal: Decimal.Value,
  previous: {
    amountPaid?: string | number | null;
    creditUsed?: string | number | null;
    excessCredit?: string | number | null;
    excessWaived?: string | number | null;
  },
): string {
  const total = new Decimal(invoiceTotal);
  const credit = new Decimal(previous.creditUsed || 0);
  const rawAndWriteOff = new Decimal(previous.amountPaid || 0)
    .plus(previous.excessCredit || 0).plus(previous.excessWaived || 0).minus(credit);
  return Decimal.max(0, Decimal.min(total, rawAndWriteOff.plus(Decimal.min(total, credit)))).toFixed(2);
}

export type CashBankSettlement = {
  cash: Decimal;
  bank: Decimal;
  /** Store credit / vendor credit applied in this settlement */
  creditUsed: Decimal;
  /** Non-cash invoice write-off / round-off waiving remaining balance */
  writeOff: Decimal;
  /** cash + bank (this installment) */
  amountPaid: Decimal;
  /** Portion of cash + bank applied against remaining invoice due */
  appliedToInvoice: Decimal;
  /** Remaining invoice balance before write-off (helpful for 1-click "Waive due") */
  remainingBeforeWriteOff: Decimal;
  /** Raw overpayment beyond remaining invoice due before any excess write-off */
  rawExcess: Decimal;
  /** Maximum amount allowed in Write-off box (remaining due OR overpayment excess) */
  maxWriteOff: Decimal;
  /** Total write-off applied across either shortfall or overpayment excess */
  appliedWriteOff: Decimal;
  /** Overpayment beyond remaining invoice due → credited to party store/vendor credit (0 if waived) */
  excessCredit: Decimal;
  /** Overpayment beyond remaining invoice due that was waived instead of credited */
  excessWaived: Decimal;
  /** Prior vouchers + prior credit + prior write-off already applied against the invoice */
  alreadyPaid: Decimal;
  /** alreadyPaid + creditUsed + amountPaid + writeOff */
  totalPaid: Decimal;
  invoiceTotal: Decimal;
  /** Remaining after this installment + creditUsed + writeOff (never negative for display) */
  balanceDue: Decimal;
  paymentStatus: InvoicePaymentStatus;
  /** CASH | BANK_TRANSFER | OTHER (split) */
  paymentMode: "CASH" | "BANK_TRANSFER" | "OTHER";
  /** Human labels for UI */
  statusLabel: string;
  modeLabel: string;
};

/**
 * Gold Shop POS–style cash/bank + store-credit + write-off settlement.
 * Status is derived from amounts — no payment dropdown:
 *   0 paid → PENDING · less than total → PARTIAL · covers total → PAID
 * Payments exceeding remaining balance due flow into party store/vendor credit unless waived.
 */
export function calculateCashBankSettlement(opts: {
  invoiceTotal: string | number | Decimal;
  cashAmount?: string | number | null;
  bankAmount?: string | number | null;
  creditUsed?: string | number | Decimal | null;
  writeOffAmount?: string | number | Decimal | null;
  waiveExcess?: boolean;
  /** Already posted/applied against the invoice (edit / follow-up pay) */
  alreadyPaid?: string | number | Decimal | null;
}): CashBankSettlement {
  const invoiceTotal = new Decimal(opts.invoiceTotal || 0).toDecimalPlaces(2);
  const cash = parseMoneyInput(opts.cashAmount).toDecimalPlaces(2);
  const bank = parseMoneyInput(opts.bankAmount).toDecimalPlaces(2);
  const creditUsed = parseMoneyInput(opts.creditUsed).toDecimalPlaces(2);
  const rawWriteOff = parseMoneyInput(opts.writeOffAmount).toDecimalPlaces(2);
  const amountPaid = cash.plus(bank).toDecimalPlaces(2);
  const alreadyPaid = new Decimal(opts.alreadyPaid || 0).toDecimalPlaces(2);

  const remainingBeforeCredit = Decimal.max(invoiceTotal.minus(alreadyPaid), 0).toDecimalPlaces(2);
  const effectiveCredit = Decimal.min(creditUsed, remainingBeforeCredit).toDecimalPlaces(2);
  const remainingBeforeCashBank = Decimal.max(remainingBeforeCredit.minus(effectiveCredit), 0).toDecimalPlaces(2);

  const appliedToInvoice = Decimal.min(amountPaid, remainingBeforeCashBank).toDecimalPlaces(2);
  const rawExcessRaw = amountPaid.minus(remainingBeforeCashBank).toDecimalPlaces(2);
  const rawExcess = rawExcessRaw.gt(0.009) ? rawExcessRaw : new Decimal(0);

  const remainingBeforeWriteOff = Decimal.max(remainingBeforeCashBank.minus(appliedToInvoice), 0).toDecimalPlaces(2);
  const isShortfall = remainingBeforeWriteOff.gt(0);
  const writeOff = isShortfall
    ? Decimal.min(rawWriteOff, remainingBeforeWriteOff).toDecimalPlaces(2)
    : new Decimal(0);
  const excessWaived =
    !isShortfall && rawExcess.gt(0)
      ? rawWriteOff.gt(0)
        ? Decimal.min(rawWriteOff, rawExcess).toDecimalPlaces(2)
        : opts.waiveExcess
          ? rawExcess
          : new Decimal(0)
      : new Decimal(0);
  const excessCredit = Decimal.max(rawExcess.minus(excessWaived), 0).toDecimalPlaces(2);
  const maxWriteOff = isShortfall ? remainingBeforeWriteOff : rawExcess;
  const appliedWriteOff = writeOff.plus(excessWaived).toDecimalPlaces(2);

  const totalPaid = alreadyPaid.plus(creditUsed).plus(amountPaid).plus(writeOff).toDecimalPlaces(2);
  const balanceDue = Decimal.max(remainingBeforeWriteOff.minus(writeOff), 0).toDecimalPlaces(2);
  const paymentStatus = paymentStatusFromAmounts(invoiceTotal, totalPaid);
  const paymentMode = paymentModeFromSplit(cash, bank);

  return {
    cash,
    bank,
    creditUsed,
    writeOff,
    amountPaid,
    appliedToInvoice,
    remainingBeforeWriteOff,
    rawExcess,
    maxWriteOff,
    appliedWriteOff,
    excessCredit,
    excessWaived,
    alreadyPaid,
    totalPaid,
    invoiceTotal,
    balanceDue,
    paymentStatus,
    paymentMode,
    statusLabel:
      excessCredit.gt(0)
        ? "Paid + Credit"
        : excessWaived.gt(0) || (writeOff.gt(0) && paymentStatus === "PAID")
          ? "Paid (Write-off)"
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
              : writeOff.gt(0)
                ? "Write-off"
                : "—",
  };
}

/**
 * Validate an installment before posting vouchers.
 * Allows 0 (pending) and allows overpay beyond invoice total (excess → store/vendor credit or waived).
 * Rejects negative values, creditUsed exceeding remaining invoice due, or writeOff exceeding remaining unpaid balance.
 */
export function validateCashBankSettlement(opts: {
  invoiceTotal: Decimal | string | number;
  cashAmount?: string | number | null;
  bankAmount?: string | number | null;
  creditUsed?: string | number | Decimal | null;
  writeOffAmount?: string | number | Decimal | null;
  waiveExcess?: boolean;
  alreadyPaid?: string | number | Decimal | null;
}): CashBankSettlement {
  const settlement = calculateCashBankSettlement(opts);
  const rawWriteOff = parseMoneyInput(opts.writeOffAmount).toDecimalPlaces(2);
  if (settlement.cash.lt(0) || settlement.bank.lt(0) || settlement.creditUsed.lt(0) || rawWriteOff.lt(0)) {
    throw new Error("Cash, bank, credit, and write-off amounts cannot be negative.");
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
  if (settlement.remainingBeforeWriteOff.gt(0)) {
    if (rawWriteOff.gt(settlement.remainingBeforeWriteOff.plus(0.009))) {
      throw new Error(
        `Write-off (₹${rawWriteOff.toFixed(2)}) cannot exceed remaining unpaid balance (₹${settlement.remainingBeforeWriteOff.toFixed(2)}).`,
      );
    }
  } else if (settlement.rawExcess.gt(0)) {
    if (rawWriteOff.gt(settlement.rawExcess.plus(0.009))) {
      throw new Error(
        `Write-off (₹${rawWriteOff.toFixed(2)}) cannot exceed overpayment excess (₹${settlement.rawExcess.toFixed(2)}).`,
      );
    }
  } else if (rawWriteOff.gt(0.009)) {
    throw new Error("Write-off cannot be applied because there is no unpaid balance or overpayment excess.");
  }
  return settlement;
}
