import Decimal from "decimal.js";
import type { Transaction } from "sequelize";
import { Counterparty, PartyCreditEntry, Payment } from "@/backend/db";
import type { Role } from "@/backend/db/types";
import type { RecordedTradeSettlement, TradeKind } from "@/shared/types/recorded-trade-settlement";
import { resolvePartyCreditBook } from "@/shared/utils/party-credit-book";
import { cancelPostedPaymentsInTransaction } from "./payment-service";
import { adjustPartyCreditInTransaction, reverseCreditForWhereInTransaction } from "./party-credit-service";
import { UnauthorizedError } from "./stock-service";
import { createDocWriteOffInTransaction, reverseWriteOffsForWhereInTransaction, sumDocWaivedExcess } from "./writeoff-helpers";

type SettlementDocument = {
  id: string;
  counterpartyId?: string | null;
  creditUsed?: string | number | null;
  excessCredit?: string | number | null;
  writeOffAmount?: string | number | null;
};

type SettlementContext = {
  trade: TradeKind;
  document: SettlementDocument;
  book: "RECEIVABLE" | "PAYABLE";
};

function settlementLinks(trade: TradeKind, id: string) {
  switch (trade) {
    case "purchase": return { document: { purchaseId: id }, payment: { linkedPurchaseId: id } };
    case "sale": return { document: { saleId: id }, payment: { linkedSaleId: id } };
    case "exchange": return { document: { exchangeId: id }, payment: { referenceNumber: `EX-${id}` } };
  }
}

async function loadSettlement(context: SettlementContext, transaction?: Transaction) {
  const { trade, document, book } = context;
  const links = settlementLinks(trade, document.id);
  const payments = await Payment.findAll({
    where: { ...links.payment, status: "POSTED" },
    order: [["date", "ASC"], ["id", "ASC"]],
    transaction,
    lock: transaction?.LOCK.UPDATE,
  });
  const waived = await sumDocWaivedExcess({ ...links.document, book }, transaction);
  const used = new Decimal(document.creditUsed || 0);
  const excess = new Decimal(document.excessCredit || 0);
  const writtenOff = new Decimal(document.writeOffAmount || 0);
  const revision = JSON.stringify([
    document.counterpartyId, book, used.toFixed(2), excess.toFixed(2),
    writtenOff.toFixed(2), waived.toFixed(2),
    payments.map((p) => [p.id, p.updatedAt, String(p.amount), p.paymentMode, p.bankAccountId]),
  ]);
  return { links, payments, waived, used, excess, writtenOff, revision };
}

export async function readRecordedTradeSettlement(context: SettlementContext): Promise<RecordedTradeSettlement> {
  const { links, payments, used, writtenOff, waived, revision } = await loadSettlement(context);
  let cash = new Decimal(0);
  let bank = new Decimal(0);
  const accounts = new Set<string | null>();
  for (const payment of payments) {
    if (payment.paymentMode === "CASH") cash = cash.plus(payment.amount);
    else {
      bank = bank.plus(payment.amount);
      accounts.add(payment.bankAccountId ?? null);
    }
  }
  const credit = used.gt(0) ? await PartyCreditEntry.findOne({
    where: { ...links.document, entryType: "APPLIED" },
    order: [["createdAt", "DESC"]],
  }) : null;
  return {
    cashAmount: cash.toFixed(2),
    bankAmount: bank.toFixed(2),
    bankAccountId: accounts.size === 1 ? [...accounts][0] ?? "" : "",
    creditUsed: used.toFixed(2),
    creditBook: credit?.creditBook,
    writeOffAmount: writtenOff.plus(waived).toFixed(2),
    revision,
  };
}

export async function clearRecordedTradeSettlement(
  t: Transaction,
  context: SettlementContext & { actorId: string; role: Role; reference: string; revision: string },
) {
  if (context.role !== "ADMIN") throw new UnauthorizedError("correct a recorded settlement");
  const { links, revision } = await loadSettlement(context, t);
  if (revision !== context.revision) throw new Error("The settlement changed. Reopen the correction before saving.");
  const reason = `Settlement corrected on ${context.reference}`;
  await reverseCreditForWhereInTransaction(t, {
    ...links.document,
    where: links.document,
    actorId: context.actorId,
    reference: context.reference,
    reason,
  });
  await reverseWriteOffsForWhereInTransaction(t, links.document, context.actorId, reason);
  await cancelPostedPaymentsInTransaction(t, context.actorId, reason, links.payment, true);
  Object.assign(context.document, { creditUsed: "0.00", excessCredit: "0.00", writeOffAmount: "0.00" });
}

/** Reprice the bill while preserving cash and bank vouchers for money already recorded. */
export async function reconcileTradePriceCorrection(
  t: Transaction,
  context: SettlementContext & {
    total: string | number | Decimal;
    nextPartyId?: string | null;
    nextBook: SettlementContext["book"];
    actorId: string;
    reference: string;
    date: Date;
  },
) {
  const { document, nextPartyId, nextBook, actorId, reference, date } = context;
  const { links, payments, used, excess, writtenOff, waived } = await loadSettlement(context, t);
  const rawPaid = payments.reduce((total, p) => total.plus(p.amount), new Decimal(0));
  if (rawPaid.plus(used).plus(excess).plus(writtenOff).plus(waived).isZero()) return;
  if (document.counterpartyId !== nextPartyId || context.book !== nextBook) {
    throw new Error("Use Correct recorded settlement when changing the party or payment direction.");
  }

  const total = new Decimal(context.total).toDecimalPlaces(2);
  const nextCreditUsed = Decimal.min(used, total);
  const difference = rawPaid.plus(nextCreditUsed).minus(total);
  const nextWaived = Decimal.min(waived, Decimal.max(0, difference));
  const nextExcess = Decimal.max(0, difference.minus(nextWaived));
  const nextWriteOff = Decimal.min(writtenOff, Decimal.max(0, difference.negated()));
  const creditRestored = used.minus(nextCreditUsed);
  const excessChange = nextExcess.minus(excess);
  if (nextPartyId && (!creditRestored.isZero() || !excessChange.isZero())) {
    const party = await Counterparty.findByPk(nextPartyId, { attributes: ["type"], transaction: t });
    const previousCredit = await PartyCreditEntry.findAll({
      where: { ...links.document, counterpartyId: nextPartyId },
      attributes: ["entryType", "creditBook"],
      order: [["createdAt", "DESC"]],
      transaction: t,
    });
    const fallbackBook = nextBook === "PAYABLE" ? "CUSTOMER" : "VENDOR";
    const appliedBook = resolvePartyCreditBook({
      partyType: party?.type,
      requestedBook: previousCredit.find((entry) => entry.entryType === "APPLIED")?.creditBook,
      fallbackBook,
    });
    const excessBook = resolvePartyCreditBook({
      partyType: party?.type,
      requestedBook: previousCredit.find((entry) => entry.entryType === "OVERPAYMENT")?.creditBook ?? appliedBook,
      fallbackBook,
    });
    if (!creditRestored.isZero()) {
      await adjustPartyCreditInTransaction(t, {
        ...links.document, actorId, reference, counterpartyId: nextPartyId, creditBook: appliedBook,
        entryType: "REVERSAL", delta: creditRestored, description: `Credit restored after price correction on ${reference}`,
      });
    }
    if (!excessChange.isZero()) {
      await adjustPartyCreditInTransaction(t, {
        ...links.document, actorId, reference, counterpartyId: nextPartyId, creditBook: excessBook,
        entryType: excessChange.gt(0) ? "OVERPAYMENT" : "REVERSAL", delta: excessChange,
        paymentId: payments.at(-1)?.id,
        description: `Overpayment adjusted after price correction on ${reference}`,
      });
    }
  }

  if (!nextWaived.eq(waived)) {
    await reverseWriteOffsForWhereInTransaction(t, { ...links.document, book: nextBook }, actorId, `Price corrected on ${reference}`);
    const lastPayment = payments.at(-1);
    for (const payment of payments) {
      const amount = payment === lastPayment ? nextWaived : new Decimal(0);
      if (!amount.eq(payment.excessWriteOffAmount || 0)) {
        await payment.update({ excessWriteOffAmount: amount.toFixed(2) }, { transaction: t });
      }
    }
    if (nextPartyId && nextWaived.gt(0)) {
      await createDocWriteOffInTransaction(t, {
        ...links.document, actorId, date, counterpartyId: nextPartyId, book: nextBook,
        amount: nextWaived, paymentId: lastPayment?.id, reason: `Excess waived on ${reference}`,
      });
    }
  }

  // Preserve payment-level write-offs up to the corrected bill allowance.
  let reduction = writtenOff.minus(nextWriteOff);
  for (const payment of payments.slice().reverse()) {
    if (reduction.lte(0)) break;
    const old = new Decimal(payment.writeOffAmount || 0);
    const remove = Decimal.min(old, reduction);
    if (remove.gt(0)) await payment.update({ writeOffAmount: old.minus(remove).toFixed(2) }, { transaction: t });
    reduction = reduction.minus(remove);
  }

  return {
    creditUsed: nextCreditUsed.toFixed(2),
    excessCredit: nextExcess.toFixed(2),
    writeOffAmount: nextWriteOff.toFixed(2),
  };
}
