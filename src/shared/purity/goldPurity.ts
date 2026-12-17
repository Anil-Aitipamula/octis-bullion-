/**
 * Central gold purity standard — every karat / fineness calculation uses this.
 * Fineness is parts per 1000. Ported exactly from Gold Shop Management System.
 *
 * The typed 24K (999) rate is the base. Every other purity is that rate × fineness / 1000.
 * 24K (999) itself stays the typed rate (factor 1), not × 0.999.
 */

export const GOLD_PURITY_OPTIONS = [
  { value: "24K", fineness: 999, label: "24K (999)" },
  { value: "24K995", fineness: 995, label: "24K (995)" },
  { value: "23K", fineness: 958, label: "23K (958)" },
  { value: "22K", fineness: 916, label: "22K (916)" },
  { value: "21K", fineness: 875, label: "21K (875)" },
  { value: "20K", fineness: 833, label: "20K (833)" },
  { value: "18K", fineness: 750, label: "18K (750)" },
  { value: "14K", fineness: 585, label: "14K (585)" },
  { value: "12K", fineness: 500, label: "12K (500)" },
  { value: "10K", fineness: 417, label: "10K (417)" },
  { value: "9K", fineness: 375, label: "9K (375)" },
] as const;

export type GoldPurityValue = (typeof GOLD_PURITY_OPTIONS)[number]["value"];

export const GOLD_FINENESS: Record<string, number> = Object.fromEntries(
  GOLD_PURITY_OPTIONS.map((option) => [option.value, option.fineness]),
);

export const DEFAULT_GOLD_PURITY = "22K";

function round3(n: number) {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

function round6(n: number) {
  return Math.round(n * 1e6) / 1e6;
}

function normalizePurityKey(purity: unknown) {
  return String(purity ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s/g, "")
    .replace(/(\d)(KT|KARAT)$/, "$1K");
}

function resolvePurityKey(purity: unknown) {
  const key = normalizePurityKey(purity);
  if (GOLD_FINENESS[key] != null) return key;
  const match = GOLD_PURITY_OPTIONS.find(
    (option) => normalizePurityKey(option.label) === key,
  );
  if (match) return match.value;
  if (/^\d{1,2}$/.test(key)) {
    const n = parseInt(key, 10);
    if (n >= 1 && n <= 24) return `${n}K`;
  }
  return key;
}

export function canonicalGoldPurity(purity: unknown): string | null {
  const key = resolvePurityKey(purity);
  return GOLD_FINENESS[key] != null ? key : null;
}

export function isKnownGoldPurity(purity: unknown) {
  return canonicalGoldPurity(purity) != null;
}

/** Gold field: 22, 22K, or a known label → that karat. Null when not a karat input. */
export function resolveGoldPurityInput(raw: unknown): string | null {
  const text = String(raw ?? "").trim();
  if (!text || /^custom$/i.test(text)) return null;
  const known = canonicalGoldPurity(text);
  if (known) return known;
  const bare = text.replace(/%/g, "");
  const withK = bare.match(/^(\d{1,2}(?:\.\d+)?)\s*K$/i);
  if (withK) return canonicalGoldPurity(`${withK[1]}K`) || `${withK[1]}K`;
  if (/^\d{1,2}$/.test(bare)) {
    const n = parseInt(bare, 10);
    if (n >= 1 && n <= 24) return canonicalGoldPurity(`${n}K`) || `${n}K`;
  }
  return null;
}

function isBlankGoldPurity(purity: unknown) {
  const text = String(purity ?? "").trim();
  return !text || /^custom$/i.test(text);
}

export function goldPurityFineness(purity: unknown): number | null {
  const key = resolvePurityKey(purity);
  if (GOLD_FINENESS[key] != null) return GOLD_FINENESS[key];
  const karat = key.match(/^(\d{1,2}(?:\.\d+)?)K$/);
  if (!karat) return null;
  return Math.round((parseFloat(karat[1]) / 24) * 1000);
}

export function goldPurityLabel(purity: unknown): string {
  const key = resolvePurityKey(purity);
  const known = GOLD_PURITY_OPTIONS.find((option) => option.value === key);
  if (known) return known.label;
  const fineness = goldPurityFineness(key);
  const karat = key.match(/^(\d{1,2}(?:\.\d+)?)K$/);
  if (karat && fineness != null) return `${karat[1]}K (${fineness})`;
  return String(purity ?? "");
}

/**
 * Fine fraction: karat (22K → 0.916), fineness (916 → 0.916),
 * percent (91.6 → 0.916) or fraction (0.916). 0 when unknown.
 */
export function purityFactor(purity: unknown): number {
  const key = resolvePurityKey(purity);
  if (GOLD_FINENESS[key] != null) return GOLD_FINENESS[key] / 1000;
  const karat = key.match(/^(\d{1,2}(?:\.\d+)?)K$/);
  if (karat) return Math.min(1, Math.round((parseFloat(karat[1]) / 24) * 1000) / 1000);
  const n = parseFloat(key.replace("%", ""));
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n <= 1) return round6(n);
  if (n <= 100) return round6(n / 100);
  if (n <= 1000) return round6(n / 1000);
  return 0;
}

/** Gold purity factor. Blank / CUSTOM use the calculation fallback. Unknown text returns 0. */
export function goldPurityFactor(purity: unknown, fallback = DEFAULT_GOLD_PURITY) {
  if (isBlankGoldPurity(purity)) return purityFactor(fallback);
  return purityFactor(purity);
}

export function fineWeight(weight: number | string, purity: unknown) {
  return round3((Number(weight) || 0) * purityFactor(purity));
}

/** ₹/g of a purity relative to typed 24K (999) rate. 24K = 1, 22K = 0.916. */
export function goldRateFactor(purity: unknown, fallback = DEFAULT_GOLD_PURITY) {
  if (resolvePurityKey(purity) === "24K") return 1;
  return goldPurityFactor(purity, fallback);
}

export function goldRateFromFine(rate24k: number | string, purity: unknown) {
  return (Number(rate24k) || 0) * goldRateFactor(purity);
}

export function goldFineRateFromKarat(rate: number | string, purity: unknown) {
  const factor = goldRateFactor(purity);
  return factor > 0 ? (Number(rate) || 0) / factor : 0;
}

export function goldRateBetween(
  rate: number | string,
  fromPurity: unknown,
  toPurity: unknown,
) {
  return goldRateFromFine(goldFineRateFromKarat(rate, fromPurity), toPurity);
}

/** Bullion DB stores fineness as a fraction (0.9160). */
export function finenessFraction(purity: unknown): string {
  const ppt = goldPurityFineness(purity);
  if (ppt == null) {
    const f = purityFactor(purity);
    return f > 0 ? f.toFixed(4) : "0.0000";
  }
  return (ppt / 1000).toFixed(4);
}
