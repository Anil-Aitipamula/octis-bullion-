import Decimal from "decimal.js";

export type ShopPaymentMode = "CASH" | "BANK_TRANSFER" | "UPI" | "CHEQUE" | "RTGS_NEFT" | "OTHER";

export interface ShopPaymentRow {
  amount: Decimal | string | number;
  type: "PAYMENT_MADE" | "PAYMENT_RECEIVED";
  paymentMode: string;
  date: Date | string;
}

export interface ShopMoneyBalances {
  cash: string;
  bank: string;
  totalMoney: string;
  bankModes: Array<{ mode: string; balance: string }>;
  bankAccounts?: Array<{ id: string; accountName: string; bankName: string; accountReference: string; currentBalance: string }>;
}

function dayKey(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${value.getFullYear()}-${month}-${day}`;
}

/**
 * Shop cash is the last drawer physical count, plus later posted cash receipts,
 * minus later posted cash payments. Shop bank is every other posted payment mode.
 * Neither figure is party outstanding.
 */
export function shopMoneyFromPayments(
  payments: ShopPaymentRow[],
  closing?: { closingDate: string; physicalBalance: Decimal | string | number } | null
): ShopMoneyBalances {
  const opening = new Decimal(closing?.physicalBalance || 0);
  const closingDate = closing?.closingDate?.slice(0, 10) || null;
  let cashAfter = new Decimal(0);
  let bank = new Decimal(0);
  const modes = new Map<string, Decimal>();

  for (const payment of payments) {
    const amount = new Decimal(payment.amount || 0);
    const signed = payment.type === "PAYMENT_RECEIVED" ? amount : amount.negated();
    if (payment.paymentMode === "CASH") {
      if (!closingDate || dayKey(payment.date) > closingDate) cashAfter = cashAfter.plus(signed);
      continue;
    }
    bank = bank.plus(signed);
    const mode = payment.paymentMode || "OTHER";
    modes.set(mode, (modes.get(mode) || new Decimal(0)).plus(signed));
  }

  const cash = opening.plus(cashAfter);
  return {
    cash: cash.toFixed(2),
    bank: bank.toFixed(2),
    totalMoney: cash.plus(bank).toFixed(2),
    bankModes: [...modes.entries()]
      .map(([mode, balance]) => ({ mode, balance: balance.toFixed(2) }))
      .sort((a, b) => a.mode.localeCompare(b.mode)),
  };
}
