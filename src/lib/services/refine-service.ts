/**
 * Refine vouchers are a record of the fields visible on the reference screen.
 * No field is derived from another. Loss is stored only when the user enters it.
 * Saving a refine does not write a stock movement: the reference does not
 * establish the grams that leave or enter the vault.
 */

import Decimal from "decimal.js";
import { Op, WhereOptions } from "sequelize";
import { RefineEntry, Metal, Counterparty, runTransaction } from "@/lib/db";
import { ensureRefineSchema } from "@/lib/db/ensure-refine";
import { writeAudit } from "./audit-service";
import { assertMetalActive } from "./master-service";
import type { Role } from "@/lib/db/types";

export interface SaveRefineInput {
  voucherNumber: string;
  date: Date;
  metalId: string;
  counterpartyId?: string;
  partyName: string;
  contactNumber?: string;
  itemCode?: string;
  itemName?: string;
  outWeight: string;
  outFine: string;
  touch: string;
  inFine: string;
  actualTouch?: string;
  actualFine?: string;
  loss?: string;
}

function requiredDecimal(value: string, scale: number, label: string) {
  const parsed = new Decimal(value);
  if (parsed.isNegative()) throw new Error(`${label} cannot be negative.`);
  return parsed.toDecimalPlaces(scale).toFixed(scale);
}

function optionalDecimal(value: string | undefined, scale: number, label: string) {
  if (value == null || value.trim() === "") return null;
  return requiredDecimal(value, scale, label);
}

const include = [
  { model: Metal, as: "metal", attributes: ["id", "name", "code"] },
  { model: Counterparty, as: "counterparty", attributes: ["id", "name", "phone"] },
];

export async function listRefines(filters?: { dateFrom?: string; dateTo?: string; search?: string }) {
  await ensureRefineSchema();
  const and: WhereOptions[] = [];
  if (filters?.dateFrom || filters?.dateTo) {
    and.push({
      date: {
        ...(filters.dateFrom ? { [Op.gte]: new Date(`${filters.dateFrom}T00:00:00`) } : {}),
        ...(filters.dateTo ? { [Op.lte]: new Date(`${filters.dateTo}T23:59:59`) } : {}),
      },
    });
  }
  const query = filters?.search?.trim();
  if (query) {
    const like = `%${query}%`;
    and.push({
      [Op.or]: [
        { voucherNumber: { [Op.like]: like } },
        { partyName: { [Op.like]: like } },
        { contactNumber: { [Op.like]: like } },
        { itemCode: { [Op.like]: like } },
        { itemName: { [Op.like]: like } },
      ],
    });
  }
  const rows = await RefineEntry.findAll({
    where: and.length > 0 ? { [Op.and]: and } : undefined,
    include,
    order: [["date", "DESC"], ["createdAt", "DESC"]],
  });
  return rows.map((row) => row.get({ plain: true }));
}

export async function saveRefine(actorId: string, _actorRole: Role, input: SaveRefineInput) {
  await ensureRefineSchema();
  return runTransaction(async (t) => {
    await assertMetalActive(t, input.metalId);
    const entry = await RefineEntry.create(
      {
        voucherNumber: input.voucherNumber.trim(),
        date: input.date,
        metalId: input.metalId,
        counterpartyId: input.counterpartyId || null,
        partyName: input.partyName.trim(),
        contactNumber: input.contactNumber?.trim() || null,
        itemCode: input.itemCode?.trim() || null,
        itemName: input.itemName?.trim() || null,
        outWeight: requiredDecimal(input.outWeight, 4, "Out weight"),
        outFine: requiredDecimal(input.outFine, 4, "Out fine"),
        touch: requiredDecimal(input.touch, 4, "Touch"),
        inFine: requiredDecimal(input.inFine, 4, "In fine"),
        actualTouch: optionalDecimal(input.actualTouch, 4, "Actual touch"),
        actualFine: optionalDecimal(input.actualFine, 4, "Actual fine"),
        loss: optionalDecimal(input.loss, 4, "Loss"),
        createdById: actorId,
      },
      { transaction: t }
    );
    await writeAudit(t, {
      action: "CREATE",
      entityType: "Refine",
      entityId: entry.id,
      actorId,
      metalId: input.metalId,
      nextState: { voucherNumber: entry.voucherNumber },
      description: `Refine saved: ${entry.voucherNumber}`,
    });
    const reloaded = await RefineEntry.findByPk(entry.id, { include, transaction: t });
    return reloaded!.get({ plain: true });
  });
}
