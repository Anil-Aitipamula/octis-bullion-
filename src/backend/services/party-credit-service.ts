import Decimal from "decimal.js";
import type { Transaction, WhereOptions } from "sequelize";
import { Counterparty, PartyCreditEntry } from "@/backend/db";
import type { PartyCreditBook, PartyCreditEntryType } from "@/backend/db/models/PartyCreditEntry";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";

export type { PartyCreditBook, PartyCreditEntryType };

export async function adjustPartyCreditInTransaction(
  t: Transaction,
  opts: {
    counterpartyId: string;
    creditBook: PartyCreditBook;
    entryType: PartyCreditEntryType;
    delta: Decimal;
    actorId: string;
    saleId?: string | null;
    purchaseId?: string | null;
    exchangeId?: string | null;
    paymentId?: string | null;
    reference?: string | null;
    description?: string | null;
  },
): Promise<{ entry: PartyCreditEntry | null; balanceAfter: Decimal }> {
  await ensurePartyCreditSchema();
  const delta = opts.delta.toDecimalPlaces(2);
  if (delta.isZero()) {
    const party = await Counterparty.findByPk(opts.counterpartyId, { transaction: t });
    const current = new Decimal(
      opts.creditBook === "CUSTOMER"
        ? party?.storeCreditBalance || 0
        : party?.vendorCreditBalance || 0,
    );
    return { entry: null, balanceAfter: current };
  }

  const party = await Counterparty.findByPk(opts.counterpartyId, {
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  if (!party) throw new Error("Counterparty not found");

  const current = new Decimal(
    opts.creditBook === "CUSTOMER"
      ? party.storeCreditBalance || 0
      : party.vendorCreditBalance || 0,
  ).toDecimalPlaces(2);

  const rawNext = current.plus(delta).toDecimalPlaces(2);
  if (rawNext.lt(-0.009)) {
    const label = opts.creditBook === "CUSTOMER" ? "store credit" : "vendor credit";
    throw new Error(
      `Insufficient ${label} (available ₹${current.toFixed(2)}, requested ₹${delta.abs().toFixed(2)}).`,
    );
  }
  const balanceAfter = rawNext.lt(0) ? new Decimal(0) : rawNext;

  if (opts.creditBook === "CUSTOMER") {
    party.storeCreditBalance = balanceAfter.toFixed(2);
  } else {
    party.vendorCreditBalance = balanceAfter.toFixed(2);
  }
  await party.save({ transaction: t });

  const entry = await PartyCreditEntry.create(
    {
      counterpartyId: opts.counterpartyId,
      creditBook: opts.creditBook,
      entryType: opts.entryType,
      amount: delta.toFixed(2),
      balanceAfter: balanceAfter.toFixed(2),
      saleId: opts.saleId || null,
      purchaseId: opts.purchaseId || null,
      exchangeId: opts.exchangeId || null,
      paymentId: opts.paymentId || null,
      reference: opts.reference || null,
      description: opts.description || null,
      createdById: opts.actorId,
    },
    { transaction: t },
  );

  return { entry, balanceAfter };
}

export async function addOverpaymentCreditInTransaction(
  t: Transaction,
  opts: {
    counterpartyId: string;
    creditBook: PartyCreditBook;
    amount: Decimal | string | number;
    actorId: string;
    saleId?: string | null;
    purchaseId?: string | null;
    exchangeId?: string | null;
    paymentId?: string | null;
    reference?: string | null;
    description?: string | null;
  },
) {
  const amt = new Decimal(opts.amount || 0).toDecimalPlaces(2);
  if (amt.lte(0)) return { entry: null, balanceAfter: new Decimal(0) };
  return adjustPartyCreditInTransaction(t, {
    ...opts,
    entryType: "OVERPAYMENT",
    delta: amt,
  });
}

export async function applyPartyCreditInTransaction(
  t: Transaction,
  opts: {
    counterpartyId: string;
    creditBook: PartyCreditBook;
    amount: Decimal | string | number;
    actorId: string;
    saleId?: string | null;
    purchaseId?: string | null;
    exchangeId?: string | null;
    paymentId?: string | null;
    reference?: string | null;
    description?: string | null;
  },
) {
  const amt = new Decimal(opts.amount || 0).toDecimalPlaces(2);
  if (amt.lte(0)) return { entry: null, balanceAfter: new Decimal(0) };
  return adjustPartyCreditInTransaction(t, {
    ...opts,
    entryType: "APPLIED",
    delta: amt.negated(),
  });
}

export async function deductPartyCreditOnPayoutInTransaction(
  t: Transaction,
  opts: {
    counterpartyId: string;
    creditBook: PartyCreditBook;
    amount: Decimal | string | number;
    actorId: string;
    paymentId: string;
    saleId?: string | null;
    purchaseId?: string | null;
    exchangeId?: string | null;
    entryType?: PartyCreditEntryType;
    reference?: string | null;
    description?: string | null;
  },
) {
  const amt = new Decimal(opts.amount || 0).toDecimalPlaces(2);
  if (amt.lte(0)) return { entry: null, balanceAfter: new Decimal(0) };
  return adjustPartyCreditInTransaction(t, {
    ...opts,
    entryType: opts.entryType || "ADJUSTMENT",
    delta: amt.negated(),
  });
}

/**
 * Reverse net unreversed credit entries tied to a document (Sale / Purchase / Exchange / Payment).
 * - Positive net (credit was added by this doc) → deducts back; throws if credit already spent elsewhere.
 * - Negative net (credit was consumed/refunded by this doc) → restores credit to party.
 */
export async function reverseCreditForWhereInTransaction(
  t: Transaction,
  opts: {
    where: WhereOptions;
    actorId: string;
    reference?: string | null;
    reason?: string | null;
    saleId?: string | null;
    purchaseId?: string | null;
    exchangeId?: string | null;
    paymentId?: string | null;
  },
) {
  await ensurePartyCreditSchema();
  const rows = await PartyCreditEntry.findAll({
    where: opts.where,
    transaction: t,
    order: [["createdAt", "ASC"]],
  });
  if (rows.length === 0) return;

  const grouped = new Map<string, { counterpartyId: string; creditBook: PartyCreditBook; net: Decimal }>();
  for (const row of rows) {
    const key = `${row.counterpartyId}:${row.creditBook}`;
    const current = grouped.get(key) || {
      counterpartyId: row.counterpartyId,
      creditBook: row.creditBook,
      net: new Decimal(0),
    };
    current.net = current.net.plus(row.amount || 0);
    grouped.set(key, current);
  }

  for (const { counterpartyId, creditBook, net } of grouped.values()) {
    const rounded = net.toDecimalPlaces(2);
    if (rounded.isZero()) continue;
    const reverseDelta = rounded.negated();
    const label = creditBook === "CUSTOMER" ? "store credit" : "vendor credit";
    try {
      await adjustPartyCreditInTransaction(t, {
        counterpartyId,
        creditBook,
        entryType: "REVERSAL",
        delta: reverseDelta,
        actorId: opts.actorId,
        saleId: opts.saleId ?? null,
        purchaseId: opts.purchaseId ?? null,
        exchangeId: opts.exchangeId ?? null,
        paymentId: opts.paymentId ?? null,
        reference: opts.reference ?? null,
        description:
          reverseDelta.lt(0)
            ? `Reversal of ${label} (${opts.reference || "cancelled"})`
            : `Restore ${label} (${opts.reference || "cancelled"})`,
      });
    } catch {
      if (reverseDelta.lt(0)) {
        throw new Error(
          `Cannot cancel: ₹${rounded.toFixed(2)} ${label} from ${opts.reference || "this transaction"} has already been applied to another transaction.`,
        );
      }
      throw new Error(`Failed to reverse ${label} for ${opts.reference || "transaction"}.`);
    }
  }
}

export async function getPartyCreditSnapshot(counterpartyId: string) {
  await ensurePartyCreditSchema();
  const [party, entries] = await Promise.all([
    Counterparty.findByPk(counterpartyId, {
      attributes: ["id", "name", "type", "storeCreditBalance", "vendorCreditBalance"],
    }),
    PartyCreditEntry.findAll({
      where: { counterpartyId },
      order: [["createdAt", "DESC"]],
      limit: 50,
    }),
  ]);
  return {
    storeCreditBalance: new Decimal(party?.storeCreditBalance || 0).toFixed(2),
    vendorCreditBalance: new Decimal(party?.vendorCreditBalance || 0).toFixed(2),
    entries: entries.map((e) => e.get({ plain: true })),
  };
}
