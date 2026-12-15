import Decimal from "decimal.js";
import type { Transaction, WhereOptions } from "sequelize";
import { AuditLog, Counterparty, PartyWriteOff, runTransaction } from "@/backend/db";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import type { PartyWriteOffBook } from "@/backend/db/models/PartyWriteOff";
import type { Role } from "@/backend/db/types";
import { VOUCHER_PREFIX, VOUCHER_SEQUENCE_START } from "@/shared/voucher/prefixes";
import {
  addOverpaymentCreditInTransaction,
  deductPartyCreditOnPayoutInTransaction,
} from "./party-credit-service";
import { getPartyOutstanding } from "./payment-service";

export type { PartyWriteOffBook };

async function nextWriteOffNumber(date: Date, t: Transaction): Promise<string> {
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

export async function createPartyWriteOffInTransaction(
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
    reason?: string | null;
    reference?: string | null;
  },
): Promise<PartyWriteOff> {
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
      reason: reasonText,
      status: "POSTED",
      createdById: opts.actorId,
    },
    { transaction: t },
  );

  if (opts.book === "STORE_CREDIT" || opts.book === "VENDOR_CREDIT") {
    await deductPartyCreditOnPayoutInTransaction(t, {
      counterpartyId: opts.counterpartyId,
      creditBook: opts.book === "STORE_CREDIT" ? "CUSTOMER" : "VENDOR",
      amount: amt,
      actorId: opts.actorId,
      paymentId: writeOff.id,
      saleId: opts.saleId || null,
      purchaseId: opts.purchaseId || null,
      exchangeId: opts.exchangeId || null,
      entryType: "ADJUSTMENT",
      reference: opts.reference || writeOffNumber,
      description: `Write-off (${writeOffNumber}): ${reasonText}`,
    });
  }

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

export async function createPartyWriteOff(
  actorId: string,
  _actorRole: Role,
  input: {
    counterpartyId: string;
    book: PartyWriteOffBook;
    amount: string;
    date?: Date;
    reason?: string;
  },
) {
  await ensurePartyCreditSchema();
  const amt = new Decimal(input.amount || 0).toDecimalPlaces(2);
  if (!amt.isFinite() || amt.lte(0)) {
    throw new Error("Write-off amount must be greater than zero.");
  }

  const outstanding = await getPartyOutstanding(input.counterpartyId);
  const availableCap =
    input.book === "RECEIVABLE"
      ? Decimal.max(0, outstanding.customerReceivableOutstanding)
      : input.book === "PAYABLE"
        ? Decimal.max(0, outstanding.supplierPayableOutstanding)
        : input.book === "STORE_CREDIT"
          ? new Decimal(outstanding.storeCreditBalance)
          : new Decimal(outstanding.vendorCreditBalance);

  if (availableCap.lte(0)) {
    const label =
      input.book === "RECEIVABLE"
        ? "customer receivable due"
        : input.book === "PAYABLE"
          ? "vendor payable due"
          : input.book === "STORE_CREDIT"
            ? "store credit"
            : "vendor credit";
    throw new Error(`No ${label} available to write off.`);
  }
  if (amt.gt(availableCap.plus(0.009))) {
    throw new Error(
      `Write-off (₹${amt.toFixed(2)}) cannot exceed available balance (₹${availableCap.toFixed(2)}).`,
    );
  }

  return runTransaction(async (t) => {
    const party = await Counterparty.findByPk(input.counterpartyId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!party) throw new Error("Party not found.");

    const created = await createPartyWriteOffInTransaction(t, {
      counterpartyId: input.counterpartyId,
      book: input.book,
      amount: amt,
      actorId,
      date: input.date || new Date(),
      reason: input.reason || "Balance write-off",
    });
    return created.get({ plain: true });
  });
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

export async function cancelPartyWriteOff(
  actorId: string,
  actorRole: Role,
  writeOffId: string,
  reason: string,
) {
  if (actorRole !== "ADMIN") {
    throw new Error("Only admins can cancel a write-off.");
  }
  if (!reason?.trim()) throw new Error("Cancellation reason is required.");
  await ensurePartyCreditSchema();

  return runTransaction(async (t) => {
    const wo = await PartyWriteOff.findByPk(writeOffId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!wo) throw new Error("Write-off not found.");
    if (wo.status === "CANCELLED") throw new Error("Write-off is already cancelled.");

    const prev = wo.toJSON();
    wo.status = "CANCELLED";
    wo.cancelledAt = new Date();
    wo.cancelledById = actorId;
    wo.cancelReason = reason.trim();
    await wo.save({ transaction: t });

    if (wo.book === "STORE_CREDIT" || wo.book === "VENDOR_CREDIT") {
      await addOverpaymentCreditInTransaction(t, {
        counterpartyId: wo.counterpartyId,
        creditBook: wo.book === "STORE_CREDIT" ? "CUSTOMER" : "VENDOR",
        amount: wo.amount,
        actorId,
        saleId: wo.saleId,
        purchaseId: wo.purchaseId,
        exchangeId: wo.exchangeId,
        paymentId: wo.id,
        reference: wo.writeOffNumber,
        description: `Restore credit from cancelled write-off (${wo.writeOffNumber})`,
      });
    }

    await AuditLog.create(
      {
        entityType: "PARTY_WRITE_OFF",
        entityId: wo.id,
        action: "CANCEL",
        actorId,
        prevState: prev,
        nextState: wo.toJSON(),
      },
      { transaction: t },
    );

    return wo.get({ plain: true });
  });
}
