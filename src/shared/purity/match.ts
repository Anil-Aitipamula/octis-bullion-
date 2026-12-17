import { canonicalGoldPurity } from "./goldPurity";
import {
  canonicalSilverPurity,
  DEFAULT_SILVER_PURITY,
  isSilverMetalCode,
} from "./purityLists";

export type PurityRow = {
  id: string;
  label: string;
  fineness?: string | number;
  isActive?: boolean;
};

/** Initial dropdown selection for a new record. */
export function defaultPurityValue(metalCode?: string | null): string {
  return isSilverMetalCode(metalCode) ? DEFAULT_SILVER_PURITY : "24K";
}

export function defaultPurityId(
  rows: PurityRow[],
  metalCode?: string | null,
): string {
  const want = defaultPurityValue(metalCode);
  return findPurityRow(rows, want, metalCode)?.id || rows.find((row) => row.isActive !== false)?.id || "";
}

/** Match a stored label or an equivalent standard spelling for the same purity. */
export function findPurityByValue<Row extends PurityRow>(
  rows: Row[],
  purityValue: string,
  metalCode?: string | null,
): Row | undefined {
  const want = String(purityValue || "").trim();
  if (!want) return undefined;

  const silver = isSilverMetalCode(metalCode);
  const wantCanon = silver
    ? canonicalSilverPurity(want) || want
    : canonicalGoldPurity(want) || want;

  return (
    rows.find((row) => row.label.trim().toUpperCase() === want.toUpperCase()) ||
    rows.find((row) => {
      const labelCanon = silver
        ? canonicalSilverPurity(row.label)
        : canonicalGoldPurity(row.label);
      return labelCanon && labelCanon === wantCanon;
    })
  );
}

export function findPurityRow(
  rows: PurityRow[],
  purityValue: string,
  metalCode?: string | null,
): PurityRow | undefined {
  return findPurityByValue(rows.filter((row) => row.isActive !== false), purityValue, metalCode);
}

export function purityValueFromRow(row: PurityRow | undefined, metalCode?: string | null) {
  if (!row) return "";
  if (isSilverMetalCode(metalCode)) {
    return canonicalSilverPurity(row.label) || row.label;
  }
  return canonicalGoldPurity(row.label) || row.label;
}
