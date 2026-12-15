import Decimal from "decimal.js";
import { Op, type Transaction } from "sequelize";
import { AuditLog, Counterparty, Metal, Purity, Sale, sequelize } from "@/backend/db";
import { OperationalRecord } from "@/backend/db/models/OperationalRecord";
import { ensureOperationalSchema } from "@/backend/db/ensure-operational";
import { createSale } from "./sale-service";
import type { Role } from "@/backend/db/types";
import { UnauthorizedError } from "./stock-service";
import { nextEventOrder } from "@/shared/domain/event-order";
import { shopCalendarDay, shopDayEnd, shopDayStart } from "@/shared/utils/dates";

export const DESK_KINDS = {
  order: "Customer order",
  estimate: "Estimate",
  service: "Service book",
  asset: "Asset",
  token: "Token",
  scheme: "Scheme reference",
  reminder: "Reminder",
  urd: "URD",
  scm: "SCM book",
  attendance: "Attendance",
  message: "Messenger note",
} as const;

export type DeskKind = keyof typeof DESK_KINDS;

export const KIND_STATUSES: Record<DeskKind, string[]> = {
  order: ["OPEN", "PARTIAL", "FULFILLED", "CANCELLED"],
  estimate: ["OPEN", "CONVERTED", "CANCELLED"],
  service: ["RECEIVED", "IN_PROGRESS", "READY", "DELIVERED", "CANCELLED"],
  asset: ["ACTIVE", "DISPOSED"],
  token: ["WAITING", "SERVING", "DONE", "CANCELLED"],
  scheme: ["OPEN", "CLOSED"],
  reminder: ["OPEN", "DONE"],
  urd: ["OPEN", "RECORDED"],
  scm: ["OPEN"],
  attendance: ["PRESENT", "ABSENT"],
  message: ["OPEN", "READ"],
};

const TERMINAL = new Set(["CANCELLED", "FULFILLED", "CONVERTED", "DELIVERED", "DISPOSED", "DONE", "CLOSED", "RECORDED", "READ"]);

export interface RecordInput {
  kind: string;
  date: string;
  partyName?: string;
  counterpartyId?: string;
  title?: string;
  detail?: string;
  weight?: string;
  amount?: string;
  dueDate?: string;
  metalId?: string;
  purityId?: string;
  ratePerGram?: string;
  status?: string;
}

export interface RecordFilters {
  q?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}

function assertKind(kind: string): asserts kind is DeskKind {
  if (!DESK_KINDS[kind as DeskKind]) throw new Error("Unknown register");
}

function asKind(kind: string): DeskKind {
  assertKind(kind);
  return kind;
}

function money(value: string | undefined, label: string) {
  if (value == null || value.trim() === "") return null;
  const parsed = new Decimal(value);
  if (parsed.isNegative()) throw new Error(`${label} cannot be negative.`);
  return parsed;
}

function isPg() {
  return sequelize.getDialect() === "postgres";
}

async function addEvent(t: Transaction | undefined, input: {
  recordId: string; action: string; previousStatus?: string | null; newStatus?: string | null;
  detail?: string | null; saleId?: string | null; weight?: string | null; actorId: string;
}) {
  await sequelize.query(
    isPg()
      ? `INSERT INTO operational_event (id, "recordId", action, "previousStatus", "newStatus", detail, "saleId", weight, "actorId", "sortKey", "createdAt")
         VALUES (:id, :recordId, :action, :previousStatus, :newStatus, :detail, :saleId, :weight, :actorId, :sortKey, :createdAt)`
      : `INSERT INTO operational_event (id, recordId, action, previousStatus, newStatus, detail, saleId, weight, actorId, sortKey, createdAt)
         VALUES (:id, :recordId, :action, :previousStatus, :newStatus, :detail, :saleId, :weight, :actorId, :sortKey, :createdAt)`,
    { replacements: { id: crypto.randomUUID(), createdAt: new Date(), sortKey: nextEventOrder(), previousStatus: null, newStatus: null, detail: null, saleId: null, weight: null, ...input }, transaction: t }
  );
}

export async function listOperationalRecords(kind: string, filters: RecordFilters = {}) {
  assertKind(kind);
  await ensureOperationalSchema();
  const where: Record<string, unknown> = { kind };
  if (filters.status) where.status = filters.status;
  if (filters.dateFrom || filters.dateTo) {
    where.date = {
      ...(filters.dateFrom ? { [Op.gte]: shopDayStart(filters.dateFrom) } : {}),
      ...(filters.dateTo ? { [Op.lte]: shopDayEnd(filters.dateTo) } : {}),
    };
  }
  if (filters.q?.trim()) {
    const q = `%${filters.q.trim()}%`;
    where[Op.or as unknown as string] = [
      { recordNumber: { [Op.like]: q } },
      { partyName: { [Op.like]: q } },
      { title: { [Op.like]: q } },
      { detail: { [Op.like]: q } },
    ];
  }
  return OperationalRecord.findAll({ where, order: [["date", "DESC"], ["createdAt", "DESC"]] });
}

export async function recordHistory(recordId: string) {
  await ensureOperationalSchema();
  const [rows] = await sequelize.query(
    isPg()
      ? `SELECT id, action, "previousStatus", "newStatus", detail, "saleId", weight, "actorId", "createdAt" FROM operational_event WHERE "recordId" = :recordId ORDER BY "sortKey" ASC, "createdAt" ASC`
      : `SELECT id, action, previousStatus, newStatus, detail, saleId, weight, actorId, createdAt FROM operational_event WHERE recordId = :recordId ORDER BY sortKey ASC, createdAt ASC`,
    { replacements: { recordId } }
  );
  return rows as Array<{ id: string; action: string; previousStatus: string | null; newStatus: string | null; detail: string | null; saleId: string | null; weight: string | null; actorId: string; createdAt: Date }>;
}

export async function createOperationalRecord(actorId: string, input: RecordInput) {
  const kind = asKind(input.kind);
  await ensureOperationalSchema();
  const statuses = KIND_STATUSES[kind];
  const status = input.status || statuses[0];
  if (!statuses.includes(status) || status === "CONVERTED" || status === "FULFILLED" || status === "PARTIAL") {
    throw new Error("Choose a starting status for this register.");
  }
  const weight = money(input.weight, "Weight");
  const amount = money(input.amount, "Amount");
  const rate = money(input.ratePerGram, "Rate");
  if (input.metalId) {
    const metal = await Metal.findByPk(input.metalId);
    if (!metal) throw new Error("Metal not found");
  }
  if (input.purityId) await Purity.findByPk(input.purityId);
  if ((input.kind === "estimate" || input.kind === "order") && weight && rate && amount) {
    const expected = weight.times(rate).toDecimalPlaces(2);
    if (!expected.equals(amount.toDecimalPlaces(2))) {
      throw new Error("Amount must equal weight × rate. No other charge is applied.");
    }
  }
  return sequelize.transaction(async (t) => {
    const row = await OperationalRecord.create({
      kind: input.kind,
      recordNumber: `${input.kind.slice(0, 3).toUpperCase()}-${Date.now()}`,
      date: new Date(input.date),
      partyName: input.partyName?.trim() || null,
      counterpartyId: input.counterpartyId || null,
      status,
      title: input.title?.trim() || null,
      detail: input.detail?.trim() || null,
      weight: weight ? weight.toFixed(4) : null,
      amount: amount ? amount.toFixed(2) : null,
      dueDate: input.dueDate || null,
      metalId: input.metalId || null,
      purityId: input.purityId || null,
      ratePerGram: rate ? rate.toFixed(4) : null,
      fulfilledWeight: "0.0000",
      createdById: actorId,
    }, { transaction: t });
    await addEvent(t, { recordId: row.id, action: "CREATE", newStatus: status, actorId });
    await AuditLog.create({ action: "CREATE", entityType: "OPERATIONAL", entityId: row.id, actorId, nextState: { kind, status }, description: `${DESK_KINDS[kind]} ${row.recordNumber} created` }, { transaction: t });
    return row;
  });
}

export async function updateOperationalRecord(actorId: string, actorRole: Role, id: string, input: RecordInput) {
  const kind = asKind(input.kind);
  await ensureOperationalSchema();
  return sequelize.transaction(async (t) => {
    const row = await OperationalRecord.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row || row.kind !== input.kind) throw new Error("Record not found");
    if (row.linkedSaleId) throw new Error("A converted estimate cannot be edited.");
    if (new Decimal(row.fulfilledWeight || 0).greaterThan(0)) throw new Error("An order with a fulfilment cannot be edited.");
    if (input.status === "CANCELLED" && actorRole !== "ADMIN") throw new UnauthorizedError("cancel this record");
    if (input.status && !KIND_STATUSES[kind].includes(input.status)) throw new Error("That status is not used on this register.");
    const previous = row.status;
    const weight = money(input.weight, "Weight");
    const amount = money(input.amount, "Amount");
    const rate = money(input.ratePerGram, "Rate");
    if ((kind === "estimate" || kind === "order") && weight && rate && amount && !weight.times(rate).toDecimalPlaces(2).equals(amount.toDecimalPlaces(2))) {
      throw new Error("Amount must equal weight × rate. No other charge is applied.");
    }
    await row.update({
      date: new Date(input.date),
      partyName: input.partyName?.trim() || null,
      counterpartyId: input.counterpartyId || null,
      title: input.title?.trim() || null,
      detail: input.detail?.trim() || null,
      weight: weight ? weight.toFixed(4) : null,
      amount: amount ? amount.toFixed(2) : null,
      dueDate: input.dueDate || null,
      metalId: input.metalId || null,
      purityId: input.purityId || null,
      ratePerGram: rate ? rate.toFixed(4) : null,
      status: input.status || row.status,
    }, { transaction: t });
    if (row.status !== previous) {
      await addEvent(t, { recordId: row.id, action: "STATUS", previousStatus: previous, newStatus: row.status, actorId });
    } else {
      await addEvent(t, { recordId: row.id, action: "EDIT", previousStatus: previous, newStatus: row.status, actorId });
    }
    await AuditLog.create({ action: "UPDATE", entityType: "OPERATIONAL", entityId: row.id, actorId, prevState: { status: previous }, nextState: { status: row.status }, description: `${row.recordNumber} updated` }, { transaction: t });
    return row;
  });
}

export async function convertEstimate(actorId: string, id: string) {
  await ensureOperationalSchema();
  return sequelize.transaction(async (t) => {
    const row = await OperationalRecord.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row || row.kind !== "estimate") throw new Error("Estimate not found");
    if (row.linkedSaleId) throw new Error("This estimate is already linked to a sale.");
    if (row.status === "CANCELLED") throw new Error("A cancelled estimate cannot be converted.");
    if (!row.counterpartyId || !row.metalId || !row.purityId || !row.weight || !row.ratePerGram) {
      throw new Error("Party, metal, purity, weight and rate are required before conversion.");
    }
    const party = await Counterparty.findByPk(row.counterpartyId, { transaction: t });
    if (!party) throw new Error("Party not found");
    const sale = await createSale(actorId, "STAFF", {
      invoiceNumber: `EST-${row.recordNumber}`,
      date: new Date(),
      buyerName: party.name,
      counterpartyId: party.id,
      paymentMode: "CASH",
      notes: `Converted from estimate ${row.recordNumber}. Not posted.`,
      items: [{
        metalId: row.metalId,
        purityId: row.purityId,
        weightGrams: String(row.weight),
        ratePerGram: String(row.ratePerGram),
        itemName: row.title || row.recordNumber,
      }],
    });
    const previous = row.status;
    row.linkedSaleId = sale.id;
    row.status = "CONVERTED";
    await row.save({ transaction: t });
    await addEvent(t, { recordId: row.id, action: "CONVERT", previousStatus: previous, newStatus: "CONVERTED", saleId: sale.id, weight: String(row.weight), actorId, detail: sale.invoiceNumber });
    return { record: row, saleId: sale.id, invoiceNumber: sale.invoiceNumber };
  });
}

export async function fulfilOrder(actorId: string, orderId: string, saleId: string, weightGrams: string) {
  await ensureOperationalSchema();
  const quantity = new Decimal(weightGrams);
  if (quantity.lessThanOrEqualTo(0)) throw new Error("Fulfilment weight must be positive.");
  return sequelize.transaction(async (t) => {
    const row = await OperationalRecord.findByPk(orderId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row || row.kind !== "order") throw new Error("Order not found");
    if (!row.weight) throw new Error("The order needs a weight before it can be fulfilled.");
    const sale = await Sale.findByPk(saleId, { transaction: t });
    if (!sale || sale.status !== "POSTED") throw new Error("Fulfil an order from a posted sale.");
    if (row.counterpartyId && sale.counterpartyId !== row.counterpartyId) throw new Error("The sale party does not match the order.");
    const [existing] = await sequelize.query(
      isPg()
        ? `SELECT id FROM operational_link WHERE "recordId" = :recordId AND "saleId" = :saleId AND status = 'ACTIVE'`
        : `SELECT id FROM operational_link WHERE recordId = :recordId AND saleId = :saleId AND status = 'ACTIVE'`,
      { replacements: { recordId: row.id, saleId }, transaction: t }
    );
    if ((existing as unknown[]).length > 0) throw new Error("This sale is already fulfilling the order.");
    const fulfilled = new Decimal(row.fulfilledWeight || 0);
    const remaining = new Decimal(row.weight).minus(fulfilled);
    if (quantity.greaterThan(remaining)) throw new Error("Fulfilment exceeds the remaining order weight.");
    const next = fulfilled.plus(quantity);
    const previous = row.status;
    row.fulfilledWeight = next.toFixed(4);
    row.status = next.equals(row.weight) ? "FULFILLED" : "PARTIAL";
    await row.save({ transaction: t });
    await sequelize.query(
      isPg()
        ? `INSERT INTO operational_link (id, "recordId", "saleId", weight, status, "actorId", "createdAt") VALUES (:id, :recordId, :saleId, :weight, 'ACTIVE', :actorId, :createdAt)`
        : `INSERT INTO operational_link (id, recordId, saleId, weight, status, actorId, createdAt) VALUES (:id, :recordId, :saleId, :weight, 'ACTIVE', :actorId, :createdAt)`,
      { replacements: { id: crypto.randomUUID(), recordId: row.id, saleId, weight: quantity.toFixed(4), actorId, createdAt: new Date() }, transaction: t }
    );
    await addEvent(t, { recordId: row.id, action: "FULFIL", previousStatus: previous, newStatus: row.status, saleId, weight: quantity.toFixed(4), actorId, detail: sale.invoiceNumber });
    return row;
  });
}

export function recordsToCsv(rows: OperationalRecord[]) {
  const header = ["Number", "Date", "Party", "Title", "Status", "Weight", "Fulfilled", "Amount", "Linked sale"];
  const body = rows.map((row) => [row.recordNumber, shopCalendarDay(new Date(row.date)), row.partyName || "", row.title || "", row.status, row.weight || "", row.fulfilledWeight || "", row.amount || "", row.linkedSaleId || ""].map((cell) => `"${String(cell).replace(/"/g, "\"\"")}"`).join(","));
  return [header.join(","), ...body].join("\n");
}

export { TERMINAL };
