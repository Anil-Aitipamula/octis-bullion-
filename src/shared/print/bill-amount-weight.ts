import Decimal from "decimal.js";

/** Split grams into whole grams + milligrams (3 decimal places → mg). */
export function splitWeightGrams(weightGrams: string | number | null | undefined): {
  grams: number;
  milligrams: number;
  label: string;
} {
  try {
    const w = new Decimal(weightGrams || 0);
    if (!w.isFinite() || w.lte(0)) return { grams: 0, milligrams: 0, label: "—" };
    const grams = w.floor().toNumber();
    const milligrams = w.minus(grams).times(1000).toDecimalPlaces(0).toNumber();
    return {
      grams,
      milligrams,
      label: milligrams > 0 ? `${grams}g ${milligrams}mg` : `${grams}g`,
    };
  } catch {
    return { grams: 0, milligrams: 0, label: "—" };
  }
}

/** Split rupees into whole Rs + paise (2 decimals). */
export function splitRupeesPaise(amount: string | number | null | undefined): {
  rupees: number;
  paise: number;
  label: string;
} {
  try {
    const a = new Decimal(amount || 0).toDecimalPlaces(2);
    if (!a.isFinite()) return { rupees: 0, paise: 0, label: "—" };
    const rupees = a.floor().toNumber();
    const paise = a.minus(rupees).times(100).toDecimalPlaces(0).abs().toNumber();
    return {
      rupees,
      paise,
      label: `${rupees}.${String(paise).padStart(2, "0")}`,
    };
  } catch {
    return { rupees: 0, paise: 0, label: "—" };
  }
}
