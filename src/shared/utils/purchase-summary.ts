import Decimal from "decimal.js";

export interface PurchaseSummaryInput {
  totalAmount: string;
  weightGrams: string;
  paymentMode: string;
  status: string;
  cashAmount?: string | null;
  bankAmount?: string | null;
}

export interface PurchaseListSummary {
  purchaseTotal: string;
  weightTotal: string;
  averageRate: string;
  cashTotal: string;
  bankTotal: string;
  cashCount: number;
  bankCount: number;
  activeCount: number;
}

/** Cash is the existing CASH mode. Bank is the existing BANK_TRANSFER mode. */
export function isCashPurchase(paymentMode: string) {
  return paymentMode === "CASH";
}

export function isBankPurchase(paymentMode: string) {
  return paymentMode === "BANK_TRANSFER";
}

export function paymentOptionLabel(paymentMode: string) {
  if (paymentMode === "CASH") return "Cash";
  if (paymentMode === "BANK_TRANSFER") return "Bank";
  if (paymentMode === "OTHER") return "Cash + Bank";
  return paymentMode.replace(/_/g, " ");
}

/**
 * Totals for the purchase list. Cancelled rows stay in the list
 * and are left out of the money and rate figures.
 */
export function summarizePurchases(rows: PurchaseSummaryInput[]): PurchaseListSummary {
  let purchaseTotal = new Decimal(0);
  let weight = new Decimal(0);
  let cashTotal = new Decimal(0);
  let bankTotal = new Decimal(0);
  let cashCount = 0;
  let bankCount = 0;
  let activeCount = 0;

  for (const row of rows) {
    if (row.status !== "POSTED") continue;
    const amount = new Decimal(row.totalAmount || 0);
    const grams = new Decimal(row.weightGrams || 0);
    purchaseTotal = purchaseTotal.plus(amount);
    weight = weight.plus(grams);
    activeCount += 1;
    const cashPaid = new Decimal(row.cashAmount || 0);
    const bankPaid = new Decimal(row.bankAmount || 0);
    if (cashPaid.gt(0)) {
      cashTotal = cashTotal.plus(cashPaid);
      cashCount += 1;
    }
    if (bankPaid.gt(0)) {
      bankTotal = bankTotal.plus(bankPaid);
      bankCount += 1;
    }
  }

  const averageRate = weight.greaterThan(0)
    ? purchaseTotal.dividedBy(weight).toDecimalPlaces(2)
    : new Decimal(0);

  return {
    purchaseTotal: purchaseTotal.toFixed(2),
    weightTotal: weight.toFixed(3),
    averageRate: averageRate.toFixed(2),
    cashTotal: cashTotal.toFixed(2),
    bankTotal: bankTotal.toFixed(2),
    cashCount,
    bankCount,
    activeCount,
  };
}
