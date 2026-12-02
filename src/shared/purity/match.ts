import { canonicalGoldPurity, DEFAULT_GOLD_PURITY } from "./goldPurity";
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

/** Shop default: gold 22K, silver 92.5 — same as Gold Shop. */
export function defaultPurityId(
  rows: PurityRow[],
  metalCode?: string | null,
): string {
  const want = isSilverMetalCode(metalCode)
    ? DEFAULT_SILVER_PURITY
    : DEFAULT_GOLD_PURITY;
  return findPurityRow(rows, want, metalCode)?.id || rows[0]?.id || "";
}

/** Match a Gold Shop purity value (22K, 92.5, …) to a Bullion DB purity row. */
export function findPurityRow(
  rows: PurityRow[],
  purityValue: string,
  metalCode?: string | null,
): PurityRow | undefined {
  const active = rows.filter((row) => row.isActive !== false);
  const list = active.length ? active : rows;
  const want = String(purityValue || "").trim();
  if (!want) return undefined;

  const silver = isSilverMetalCode(metalCode);
  const wantCanon = silver
    ? canonicalSilverPurity(want) || want
    : canonicalGoldPurity(want) || want;

  return (
    list.find((row) => row.label === want) ||
    list.find((row) => {
      const labelCanon = silver
        ? canonicalSilverPurity(row.label)
        : canonicalGoldPurity(row.label);
      return labelCanon && labelCanon === wantCanon;
    }) ||
    list.find((row) =>
      String(row.label)
        .toUpperCase()
        .replace(/\s/g, "")
        .startsWith(String(wantCanon).toUpperCase().replace(/\s/g, "")),
    )
  );
}

export function purityValueFromRow(row: PurityRow | undefined, metalCode?: string | null) {
  if (!row) return "";
  if (isSilverMetalCode(metalCode)) {
    return canonicalSilverPurity(row.label) || row.label;
  }
  return canonicalGoldPurity(row.label) || row.label;
}
