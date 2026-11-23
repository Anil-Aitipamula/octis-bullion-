import Decimal from "decimal.js";

/** Existing cash net. Positive means the party owes the shop. */
export function rawCashNet(input: {
  sales: Decimal;
  purchases: Decimal;
  received: Decimal;
  paid: Decimal;
}): Decimal {
  const supplierPayable = input.purchases.minus(input.paid);
  const customerReceivable = input.sales.minus(input.received);
  return customerReceivable.minus(supplierPayable);
}

/**
 * Cash sides from the existing party outstanding formula.
 * Debit is customer receivable (posted sales − receipts): the party owes the shop.
 * Credit is supplier payable (posted purchases − payments made): the shop owes the party.
 * Balance is the Outstanding Master cash figure: the raw net with a debit shown as a minus.
 */
export function cashDebitCredit(input: {
  sales: Decimal;
  purchases: Decimal;
  received: Decimal;
  paid: Decimal;
}): { debit: Decimal; credit: Decimal; balance: Decimal } {
  const credit = input.purchases.minus(input.paid);
  const debit = input.sales.minus(input.received);
  return {
    debit,
    credit,
    balance: singleSignFromRawNet(rawCashNet(input)),
  };
}

/** Debit (party owes the shop) is shown with a minus. The stored net is not changed. */
export function singleSignFromRawNet(rawNet: Decimal): Decimal {
  return rawNet.negated();
}

export function sumOutstanding(rows: Array<{ gold: string; silver: string; cash: string }>): {
  gold: string;
  silver: string;
  cash: string;
} {
  const totals = rows.reduce(
    (sum, row) => ({
      gold: sum.gold.plus(row.gold || 0),
      silver: sum.silver.plus(row.silver || 0),
      cash: sum.cash.plus(row.cash || 0),
    }),
    { gold: new Decimal(0), silver: new Decimal(0), cash: new Decimal(0) }
  );
  return {
    gold: totals.gold.toFixed(4),
    silver: totals.silver.toFixed(4),
    cash: totals.cash.toFixed(2),
  };
}

export function outstandingMeaning(value: string): string {
  const amount = new Decimal(value || 0);
  if (amount.isZero()) return "Nil";
  if (amount.isNegative()) return "BAKI · receivable by the shop";
  return "JAMA · payable to the party";
}
