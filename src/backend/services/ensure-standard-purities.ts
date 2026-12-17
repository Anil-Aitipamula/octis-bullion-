import Decimal from "decimal.js";
import { Metal, Purity, runTransaction } from "@/backend/db";
import { findPurityByValue } from "@/shared/purity/match";
import {
  GOLD_PURITY_OPTIONS,
  finenessFraction,
  goldPurityLabel,
} from "@/shared/purity/goldPurity";
import {
  SILVER_PURITY_OPTIONS,
  silverFinenessFraction,
} from "@/shared/purity/purityLists";

/**
 * Ensure Gold Shop standard gold/silver purities exist in Masters.
 * Idempotent — safe to call on app boot or from seed.
 */
export async function ensureStandardPurities() {
  const [gold, silver] = await Promise.all([
    Metal.findOne({ where: { code: "GOLD" } }),
    Metal.findOne({ where: { code: "SILVER" } }),
  ]);

  if (gold) {
    const purities = await Purity.findAll({ where: { metalId: gold.id } });
    let sortOrder = 1;
    for (const option of GOLD_PURITY_OPTIONS) {
      const existing = findPurityByValue(purities, option.value, gold.code);
      if (!existing) {
        await Purity.create({
          metalId: gold.id,
          label: option.value,
          fineness: finenessFraction(option.value),
          displayInfo: goldPurityLabel(option.value),
          sortOrder,
          isActive: true,
        });
      }
      // Do not UPDATE every purity on each page load — that storms Vercel/Supabase.
      sortOrder += 1;
    }
  }

  if (silver) {
    const purities = await Purity.findAll({ where: { metalId: silver.id } });
    let sortOrder = 1;
    for (const option of SILVER_PURITY_OPTIONS) {
      const existing = findPurityByValue(purities, option.value, silver.code);
      if (!existing) {
        await Purity.create({
          metalId: silver.id,
          label: option.value,
          fineness: silverFinenessFraction(option.value),
          displayInfo: option.label,
          sortOrder,
          isActive: true,
        });
      }
      sortOrder += 1;
    }
  }
}

/** Find or create a purity row for a custom / standard value on a metal. */
export async function ensurePurityRow(metalId: string, purityValue: string) {
  const label = String(purityValue || "").trim();
  if (!label) throw new Error("Purity is required");

  return runTransaction(async (transaction) => {
    const metal = await Metal.findByPk(metalId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!metal?.isActive) throw new Error("Select an active metal.");
    const isSilver = metal.code === "SILVER";
    const fineness = isSilver ? silverFinenessFraction(label) : finenessFraction(label);
    const rows = await Purity.findAll({ where: { metalId }, transaction });
    const exact = findPurityByValue(rows, label, metal.code);
    const sameFineness = rows.filter((row) => new Decimal(row.fineness).eq(fineness));
    const existing = exact || sameFineness.find((row) => row.isActive) || sameFineness[0];
    if (existing) {
      if (!existing.isActive) {
        throw new Error(`Purity ${existing.label} is disabled in Settings.`);
      }
      return existing;
    }
    if (!new Decimal(fineness).gt(0)) throw new Error("Enter a valid purity.");

    return Purity.create({
      metalId,
      label,
      fineness,
      displayInfo: isSilver ? label : goldPurityLabel(label),
      sortOrder: 100,
      isActive: true,
    }, { transaction });
  });
}
