import Decimal from "decimal.js";
import { Op, type Transaction, type WhereOptions } from "sequelize";
import { AuditLog, PartyWriteOff } from "@/backend/db";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import type { PartyWriteOffBook } from "@/backend/db/models/PartyWriteOff";
import { VOUCHER_PREFIX, VOUCHER_SEQUENCE_START } from "@/shared/voucher/prefixes";

export async function nextWriteOffNumber(date: Date, t: Transaction): Promise<string> {
  const yy = String(date.getFullYear()).slice(-2);
  const prefix = `${VOUCHER_PREFIX.WRITE_OFF}-${yy}-`;
  const rows = await PartyWriteOff.findAll({
    attributes: ["writeOffNumber"],
    transaction: t,
  });
  let max = VOUCHER_SEQUENCE_START - 1;
  for (const row of rows) {
    const num = String(row.writeOffNumber || "");
    if (!num.startsWith(prefix)) continue;
    const seq = parseInt(num.slice(prefix.length), 10);
    if (Number.isFinite(seq) && seq > max) max = seq;
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

export async function createDocWriteOffInTransaction(
  t: Transaction,
  opts: {
    counterpartyId: string;
    book: PartyWriteOffBook;
    amount: Decimal | string | number;
    actorId: string;
    date?: Date;
    saleId?: string | null;
    purchaseId?: string | null;
    exchangeId?: string | null;
    paymentId?: string | null;
    reason?: string | null;
  },
): Promise<PartyWriteOff> {
  await ensurePartyCreditSchema();
  const amt = new Decimal(opts.amount || 0).toDecimalPlaces(2);
  if (amt.lte(0)) throw new Error("Write-off amount must be greater than zero.");

  const date = opts.date || new Date();
  const writeOffNumber = await nextWriteOffNumber(date, t);
  const reasonText = opts.reason?.trim() || "Write-off";

  const writeOff = await PartyWriteOff.create(
    {
      writeOffNumber,
      counterpartyId: opts.counterpartyId,
      book: opts.book,
      amount: amt.toFixed(2),
      date,
      saleId: opts.saleId || null,
      purchaseId: opts.purchaseId || null,
      exchangeId: opts.exchangeId || null,
      paymentId: opts.paymentId || null,
      reason: reasonText,
      status: "POSTED",
      createdById: opts.actorId,
    },
    { transaction: t },
  );

  await AuditLog.create(
    {
      entityType: "PARTY_WRITE_OFF",
      entityId: writeOff.id,
      action: "CREATE",
      actorId: opts.actorId,
      nextState: writeOff.toJSON(),
    },
    { transaction: t },
  );

  return writeOff;
}

export async function reverseWriteOffsForWhereInTransaction(
  t: Transaction,
  where: WhereOptions,
  actorId: string,
  reason: string,
) {
  await ensurePartyCreditSchema();
  const rows = await PartyWriteOff.findAll({
    where: { ...where, status: "POSTED" },
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  for (const row of rows) {
    row.status = "CANCELLED";
    row.cancelledAt = new Date();
    row.cancelledById = actorId;
    row.cancelReason = reason;
    await row.save({ transaction: t });
  }
}

export async function sumDocWaivedExcess(
  where: {
    saleId?: string;
    purchaseId?: string;
    exchangeId?: string;
    book: PartyWriteOffBook;
  },
  transaction?: Transaction,
): Promise<Decimal> {
  await ensurePartyCreditSchema();
  const total = await PartyWriteOff.sum("amount", {
    where: { ...where, status: "POSTED" },
    transaction,
  });
  return new Decimal(total || 0).toDecimalPlaces(2);
}

export async function sumDocWaivedExcessMap(
  field: "saleId" | "purchaseId" | "exchangeId",
  ids: string[],
  book: PartyWriteOffBook,
  transaction?: Transaction,
): Promise<Map<string, Decimal>> {
  const map = new Map<string, Decimal>();
  if (ids.length === 0) return map;
  await ensurePartyCreditSchema();
  const rows = await PartyWriteOff.findAll({
    where: {
      [field]: { [Op.in]: ids },
      book,
      status: "POSTED",
    },
    attributes: [field, "amount"],
    transaction,
  });
  for (const row of rows) {
    const id = row[field];
    if (!id) continue;
    map.set(id, (map.get(id) || new Decimal(0)).plus(row.amount || 0).toDecimalPlaces(2));
  }
  return map;
}
