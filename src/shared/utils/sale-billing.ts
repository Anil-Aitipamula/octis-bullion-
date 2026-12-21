import Decimal from "decimal.js";

/**
 * Bullion invoice billing (Purchase / Sale / shared):
 *
 *   Metal Amount = Weight (g) × Rate / g
 *   Subtotal     = Metal Amount + Making + Wastage + Other − Discount   (floored at 0)
 *   GST Amount   = gstAmount override, else Subtotal × gstPct / 100
 *   Grand Total  = Subtotal + GST
 *   Outstanding  = Grand Total − Total Payments
 *
 * Weight is the billable grams for the selected purity bucket (22K / 999 etc.).
 * Making = assay / casting / minting / product premium when agreed.
 */
export type SaleLineBillingInput = {
  weightGrams?: string | number | Decimal | null;
  ratePerGram?: string | number | Decimal | null;
  makingCharge?: string | number | Decimal | null;
  /** Wastage (₹), added with making before discount and GST. */
  wastage?: string | number | Decimal | null;
  otherCharges?: string | number | Decimal | null;
  discountAmount?: string | number | Decimal | null;
  /** GST percent (0–100). Used to compute gstAmount when amount is blank. */
  gstPct?: string | number | Decimal | null;
  /**
   * GST ₹ amount. When null/undefined/"" and gstPct > 0, amount is computed.
   * Explicit "0" or any number is treated as an override (including clearing tax).
   */
  gstAmount?: string | number | Decimal | null;
  /** @deprecated use gstAmount — kept for older call sites */
  taxAmount?: string | number | Decimal | null;
};

export type SaleLineBilling = {
  metalAmount: Decimal;
  makingCharge: Decimal;
  wastage: Decimal;
  otherCharges: Decimal;
  discountAmount: Decimal;
  subtotal: Decimal;
  gstPct: Decimal;
  gstAmount: Decimal;
  /** Alias of gstAmount for older callers */
  taxAmount: Decimal;
  /** Line grand total (subtotal + gst) */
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

function isBlank(value: string | number | Decimal | null | undefined): boolean {
  return value == null || value === "";
}

/**
 * Resolve GST ₹ from optional override + percent on taxable subtotal.
 */
export function resolveGstAmount(
  subtotal: Decimal,
  gstPctInput: string | number | Decimal | null | undefined,
  gstAmountInput: string | number | Decimal | null | undefined,
): { gstPct: Decimal; gstAmount: Decimal } {
  const gstPct = Decimal.min(money(gstPctInput), new Decimal(100)).toDecimalPlaces(2);
  if (!isBlank(gstAmountInput)) {
    return { gstPct, gstAmount: money(gstAmountInput).toDecimalPlaces(2) };
  }
  if (gstPct.lte(0) || subtotal.lte(0)) {
    return { gstPct, gstAmount: new Decimal(0) };
  }
  return {
    gstPct,
    gstAmount: subtotal.times(gstPct).dividedBy(100).toDecimalPlaces(2),
  };
}

export function calculateSaleLineBilling(input: SaleLineBillingInput): SaleLineBilling {
  const weight = money(input.weightGrams);
  const rate = money(input.ratePerGram);
  const makingCharge = money(input.makingCharge).toDecimalPlaces(2);
  const wastage = money(input.wastage).toDecimalPlaces(2);
  const otherCharges = money(input.otherCharges).toDecimalPlaces(2);
  const discountAmount = money(input.discountAmount).toDecimalPlaces(2);

  const metalAmount =
    weight.gt(0) && rate.gt(0)
      ? weight.times(rate).toDecimalPlaces(2)
      : new Decimal(0);

  const subtotal = Decimal.max(
    metalAmount.plus(makingCharge).plus(wastage).plus(otherCharges).minus(discountAmount),
    0,
  ).toDecimalPlaces(2);

  const gstInput = !isBlank(input.gstAmount)
    ? input.gstAmount
    : !isBlank(input.taxAmount)
      ? input.taxAmount
      : input.gstAmount;

  const { gstPct, gstAmount } = resolveGstAmount(subtotal, input.gstPct, gstInput);
  const lineTotal = subtotal.plus(gstAmount).toDecimalPlaces(2);

  return {
    metalAmount,
    makingCharge,
    wastage,
    otherCharges,
    discountAmount,
    subtotal,
    gstPct,
    gstAmount,
    taxAmount: gstAmount,
    lineTotal,
  };
}

/** Purchase uses the same formula with otherCharges typically 0. */
export function calculatePurchaseBilling(input: {
  weightGrams?: string | number | Decimal | null;
  ratePerGram?: string | number | Decimal | null;
  makingCharge?: string | number | Decimal | null;
  wastage?: string | number | Decimal | null;
  discountAmount?: string | number | Decimal | null;
  gstPct?: string | number | Decimal | null;
  gstAmount?: string | number | Decimal | null;
}): SaleLineBilling {
  return calculateSaleLineBilling({
    ...input,
    otherCharges: 0,
  });
}

export function calculateSaleBill(lines: SaleLineBillingInput[]): {
  metalAmount: Decimal;
  makingCharge: Decimal;
  wastage: Decimal;
  otherCharges: Decimal;
  discountAmount: Decimal;
  subtotal: Decimal;
  gstPct: Decimal;
  gstAmount: Decimal;
  taxAmount: Decimal;
  grandTotal: Decimal;
  lines: SaleLineBilling[];
} {
  const computed = lines.map(calculateSaleLineBilling);
  const metalAmount = computed.reduce((s, l) => s.plus(l.metalAmount), new Decimal(0)).toDecimalPlaces(2);
  const makingCharge = computed.reduce((s, l) => s.plus(l.makingCharge), new Decimal(0)).toDecimalPlaces(2);
  const wastage = computed.reduce((s, l) => s.plus(l.wastage), new Decimal(0)).toDecimalPlaces(2);
  const otherCharges = computed.reduce((s, l) => s.plus(l.otherCharges), new Decimal(0)).toDecimalPlaces(2);
  const discountAmount = computed.reduce((s, l) => s.plus(l.discountAmount), new Decimal(0)).toDecimalPlaces(2);
  const subtotal = computed.reduce((s, l) => s.plus(l.subtotal), new Decimal(0)).toDecimalPlaces(2);
  const gstAmount = computed.reduce((s, l) => s.plus(l.gstAmount), new Decimal(0)).toDecimalPlaces(2);
  const grandTotal = computed.reduce((s, l) => s.plus(l.lineTotal), new Decimal(0)).toDecimalPlaces(2);
  // Display pct: weighted only when a single non-zero pct is used; else 0 if mixed / blank
  const pcts = computed.map((l) => l.gstPct).filter((p) => p.gt(0));
  const gstPct =
    pcts.length === 0
      ? new Decimal(0)
      : pcts.every((p) => p.equals(pcts[0]!))
        ? pcts[0]!
        : new Decimal(0);

  return {
    metalAmount,
    makingCharge,
    wastage,
    otherCharges,
    discountAmount,
    subtotal,
    gstPct,
    gstAmount,
    taxAmount: gstAmount,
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

/** Optional stored money field: null when blank/zero, else fixed 2 dp string. */
export function optionalStoredMoney(
  value: string | number | Decimal | null | undefined,
): string | null {
  const n = money(value).toDecimalPlaces(2);
  return n.gt(0) ? n.toFixed(2) : null;
}
/** Display a saved manual GST amount while letting percentage-based GST recalculate. */
export function gstOverrideForEdit(input: Parameters<typeof calculateSaleLineBilling>[0]): string {
  if (input.gstAmount == null || input.gstAmount === "") return "";
  const automatic = calculateSaleLineBilling({ ...input, gstAmount: undefined }).gstAmount;
  return automatic.eq(input.gstAmount) ? "" : String(input.gstAmount);
}
