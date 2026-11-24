/**
 * Refine vouchers are a record of the fields visible on the reference screen.
 * No field is derived from another. Loss is stored only when the user enters it.
 * Saving a refine does not write a stock movement: the reference does not
 * establish the grams that leave or enter the vault.
 */

import Decimal from "decimal.js";
import { Op, WhereOptions } from "sequelize";
import { RefineEntry, RefinePLTransfer, Metal, Counterparty, runTransaction } from "@/lib/db";
import { ensureRefineSchema } from "@/lib/db/ensure-refine";
import { writeAudit } from "./audit-service";
import { assertMetalActive, assertPurityActive } from "./master-service";
import { UnauthorizedError } from "./stock-service";
import type { Role } from "@/lib/db/types";

export interface SaveRefineInput {
  voucherNumber: string;
  date: Date;
  metalId: string;
  inputMetalId?: string;
  outputMetalId?: string;
  inputPurityId?: string;
  outputPurityId?: string;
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
  inputWeight?: string;
  refiningCharge?: string;
  reference?: string;
  notes?: string;
}

export interface CreateRefinePLTransferInput {
  refineId: string;
  transferDate: Date;
  amount: string;
  destinationAccount: string;
  reference?: string;
  notes?: string;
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
  { model: RefinePLTransfer, as: "plTransfers" },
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
    if (input.inputMetalId) await assertMetalActive(t, input.inputMetalId);
    if (input.outputMetalId) await assertMetalActive(t, input.outputMetalId);
    if (input.inputPurityId) await assertPurityActive(t, input.inputPurityId, input.inputMetalId || input.metalId);
    if (input.outputPurityId) await assertPurityActive(t, input.outputPurityId, input.outputMetalId || input.metalId);
    const entry = await RefineEntry.create(
      {
        voucherNumber: input.voucherNumber.trim(),
        date: input.date,
        metalId: input.metalId,
        inputMetalId: input.inputMetalId || null,
        outputMetalId: input.outputMetalId || null,
        inputPurityId: input.inputPurityId || null,
        outputPurityId: input.outputPurityId || null,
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
        inputWeight: optionalDecimal(input.inputWeight, 4, "Input weight"),
        refiningCharge: optionalDecimal(input.refiningCharge, 2, "Refining charge"),
        reference: input.reference?.trim() || null,
        notes: input.notes?.trim() || null,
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

/** Records a non-posting, manually approved P/L transfer instruction only. */
export async function createRefinePLTransfer(actorId: string, _actorRole: Role, input: CreateRefinePLTransferInput) {
  await ensureRefineSchema();
  const amount = requiredDecimal(input.amount, 2, "Approved P/L amount");
  if (new Decimal(amount).lte(0)) throw new Error("Approved P/L amount must be greater than zero.");
  if (!input.destinationAccount.trim()) throw new Error("Destination account is required.");
  return runTransaction(async (t) => {
    const refine = await RefineEntry.findByPk(input.refineId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!refine) throw new Error("Refine entry not found.");
    const active = await RefinePLTransfer.findOne({ where: { refineId: refine.id, status: "PENDING_APPROVAL" }, transaction: t, lock: t.LOCK.UPDATE });
    if (active) throw new Error("An active P/L transfer request already exists for this refine entry.");
    const transfer = await RefinePLTransfer.create({
      refineId: refine.id, transferDate: input.transferDate, amount, destinationAccount: input.destinationAccount.trim(),
      status: "PENDING_APPROVAL", reference: input.reference?.trim() || null, notes: input.notes?.trim() || null, createdById: actorId,
    }, { transaction: t });
    await writeAudit(t, { action: "CREATE", entityType: "RefinePLTransfer", entityId: transfer.id, actorId, metalId: refine.metalId,
      nextState: { refineId: refine.id, amount, destinationAccount: transfer.destinationAccount, status: transfer.status },
      description: `Non-posting P/L transfer request for refine ${refine.voucherNumber}` });
    return transfer.get({ plain: true });
  });
}

export async function cancelRefinePLTransfer(actorId: string, actorRole: Role, transferId: string, reason: string) {
  if (actorRole !== "ADMIN") throw new UnauthorizedError("cancel refine P/L transfer");
  if (!reason?.trim()) throw new Error("Cancellation reason is required.");
  await ensureRefineSchema();
  return runTransaction(async (t) => {
    const transfer = await RefinePLTransfer.findByPk(transferId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!transfer) throw new Error("P/L transfer request not found.");
    if (transfer.status !== "PENDING_APPROVAL") throw new Error("Only a pending P/L transfer request can be cancelled.");
    const previous = transfer.get({ plain: true });
    await transfer.update({ status: "CANCELLED", cancelReason: reason.trim(), cancelledAt: new Date() }, { transaction: t });
    await writeAudit(t, { action: "CANCEL", entityType: "RefinePLTransfer", entityId: transfer.id, actorId, prevState: previous as unknown as Record<string, unknown>, nextState: transfer.get({ plain: true }) as unknown as Record<string, unknown>, description: `Cancelled non-posting P/L transfer request ${transfer.id}` });
    return transfer.get({ plain: true });
  });
}
