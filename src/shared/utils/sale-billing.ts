import Decimal from "decimal.js";

/**
 * Bullion sale billing (client-approved):
 *
 *   Metal Amount = Weight (g) × Rate / g
 *   Subtotal     = Metal Amount + Making + Other − Discount
 *   Grand Total  = Subtotal + Taxes   (tax fields not on sale yet → 0)
 *   Outstanding  = Grand Total − Total Payments
 *
 * Weight is the billable grams for the selected purity bucket (22K / 999 etc.).
 * Making = assay / casting / minting / product premium when agreed.
 */
export type SaleLineBillingInput = {
  weightGrams?: string | number | Decimal | null;
  ratePerGram?: string | number | Decimal | null;
  makingCharge?: string | number | Decimal | null;
  otherCharges?: string | number | Decimal | null;
  discountAmount?: string | number | Decimal | null;
  /** Reserved — sale has no tax columns yet */
  taxAmount?: string | number | Decimal | null;
};

export type SaleLineBilling = {
  metalAmount: Decimal;
  makingCharge: Decimal;
  otherCharges: Decimal;
  discountAmount: Decimal;
  subtotal: Decimal;
  taxAmount: Decimal;
  /** Line grand total (subtotal + tax) */
  lineTotal: Decimal;
};

function money(value: string | number | Decimal | null | undefined): Decimal {
  if (value == null || value === "") return new Decimal(0);
  try {
    const n = value instanceof Decimal ? value : new Decimal(value);
    return n.isFinite() && n.gte(0) ? n : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

export function calculateSaleLineBilling(input: SaleLineBillingInput): SaleLineBilling {
  const weight = money(input.weightGrams);
  const rate = money(input.ratePerGram);
  const makingCharge = money(input.makingCharge).toDecimalPlaces(2);
  const otherCharges = money(input.otherCharges).toDecimalPlaces(2);
  const discountAmount = money(input.discountAmount).toDecimalPlaces(2);
  const taxAmount = money(input.taxAmount).toDecimalPlaces(2);

  const metalAmount =
    weight.gt(0) && rate.gt(0)
      ? weight.times(rate).toDecimalPlaces(2)
      : new Decimal(0);

  const subtotal = Decimal.max(
    metalAmount.plus(makingCharge).plus(otherCharges).minus(discountAmount),
    0,
  ).toDecimalPlaces(2);

  const lineTotal = subtotal.plus(taxAmount).toDecimalPlaces(2);

  return {
    metalAmount,
    makingCharge,
    otherCharges,
    discountAmount,
    subtotal,
    taxAmount,
    lineTotal,
  };
}

export function calculateSaleBill(lines: SaleLineBillingInput[]): {
  metalAmount: Decimal;
  makingCharge: Decimal;
  otherCharges: Decimal;
  discountAmount: Decimal;
  subtotal: Decimal;
  taxAmount: Decimal;
  grandTotal: Decimal;
  lines: SaleLineBilling[];
} {
  const computed = lines.map(calculateSaleLineBilling);
  const metalAmount = computed.reduce((s, l) => s.plus(l.metalAmount), new Decimal(0)).toDecimalPlaces(2);
  const makingCharge = computed.reduce((s, l) => s.plus(l.makingCharge), new Decimal(0)).toDecimalPlaces(2);
  const otherCharges = computed.reduce((s, l) => s.plus(l.otherCharges), new Decimal(0)).toDecimalPlaces(2);
  const discountAmount = computed.reduce((s, l) => s.plus(l.discountAmount), new Decimal(0)).toDecimalPlaces(2);
  const subtotal = computed.reduce((s, l) => s.plus(l.subtotal), new Decimal(0)).toDecimalPlaces(2);
  const taxAmount = computed.reduce((s, l) => s.plus(l.taxAmount), new Decimal(0)).toDecimalPlaces(2);
  const grandTotal = computed.reduce((s, l) => s.plus(l.lineTotal), new Decimal(0)).toDecimalPlaces(2);
  return {
    metalAmount,
    makingCharge,
    otherCharges,
    discountAmount,
    subtotal,
    taxAmount,
    grandTotal,
    lines: computed,
  };
}

/** Outstanding after linked receipts/payments. */
export function saleOutstandingFromBill(
  grandTotal: string | number | Decimal,
  totalPaid: string | number | Decimal,
): Decimal {
  return Decimal.max(
    new Decimal(grandTotal || 0).minus(totalPaid || 0),
    0,
  ).toDecimalPlaces(2);
}
