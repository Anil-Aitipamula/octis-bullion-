import Decimal from "decimal.js";

/** Check if a numeric string/number falls within optional string min/max bounds. */
export function matchesNumberRange(
  rawValue: string | number | null | undefined,
  minRaw: string,
  maxRaw: string,
): boolean {
  const minTrim = minRaw.trim();
  const maxTrim = maxRaw.trim();
  if (!minTrim && !maxTrim) return true;
  let val: Decimal;
  try {
    val = new Decimal(rawValue ?? 0);
    if (!val.isFinite()) return false;
  } catch {
    return false;
  }
  if (minTrim) {
    try {
      const min = new Decimal(minTrim);
      if (min.isFinite() && val.lt(min)) return false;
    } catch {
      /* ignore invalid partial numeric input */
    }
  }
  if (maxTrim) {
    try {
      const max = new Decimal(maxTrim);
      if (max.isFinite() && val.gt(max)) return false;
    } catch {
      /* ignore invalid partial numeric input */
    }
  }
  return true;
}

/** Case-insensitive substring check; blank query matches all rows. */
export function matchesTextFilter(
  candidate: string | null | undefined,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return String(candidate || "").toLowerCase().includes(q);
}

/** Sorted unique non-empty strings from a projection. */
export function collectDistinctLabels<T>(
  rows: T[],
  pick: (row: T) => Array<string | null | undefined> | string | null | undefined,
): string[] {
  const set = new Set<string>();
  for (const row of rows) {
    const val = pick(row);
    const list = Array.isArray(val) ? val : [val];
    for (const item of list) {
      const trimmed = String(item || "").trim();
      if (trimmed) set.add(trimmed);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

/** Count how many non-default filter entries are currently set. */
export function countActiveFilterValues(
  values: Array<{ value: string; defaultValue?: string }>,
): number {
  let count = 0;
  for (const entry of values) {
    const def = entry.defaultValue ?? "";
    if (entry.value.trim() !== def) count += 1;
  }
  return count;
}
