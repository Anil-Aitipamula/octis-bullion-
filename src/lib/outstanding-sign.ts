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
 * One party cash position.
 * Debit is what the party owes the business: opening debit + posted sales − receipts.
 * Credit is what the business owes the party: opening credit + posted purchases − payments made.
 * Balance is debit − credit. Positive is Debit. Negative is Credit.
 * Invoice totals are not rewritten. Opening amounts are included only in this balance.
 */
export function cashDebitCredit(input: {
  sales: Decimal;
  purchases: Decimal;
  received: Decimal;
  paid: Decimal;
  openingDebit?: Decimal;
  openingCredit?: Decimal;
}): { debit: Decimal; credit: Decimal; balance: Decimal } {
  const debit = (input.openingDebit || new Decimal(0)).plus(input.sales).minus(input.received);
  const credit = (input.openingCredit || new Decimal(0)).plus(input.purchases).minus(input.paid);
  return {
    debit,
    credit,
    balance: debit.minus(credit),
  };
}

/** Party metal grams keep the existing display: the raw metal net is shown with the opposite sign. */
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
  if (amount.isPositive()) return "Debit · party owes the business (BAKI)";
  return "Credit · business owes the party (JAMA)";
}

/** Opening debit and credit enter an all-dates balance. A date window includes them only when their date falls inside it. */
export function openingInRange(
  party: { openingDebit?: string | number | null; openingCredit?: string | number | null; openingBalanceDate?: string | Date | null },
  filters: { dateFrom?: string | null; dateTo?: string | null }
): { debit: Decimal; credit: Decimal } {
  const debit = new Decimal(party.openingDebit || 0);
  const credit = new Decimal(party.openingCredit || 0);
  if (debit.isZero() && credit.isZero()) return { debit, credit };
  if (!filters.dateFrom && !filters.dateTo) return { debit, credit };
  const raw = party.openingBalanceDate;
  const date = raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { debit: new Decimal(0), credit: new Decimal(0) };
  if (filters.dateFrom && date < filters.dateFrom) return { debit: new Decimal(0), credit: new Decimal(0) };
  if (filters.dateTo && date > filters.dateTo) return { debit: new Decimal(0), credit: new Decimal(0) };
  return { debit, credit };
}
