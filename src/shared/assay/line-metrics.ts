/**
 * Shared assay metrics for Exchange Report and Refine Master.
 * Keep Fine / Actual fine definitions identical across modules.
 */

import Decimal from "decimal.js";

export type AssayItemInput = {
  grossWeight?: string | number | null;
  touch?: string | number | null;
  actualTouch?: string | number | null;
  fineWeight?: string | number | null;
};

export type AssayLineMetrics = {
  gross: Decimal;
  purity: Decimal | null;
  actualPurity: Decimal | null;
  /** Commercial fine = gross × Touch ÷ 100 */
  fineByPurity: Decimal;
  /** Actual fine = stored fineWeight, else gross × A.Touch ÷ 100 */
  actualFine: Decimal;
};

export function safeAssayDecimal(value: unknown): Decimal | null {
  if (value == null || value === "") return null;
  try {
    const n = new Decimal(String(value));
    return n.isFinite() ? n : null;
  } catch {
    return null;
  }
}

export function fineFromGrossPct(gross: Decimal, pct: Decimal | null): Decimal | null {
  if (!pct || pct.lte(0) || gross.lte(0)) return null;
  return gross.times(pct).div(100).toDecimalPlaces(4);
}

export function lineMetrics(item: AssayItemInput): AssayLineMetrics {
  const gross = safeAssayDecimal(item.grossWeight) || new Decimal(0);
  const purity = safeAssayDecimal(item.touch);
  const actualPurity = safeAssayDecimal(item.actualTouch) || purity;
  const fineByPurity = fineFromGrossPct(gross, purity) || new Decimal(0);
  const storedFine = safeAssayDecimal(item.fineWeight);
  const actualFine = storedFine || fineFromGrossPct(gross, actualPurity) || new Decimal(0);
  return { gross, purity, actualPurity, fineByPurity, actualFine };
}

export type UnrefinedPoolTotals = {
  outWeight: Decimal;
  outFine: Decimal;
  actualFine: Decimal;
  touch: Decimal;
  actualTouch: Decimal;
  itemCount: number;
};

/** Weighted Touch = (Σ Out Fine / Σ Out Wt) × 100; same for A.Touch from A.Fine. */
export function poolTotalsFromItems(items: AssayItemInput[]): UnrefinedPoolTotals {
  let outWeight = new Decimal(0);
  let outFine = new Decimal(0);
  let actualFine = new Decimal(0);
  for (const item of items) {
    const m = lineMetrics(item);
    outWeight = outWeight.plus(m.gross);
    outFine = outFine.plus(m.fineByPurity);
    actualFine = actualFine.plus(m.actualFine);
  }
  const touch = outWeight.gt(0) ? outFine.div(outWeight).times(100) : new Decimal(0);
  const actualTouch = outWeight.gt(0) ? actualFine.div(outWeight).times(100) : new Decimal(0);
  return {
    outWeight,
    outFine,
    actualFine,
    touch: touch.toDecimalPlaces(4),
    actualTouch: actualTouch.toDecimalPlaces(4),
    itemCount: items.length,
  };
}
