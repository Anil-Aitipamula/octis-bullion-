import { Metal, Purity } from "@/backend/db";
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
    let sortOrder = 1;
    for (const option of GOLD_PURITY_OPTIONS) {
      const existing = await Purity.findOne({
        where: { metalId: gold.id, label: option.value },
      });
      if (!existing) {
        await Purity.create({
          metalId: gold.id,
          label: option.value,
          fineness: finenessFraction(option.value),
          displayInfo: goldPurityLabel(option.value),
          sortOrder,
          isActive: true,
        });
      } else {
        await existing.update({
          fineness: finenessFraction(option.value),
          displayInfo: goldPurityLabel(option.value),
          sortOrder,
          isActive: true,
        });
      }
      sortOrder += 1;
    }
  }

  if (silver) {
    let sortOrder = 1;
    for (const option of SILVER_PURITY_OPTIONS) {
      const existing = await Purity.findOne({
        where: { metalId: silver.id, label: option.value },
      });
      if (!existing) {
        await Purity.create({
          metalId: silver.id,
          label: option.value,
          fineness: silverFinenessFraction(option.value),
          displayInfo: option.label,
          sortOrder,
          isActive: true,
        });
      } else {
        await existing.update({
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
  const metal = await Metal.findByPk(metalId);
  if (!metal) throw new Error("Metal not found");
  const label = String(purityValue || "").trim();
  if (!label) throw new Error("Purity is required");

  const existing = await Purity.findOne({ where: { metalId, label } });
  if (existing) {
    if (!existing.isActive) await existing.update({ isActive: true });
    return existing;
  }

  const isSilver = metal.code === "SILVER";
  const fineness = isSilver
    ? silverFinenessFraction(label)
    : finenessFraction(label);

  return Purity.create({
    metalId,
    label,
    fineness,
    displayInfo: isSilver ? label : goldPurityLabel(label),
    sortOrder: 100,
    isActive: true,
  });
}
