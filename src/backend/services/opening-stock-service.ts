/**
 * OpeningStockService — B1
 *
 * Establishes the opening physical stock for a (Metal × Purity) bucket.
 * Admin can edit or delete opening stock. Each change updates the OPENING
 * StockMovement so the stock calculation invariant holds.
 *
 * Invariant:
 *   currentStock = OPENING + PURCHASES - SALES ± ADJUSTMENTS
 *
 * One opening row per (metalId, purityId). After delete, opening can be set again.
 */

import Decimal from "decimal.js";
import { OpeningStock, StockMovement, Metal, Purity, runTransaction } from "@/backend/db";
import { writeAudit } from "./audit-service";
import { assertMetalActive, assertPurityActive } from "./master-service";
import { getCurrentStock, UnauthorizedError } from "./stock-service";
import type { Role } from "@/backend/db/types";

export interface SetOpeningStockInput {
  metalId: string;
  purityId: string;
  /** Passed as string to preserve Decimal precision */
  weightGrams: string;
  effectiveDate: Date;
  notes?: string;
}

export async function setOpeningStock(
  actorId: string,
  actorRole: Role,
  input: SetOpeningStockInput
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("set opening stock");
  }

  const weight = new Decimal(input.weightGrams);
  if (weight.lessThan(0)) throw new Error("Opening stock weight cannot be negative.");

  return runTransaction(async (t) => {
    // Validate master data
    await assertMetalActive(t, input.metalId);
    await assertPurityActive(t, input.purityId, input.metalId);

    // Enforce uniqueness: only one opening stock per (metal, purity)
    const existing = await OpeningStock.findOne({
      where: { metalId: input.metalId, purityId: input.purityId },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (existing) {
      throw new Error(
        `Opening stock already exists for metalId=${input.metalId}, purityId=${input.purityId}. ` +
          `Use a StockAdjustment to correct the balance.`
      );
    }

    // 1. Create OpeningStock record
    const opening = await OpeningStock.create(
      {
        metalId: input.metalId,
        purityId: input.purityId,
        weightGrams: weight.toString(),
        effectiveDate: input.effectiveDate,
        notes: input.notes || null,
        createdById: actorId,
      },
      { transaction: t }
    );

    // 2. Create append-only StockMovement (positive)
    await StockMovement.create(
      {
        metalId: input.metalId,
        purityId: input.purityId,
        movementType: "OPENING",
        weightGrams: weight.toString(),
        openingStockId: opening.id,
        createdById: actorId,
        reference: `Opening stock: ${weight.toFixed(4)}g`,
      },
      { transaction: t }
    );

    // 3. Audit
    await writeAudit(t, {
      action: "CREATE",
      entityType: "OpeningStock",
      entityId: opening.id,
      actorId,
      metalId: input.metalId,
      purityId: input.purityId,
      nextState: { weightGrams: weight.toFixed(4), effectiveDate: input.effectiveDate },
      description: `Opening stock set: ${weight.toFixed(4)}g`,
    });

    return opening.get({ plain: true });
  });
}

export async function getOpeningStock(metalId: string, purityId: string) {
  const opening = await OpeningStock.findOne({
    where: { metalId, purityId },
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
    ],
  });
  return opening ? opening.get({ plain: true }) : null;
}

export interface UpdateOpeningStockInput extends SetOpeningStockInput {
  id: string;
}

export async function updateOpeningStock(
  actorId: string,
  actorRole: Role,
  input: UpdateOpeningStockInput,
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("edit opening stock");
  }

  const weight = new Decimal(input.weightGrams);
  if (weight.lessThan(0)) throw new Error("Opening stock weight cannot be negative.");

  return runTransaction(async (t) => {
    await assertMetalActive(t, input.metalId);
    await assertPurityActive(t, input.purityId, input.metalId);

    const opening = await OpeningStock.findByPk(input.id, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!opening) throw new Error("Opening stock was not found.");

    const previous = {
      metalId: opening.metalId,
      purityId: opening.purityId,
      weightGrams: new Decimal(String(opening.weightGrams)).toFixed(4),
      effectiveDate: opening.effectiveDate,
      notes: opening.notes,
    };

    if (opening.metalId !== input.metalId || opening.purityId !== input.purityId) {
      const clash = await OpeningStock.findOne({
        where: { metalId: input.metalId, purityId: input.purityId },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (clash) {
        throw new Error("Opening stock already exists for that metal and purity.");
      }
    }

    const current = await getCurrentStock(opening.metalId, opening.purityId, t);
    const withoutOpening = current.minus(previous.weightGrams);
    const nextOnOldBucket =
      opening.metalId === input.metalId && opening.purityId === input.purityId
        ? withoutOpening.plus(weight)
        : withoutOpening;
    if (nextOnOldBucket.lessThan(0)) {
      throw new Error("This opening change would make stock negative.");
    }
    if (opening.metalId !== input.metalId || opening.purityId !== input.purityId) {
      const targetCurrent = await getCurrentStock(input.metalId, input.purityId, t);
      if (targetCurrent.plus(weight).lessThan(0)) {
        throw new Error("This opening change would make stock negative.");
      }
    }

    opening.metalId = input.metalId;
    opening.purityId = input.purityId;
    opening.weightGrams = weight.toString();
    opening.effectiveDate = input.effectiveDate;
    opening.notes = input.notes || null;
    await opening.save({ transaction: t });

    const movement = await StockMovement.findOne({
      where: { openingStockId: opening.id, movementType: "OPENING" },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!movement) throw new Error("Opening stock movement was not found.");
    movement.metalId = input.metalId;
    movement.purityId = input.purityId;
    movement.weightGrams = weight.toString();
    movement.reference = `Opening stock: ${weight.toFixed(4)}g`;
    await movement.save({ transaction: t });

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "OpeningStock",
      entityId: opening.id,
      actorId,
      metalId: input.metalId,
      purityId: input.purityId,
      prevState: previous,
      nextState: {
        metalId: input.metalId,
        purityId: input.purityId,
        weightGrams: weight.toFixed(4),
        effectiveDate: input.effectiveDate,
        notes: input.notes || null,
      },
      description: `Opening stock edited: ${weight.toFixed(4)}g`,
    });

    return opening.get({ plain: true });
  });
}

export async function deleteOpeningStock(
  actorId: string,
  actorRole: Role,
  id: string,
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("delete opening stock");
  }

  return runTransaction(async (t) => {
    const opening = await OpeningStock.findByPk(id, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!opening) throw new Error("Opening stock was not found.");

    const weight = new Decimal(String(opening.weightGrams));
    const current = await getCurrentStock(opening.metalId, opening.purityId, t);
    if (current.minus(weight).lessThan(0)) {
      throw new Error("This opening cannot be deleted because later movements already used that metal.");
    }

    await StockMovement.destroy({
      where: { openingStockId: opening.id, movementType: "OPENING" },
      transaction: t,
    });
    await opening.destroy({ transaction: t });

    await writeAudit(t, {
      action: "CANCEL",
      entityType: "OpeningStock",
      entityId: id,
      actorId,
      metalId: opening.metalId,
      purityId: opening.purityId,
      prevState: {
        weightGrams: weight.toFixed(4),
        effectiveDate: opening.effectiveDate,
        notes: opening.notes,
      },
      description: `Opening stock deleted: ${weight.toFixed(4)}g`,
    });

    return { id };
  });
}
