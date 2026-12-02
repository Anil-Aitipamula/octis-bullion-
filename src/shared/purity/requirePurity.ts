/**
 * Mandatory purity for fields that drive metal / pure weight.
 * CUSTOM accepts a karat (8K), a percent (91.6), or a fineness (916).
 */

export const PURITY_REQUIRED_MSG = "Purity is required";
export const PURITY_CUSTOM_MSG = "Enter a custom purity between 0 and 100";

/** Resolve select + optional CUSTOM % into the stored purity string (or ''). */
export function resolvePurityValue(purity: unknown, customPurity = "") {
  const key = String(purity ?? "").trim();
  if (!key) return "";
  if (key === "CUSTOM" || key === "Custom") {
    return String(customPurity ?? "")
      .trim()
      .replace(/%/g, "");
  }
  return key;
}

export function requireMetalPurity(
  purity: unknown,
  opts: { customPurity?: string; isStone?: boolean; skip?: boolean } = {},
): string | null {
  if (opts.isStone || opts.skip) return null;
  const key = String(purity ?? "").trim();
  if (key === "CUSTOM" || key === "Custom") {
    const text = String(opts.customPurity ?? "").trim();
    if (/^(\d{1,2}(?:\.\d+)?)\s*k$/i.test(text)) return null;
    if (/^\d{1,2}$/.test(text.replace(/%/g, ""))) {
      const n = parseInt(text.replace(/%/g, ""), 10);
      if (n >= 1 && n <= 24) return null;
    }
    const custom = parseFloat(text.replace(/%/g, ""));
    if (!text || !Number.isFinite(custom) || custom <= 0 || custom > 1000) {
      return PURITY_CUSTOM_MSG;
    }
    return null;
  }
  if (!key) return PURITY_REQUIRED_MSG;
  return null;
}

export function hasValidMetalPurity(
  purity: unknown,
  opts: { customPurity?: string; isStone?: boolean; skip?: boolean } = {},
) {
  return requireMetalPurity(purity, opts) == null;
}
