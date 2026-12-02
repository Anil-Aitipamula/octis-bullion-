import {
  GOLD_PURITY_OPTIONS,
  goldPurityFineness,
  goldPurityLabel,
  purityFactor,
} from "./goldPurity";

/** The one silver purity list. 999 then 92.5, highest fineness first. */
export const SILVER_PURITY_OPTIONS = [
  { value: "999", label: "999" },
  { value: "92.5", label: "92.5" },
] as const;

export const DEFAULT_SILVER_PURITY = "92.5";

function isKaratValue(value: string) {
  return goldPurityFineness(value) != null;
}

/** 92.5 / 925 / 92.5% and 999 / 99.9% / 999.9 are the standard silver values. */
export function canonicalSilverPurity(purity: unknown): string {
  const text = String(purity ?? "")
    .trim()
    .replace(/%/g, "");
  if (text === "92.5" || text === "925") return "92.5";
  if (text === "999" || text === "99.9" || text === "999.9") return "999";
  return "";
}

export type PurityChoice = { value: string; label: string };

/** Standard gold karats plus extras, highest fineness first. */
export function goldPurityChoices(extras: string[] = []): PurityChoice[] {
  const known = new Set<string>(GOLD_PURITY_OPTIONS.map((option) => option.value));
  const karats = [
    ...GOLD_PURITY_OPTIONS.map((option) => ({
      value: option.value,
      label: option.label,
      fineness: option.fineness,
    })),
    ...extras
      .filter((value) => !known.has(value) && isKaratValue(value))
      .map((value) => ({
        value,
        label: goldPurityLabel(value),
        fineness: goldPurityFineness(value) || 0,
      })),
  ].sort((a, b) => b.fineness - a.fineness);
  const others = extras.filter(
    (value) => !known.has(value) && !isKaratValue(value) && !canonicalSilverPurity(value),
  );
  return [
    ...karats.map(({ value, label }) => ({ value, label })),
    ...others.map((value) => ({ value, label: goldPurityLabel(value) })),
  ];
}

/** Standard silver purities plus extras. */
export function silverPurityChoices(extras: string[] = []): PurityChoice[] {
  const known = new Set<string>(SILVER_PURITY_OPTIONS.map((option) => option.value));
  const extra = extras.filter(
    (value) => !known.has(value) && !canonicalSilverPurity(value),
  );
  return [
    ...SILVER_PURITY_OPTIONS.map(({ value, label }) => ({ value, label })),
    ...extra.map((value) => ({ value, label: goldPurityLabel(value) })),
  ];
}

export function isSilverMetalCode(code: string | null | undefined) {
  return String(code || "").toUpperCase() === "SILVER";
}

export function isGoldMetalCode(code: string | null | undefined) {
  return String(code || "").toUpperCase() === "GOLD";
}

/** Fine fraction for silver presets or any purityFactor-compatible value. */
export function silverPurityFactor(purity: unknown, fallback = DEFAULT_SILVER_PURITY) {
  const known = canonicalSilverPurity(purity);
  if (known === "999") return 0.999;
  if (known === "92.5") return 0.925;
  const text = String(purity ?? "").trim();
  if (!text) return silverPurityFactor(fallback);
  return purityFactor(purity);
}

export function silverFinenessFraction(purity: unknown): string {
  return silverPurityFactor(purity).toFixed(4);
}
