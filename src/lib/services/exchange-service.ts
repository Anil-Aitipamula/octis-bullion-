/**
 * Exchange vouchers are stored separately from purchase and sale invoices.
 *
 * Actual touch and fine weight are stored as entered. Nothing derives actual
 * touch or fine weight from touch and point.
 *
 * Posted stock uses the entered fine weight, in the item's metal and purity.
 * Exchange and purchase modes receive that fine weight. Sell mode issues it.
 * A cash receipt or payment entered on the voucher is posted as its own cash
 * payment so party outstanding moves by that amount. Making, discount, and
 * charges stay on the voucher and are not turned into a second amount.
 */

import Decimal from "decimal.js";
import { Op, type Transaction } from "sequelize";
import {
  ExchangeEntry,
  ExchangeItem,
  Metal,
  Purity,
  Counterparty,
  StockMovement,
  Payment,
  sequelize,
  runTransaction,
} from "@/lib/db";
import { ensureExchangeSchema } from "@/lib/db/ensure-exchange";
import { writeAudit } from "./audit-service";
import { assertMetalActive, assertPurityActive } from "./master-service";
import { assertSufficientStock, UnauthorizedError } from "./stock-service";
import type { Role } from "@/lib/db/types";
import type { ExchangeMode, ExchangeEntryAttributes } from "@/lib/db/models/ExchangeEntry";

export interface ExchangeLineInput {
  itemCode?: string;
  itemName?: string;
  metalId?: string;
  purityId?: string;
  grossWeight: string;
  touch?: string;
  point?: string;
  actualTouch?: string;
  fineWeight?: string;
  applicableRate?: string;
  metalValue?: string;
}

export interface SaveExchangeInput {
  id?: string;
  voucherNumber: string;
  date: Date;
  metalId: string;
  purityId?: string;
  counterpartyId?: string;
  partyName: string;
  contactNumber?: string;
  ledgerAction?: string;
  mode: ExchangeMode;
  makingType?: string;
  makingAmount?: string;
  purchaseRate?: string;
  purchaseDiscount?: string;
  purchaseReceipt?: string;
  sellRate?: string;
  sellDiscount?: string;
  sellCharges?: string;
  sellReceipt?: string;
  items: ExchangeLineInput[];
}

interface PreparedLine {
  itemCode: string | null;
  itemName: string | null;
  gross: Decimal;
  touch: Decimal | null;
  point: Decimal | null;
  actualTouch: Decimal | null;
  fine: Decimal | null;
  metalId: string | null;
  purityId: string | null;
  applicableRate: Decimal | null;
  metalValue: Decimal | null;
}

function optionalDecimal(value: string | undefined, scale: number, label: string) {
  if (value == null || value.trim() === "") return null;
  const parsed = new Decimal(value);
  if (parsed.isNegative()) throw new Error(`${label} cannot be negative.`);
  return parsed.toDecimalPlaces(scale);
}

function prepareLines(items: ExchangeLineInput[]): PreparedLine[] {
  if (items.length === 0) throw new Error("Add at least one item.");
  return items.map((item, index) => {
    const gross = new Decimal(item.grossWeight);
    if (gross.lessThanOrEqualTo(0)) throw new Error(`Item ${index + 1} gross weight must be positive.`);
    return {
      itemCode: item.itemCode?.trim() || null,
      itemName: item.itemName?.trim() || null,
      gross,
      touch: optionalDecimal(item.touch, 4, "Touch"),
      point: optionalDecimal(item.point, 4, "Point"),
      actualTouch: optionalDecimal(item.actualTouch, 4, "Actual touch"),
      fine: optionalDecimal(item.fineWeight, 4, "Fine weight"),
      metalId: item.metalId?.trim() || null,
      purityId: item.purityId?.trim() || null,
      applicableRate: optionalDecimal(item.applicableRate, 4, "Applicable rate"),
      metalValue: optionalDecimal(item.metalValue, 2, "Metal value"),
    };
  });
}

function totals(lines: PreparedLine[]) {
  const gross = lines.reduce((sum, line) => sum.plus(line.gross), new Decimal(0));
  const fines = lines.filter((line) => line.fine != null);
  const fine = fines.length > 0
    ? fines.reduce((sum, line) => sum.plus(line.fine || 0), new Decimal(0))
    : null;
  return {
    grossWeight: gross.toFixed(4),
    fineWeight: fine ? fine.toFixed(4) : null,
  };
}

function moneyFields(input: SaveExchangeInput) {
  return {
    makingAmount: optionalDecimal(input.makingAmount, 2, "Making amount")?.toFixed(2) ?? null,
    purchaseRate: optionalDecimal(input.purchaseRate, 4, "Purchase rate")?.toFixed(4) ?? null,
    purchaseDiscount: optionalDecimal(input.purchaseDiscount, 2, "Purchase discount")?.toFixed(2) ?? null,
    purchaseReceipt: optionalDecimal(input.purchaseReceipt, 2, "Purchase receipt")?.toFixed(2) ?? null,
    sellRate: optionalDecimal(input.sellRate, 4, "Sell rate")?.toFixed(4) ?? null,
    sellDiscount: optionalDecimal(input.sellDiscount, 2, "Sell discount")?.toFixed(2) ?? null,
    sellCharges: optionalDecimal(input.sellCharges, 2, "Sell charges")?.toFixed(2) ?? null,
    sellReceipt: optionalDecimal(input.sellReceipt, 2, "Sell receipt")?.toFixed(2) ?? null,
  };
}

const include = [
  { model: Metal, as: "metal", attributes: ["id", "name", "code"] },
  { model: Purity, as: "purity", attributes: ["id", "label", "fineness"] },
  { model: Counterparty, as: "counterparty", attributes: ["id", "name", "phone"] },
  { model: ExchangeItem, as: "items" },
];

async function reload(id: string, t?: import("sequelize").Transaction) {
  const row = await ExchangeEntry.findByPk(id, { include, transaction: t });
  const plain = row!.get({ plain: true }) as ExchangeEntryAttributes;
  plain.items = (plain.items || []).slice().sort((a, b) => a.lineNumber - b.lineNumber);
  return plain;
}

export async function listExchanges() {
  await ensureExchangeSchema();
  const rows = await ExchangeEntry.findAll({
    include,
    order: [["date", "DESC"], ["createdAt", "DESC"]],
  });
  return rows.map((row) => {
    const plain = row.get({ plain: true }) as ExchangeEntryAttributes;
    plain.items = (plain.items || []).slice().sort((a, b) => a.lineNumber - b.lineNumber);
    return plain;
  });
}

export async function saveExchange(actorId: string, _actorRole: Role, input: SaveExchangeInput) {
  await ensureExchangeSchema();
  const lines = prepareLines(input.items);
  const header = totals(lines);
  const amounts = moneyFields(input);

  return runTransaction(async (t) => {
    await assertMetalActive(t, input.metalId);
    if (input.purityId) await assertPurityActive(t, input.purityId, input.metalId);
    for (const line of lines) {
      if (line.metalId) await assertMetalActive(t, line.metalId);
      if (line.purityId) await assertPurityActive(t, line.purityId, line.metalId || input.metalId);
    }

    const values = {
      voucherNumber: input.voucherNumber.trim(),
      date: input.date,
      metalId: input.metalId,
      purityId: input.purityId || null,
      counterpartyId: input.counterpartyId || null,
      partyName: input.partyName.trim(),
      contactNumber: input.contactNumber?.trim() || null,
      ledgerAction: input.ledgerAction?.trim() || null,
      mode: input.mode,
      makingType: input.makingType?.trim() || null,
      ...amounts,
      grossWeight: header.grossWeight,
      fineWeight: header.fineWeight,
    };

    let entry: ExchangeEntry;
    if (input.id) {
      const existing = await ExchangeEntry.findByPk(input.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!existing) throw new Error("Exchange not found.");
      if (existing.status !== "DRAFT") throw new Error("Only a draft exchange can be edited.");
      await existing.update(values, { transaction: t });
      await ExchangeItem.destroy({ where: { exchangeId: existing.id }, transaction: t });
      entry = existing;
    } else {
      entry = await ExchangeEntry.create(
        { ...values, status: "DRAFT", createdById: actorId },
        { transaction: t }
      );
    }

    await ExchangeItem.bulkCreate(
      lines.map((line, index) => ({
        exchangeId: entry.id,
        lineNumber: index + 1,
        itemCode: line.itemCode,
        itemName: line.itemName,
        metalId: line.metalId,
        purityId: line.purityId,
        grossWeight: line.gross.toFixed(4),
        touch: line.touch ? line.touch.toFixed(4) : null,
        point: line.point ? line.point.toFixed(4) : null,
        actualTouch: line.actualTouch ? line.actualTouch.toFixed(4) : null,
        fineWeight: line.fine ? line.fine.toFixed(4) : null,
        applicableRate: line.applicableRate ? line.applicableRate.toFixed(4) : null,
        metalValue: line.metalValue ? line.metalValue.toFixed(2) : null,
      })),
      { transaction: t }
    );

    await writeAudit(t, {
      action: input.id ? "UPDATE" : "CREATE",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      metalId: input.metalId,
      purityId: input.purityId,
      nextState: { status: "DRAFT", voucherNumber: entry.voucherNumber, mode: input.mode },
      description: `Exchange draft ${input.id ? "updated" : "created"}: ${entry.voucherNumber}`,
    });

    return reload(entry.id, t);
  });
}

function postedFineWeight(item: ExchangeItem) {
  if (item.fineWeight == null || String(item.fineWeight).trim() === "") {
    throw new Error(`Line ${item.lineNumber} needs a fine weight before posting. Actual touch is stored as entered and is not calculated.`);
  }
  const fine = new Decimal(item.fineWeight.toString());
  if (fine.lessThanOrEqualTo(0)) throw new Error(`Line ${item.lineNumber} fine weight must be positive.`);
  return fine;
}

async function nextPaymentNumber(type: "PAYMENT_MADE" | "PAYMENT_RECEIVED", t: Transaction) {
  const prefix = type === "PAYMENT_RECEIVED" ? "REC" : "PAY";
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const count = await Payment.count({
    where: { paymentNumber: { [Op.like]: `${prefix}-${dateStr}-%` } },
    transaction: t,
  });
  return `${prefix}-${dateStr}-${String(count + 1).padStart(4, "0")}`;
}

async function postExchangeCash(t: Transaction, entry: ExchangeEntry, actorId: string) {
  if (!entry.counterpartyId) return;
  const legs: Array<{ type: "PAYMENT_MADE" | "PAYMENT_RECEIVED"; amount: Decimal }> = [];
  const paid = new Decimal(entry.purchaseReceipt || 0);
  const received = new Decimal(entry.sellReceipt || 0);
  if ((entry.mode === "PURCHASE" || entry.mode === "EXCHANGE") && paid.greaterThan(0)) {
    legs.push({ type: "PAYMENT_MADE", amount: paid });
  }
  if ((entry.mode === "SELL" || entry.mode === "EXCHANGE") && received.greaterThan(0)) {
    legs.push({ type: "PAYMENT_RECEIVED", amount: received });
  }
  for (const leg of legs) {
    await Payment.create({
      paymentNumber: await nextPaymentNumber(leg.type, t),
      type: leg.type,
      counterpartyId: entry.counterpartyId,
      partyName: entry.partyName,
      date: entry.date,
      amount: leg.amount.toFixed(2),
      paymentMode: "CASH",
      referenceNumber: `EX-${entry.id}`,
      status: "POSTED",
      notes: `Cash on exchange ${entry.voucherNumber}`,
      createdById: actorId,
    }, { transaction: t });
  }
}

export async function postExchange(actorId: string, _actorRole: Role, exchangeId: string) {
  await ensureExchangeSchema();
  return runTransaction(async (t) => {
    const entry = await ExchangeEntry.findByPk(exchangeId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!entry) throw new Error("Exchange not found.");
    if (entry.status !== "DRAFT") throw new Error(`Exchange is ${entry.status} and cannot be posted.`);

    const items = await ExchangeItem.findAll({
      where: { exchangeId: entry.id },
      order: [["lineNumber", "ASC"]],
      transaction: t,
    });
    if (items.length === 0) throw new Error("Exchange has no items.");

    const existing = await StockMovement.count({
      where: {
        exchangeId: entry.id,
        movementType: ["EXCHANGE_RECEIPT", "EXCHANGE_ISSUE"],
      },
      transaction: t,
    });
    if (existing > 0) throw new Error("This exchange already has stock movements.");

    const incoming = entry.mode === "EXCHANGE" || entry.mode === "PURCHASE";
    const buckets = new Map<string, Decimal>();
    for (const item of items) {
      const fine = postedFineWeight(item);
      const metalId = item.metalId || entry.metalId;
      const purityId = item.purityId || entry.purityId;
      if (!purityId) throw new Error("Select a purity for every item before posting. Stock is kept by metal and purity.");
      await assertMetalActive(t, metalId);
      await assertPurityActive(t, purityId, metalId);
      if (!incoming) {
        const key = `${metalId}:${purityId}`;
        buckets.set(key, (buckets.get(key) || new Decimal(0)).plus(fine));
      }
    }
    if (!incoming) for (const [key, required] of buckets) {
      const [metalId, purityId] = key.split(":");
      await assertSufficientStock(t, metalId, purityId, required);
    }
    for (const item of items) {
      const fine = postedFineWeight(item);
      const metalId = item.metalId || entry.metalId;
      const purityId = item.purityId || entry.purityId!;
      await StockMovement.create(
        {
          metalId,
          purityId,
          movementType: incoming ? "EXCHANGE_RECEIPT" : "EXCHANGE_ISSUE",
          weightGrams: incoming ? fine.toFixed(4) : fine.negated().toFixed(4),
          exchangeId: entry.id,
          createdById: actorId,
          reference: `Exchange ${entry.voucherNumber} line ${item.lineNumber} fine weight`,
        },
        { transaction: t }
      );
    }
    await postExchangeCash(t, entry, actorId);

    entry.status = "POSTED";
    await entry.save({ transaction: t });
    await writeAudit(t, {
      action: "POST",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      metalId: entry.metalId,
      purityId: entry.purityId || undefined,
      prevState: { status: "DRAFT" },
      nextState: { status: "POSTED", mode: entry.mode },
      description: `Exchange posted: ${entry.voucherNumber} (${entry.mode})`,
    });
    return reload(entry.id, t);
  });
}

export async function deleteExchangeDraft(actorId: string, _actorRole: Role, exchangeId: string) {
  await ensureExchangeSchema();
  return runTransaction(async (t) => {
    const entry = await ExchangeEntry.findByPk(exchangeId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!entry) throw new Error("Exchange not found.");
    if (entry.status !== "DRAFT") throw new Error("Only a draft can be deleted. Posted exchanges are cancelled.");
    entry.status = "CANCELLED";
    entry.cancelReason = "Deleted before posting";
    entry.cancelledAt = new Date();
    await entry.save({ transaction: t });
    await writeAudit(t, {
      action: "CANCEL",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      nextState: { status: "CANCELLED" },
      description: `Exchange draft deleted: ${entry.voucherNumber}`,
    });
    return entry.get({ plain: true });
  });
}

export async function cancelExchange(actorId: string, actorRole: Role, exchangeId: string, reason: string) {
  if (actorRole !== "ADMIN") throw new UnauthorizedError("cancel exchange");
  if (!reason?.trim()) throw new Error("Cancellation reason is required.");
  await ensureExchangeSchema();

  return runTransaction(async (t) => {
    const entry = await ExchangeEntry.findByPk(exchangeId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!entry) throw new Error("Exchange not found.");
    if (entry.status !== "POSTED") throw new Error("Only a posted exchange can be cancelled.");

    const movements = await StockMovement.findAll({
      where: {
        exchangeId: entry.id,
        movementType: ["EXCHANGE_RECEIPT", "EXCHANGE_ISSUE"],
      },
      transaction: t,
    });

    entry.status = "CANCELLED";
    entry.cancelReason = reason.trim();
    entry.cancelledAt = new Date();
    await entry.save({ transaction: t });

    await sequelize.query(
      `UPDATE payment SET status = 'CANCELLED', cancel_reason = :reason, cancelled_at = :cancelledAt WHERE reference_number = :reference AND status = 'POSTED'`,
      { replacements: { reason: reason.trim(), cancelledAt: new Date(), reference: `EX-${entry.id}` }, transaction: t }
    );

    for (const movement of movements) {
      const weight = new Decimal(movement.weightGrams.toString()).abs();
      const receipt = movement.movementType === "EXCHANGE_RECEIPT";
      await StockMovement.create(
        {
          metalId: movement.metalId,
          purityId: movement.purityId,
          movementType: receipt ? "EXCHANGE_RECEIPT_CANCEL" : "EXCHANGE_ISSUE_CANCEL",
          weightGrams: receipt ? weight.negated().toFixed(4) : weight.toFixed(4),
          exchangeId: entry.id,
          createdById: actorId,
          reference: `Cancel of exchange ${entry.voucherNumber}: ${reason.trim()}`,
        },
        { transaction: t }
      );
    }

    await writeAudit(t, {
      action: "CANCEL",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      metalId: entry.metalId,
      purityId: entry.purityId || undefined,
      prevState: { status: "POSTED" },
      nextState: { status: "CANCELLED" },
      description: `Exchange cancelled: ${entry.voucherNumber}`,
    });
    return reload(entry.id, t);
  });
}
