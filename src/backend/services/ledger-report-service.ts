import Decimal from "decimal.js";
import { Op } from "sequelize";
import {
  BankAccount,
  BankLedger,
  Metal,
  Payment,
  Purchase,
  Purity,
  Sale,
  StockMovement,
} from "@/backend/db";
import { BANK_LEDGER_UNASSIGNED } from "@/shared/domain/ledger-constants";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { getCashLedgerOpening } from "./ledger-opening-service";
import { shopCalendarDay, shopDayEnd, shopDayStart } from "@/shared/utils/dates";

export { BANK_LEDGER_UNASSIGNED };

export type LedgerDateFilter = {
  dateFrom?: string;
  dateTo?: string;
};

export type MoneyLedgerRow = {
  id: string;
  date: string;
  createdAt: string;
  description: string;
  fundClassification: string;
  status: string;
  isOpeningBalance: boolean;
  isCancelled: boolean;
  cashIn: string;
  cashOut: string;
  bankIn: string;
  bankOut: string;
  balance: string;
  bankAccountId: string | null;
  bankName: string | null;
  href: string | null;
  paymentId: string | null;
  paymentNumber: string | null;
};

export type MetalLedgerRow = {
  id: string;
  date: string;
  createdAt: string;
  description: string;
  status: string;
  isOpeningBalance: boolean;
  weightIn: string;
  weightOut: string;
  balance: string;
  metalName: string;
  purityLabel: string;
  href: string | null;
  movementType: string;
};

function dayStart(iso: string) {
  return shopDayStart(iso);
}

function dayEnd(iso: string) {
  return shopDayEnd(iso);
}

function isoDate(value: Date | string) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : shopCalendarDay(parsed);
}

function money(value: Decimal) {
  return value.toFixed(2);
}

function grams(value: Decimal) {
  return value.toFixed(4);
}

function paymentHref(_paymentNumber?: string | null) {
  return "/payments";
}

function voucherLabel(payment: {
  paymentNumber?: string | null;
  type: string;
  voucherKind?: string | null;
}) {
  const kind = String(payment.voucherKind || "").toUpperCase();
  const num = String(payment.paymentNumber || "");
  if (kind === "CAPITAL_IN" || num.startsWith("CAP-")) return "Capital Introduction";
  if (kind === "CAPITAL_OUT" || num.startsWith("DRW-")) return "Drawing";
  if (kind === "SHOP_EXPENSE" || num.startsWith("EXP-")) return "Shop Expense";
  return payment.type === "PAYMENT_RECEIVED" ? "Receipt" : "Payment";
}

function paymentDescription(payment: {
  paymentNumber: string;
  type: string;
  partyName: string;
  paymentMode: string;
  referenceNumber?: string | null;
  notes?: string | null;
  voucherKind?: string | null;
}) {
  const bits = [
    `${voucherLabel(payment)} ${payment.paymentNumber}`,
    payment.partyName,
    payment.paymentMode.replace(/_/g, " "),
  ];
  if (payment.referenceNumber) bits.push(`Ref ${payment.referenceNumber}`);
  if (payment.notes?.trim()) bits.push(payment.notes.trim());
  return bits.join(" · ");
}

function signedCash(payment: { type: string; amount: string | number; status: string }) {
  if (payment.status === "CANCELLED") return new Decimal(0);
  const amount = new Decimal(payment.amount || 0);
  return payment.type === "PAYMENT_RECEIVED" ? amount : amount.negated();
}

/** Cash Flow Ledger — posted cash payments with running balance (Gold Shop style). */
export async function getCashLedgerReport(filters: LedgerDateFilter = {}) {
  await ensurePaymentSchema();
  const where: Record<string, unknown> = { paymentMode: "CASH" };
  if (filters.dateFrom || filters.dateTo) {
    where.date = {
      ...(filters.dateFrom ? { [Op.gte]: dayStart(filters.dateFrom) } : {}),
      ...(filters.dateTo ? { [Op.lte]: dayEnd(filters.dateTo) } : {}),
    };
  }

  const openingWhere: Record<string, unknown> = {
    paymentMode: "CASH",
    status: "POSTED",
  };
  if (filters.dateFrom) {
    openingWhere.date = { [Op.lt]: dayStart(filters.dateFrom) };
  }

  const [cashOpening, openingRows, rows] = await Promise.all([
    getCashLedgerOpening(),
    filters.dateFrom
      ? Payment.findAll({
          where: openingWhere,
          attributes: ["amount", "type", "status"],
          raw: true,
        })
      : Promise.resolve([] as Array<{ amount: string; type: string; status: string }>),
    Payment.findAll({
      where,
      order: [
        ["date", "ASC"],
        ["createdAt", "ASC"],
        ["id", "ASC"],
      ],
    }),
  ]);

  let opening = new Decimal(cashOpening.amount || 0);
  for (const row of openingRows) opening = opening.plus(signedCash(row));

  const ledger: MoneyLedgerRow[] = [];
  let balance = opening;
  const openingDate =
    filters.dateFrom || cashOpening.asOfDate || shopCalendarDay(new Date());

  ledger.push({
    id: "opening-cash",
    date: openingDate,
    createdAt: openingDate,
    description: "Opening Balance",
    fundClassification: "Cash",
    status: "OPENING",
    isOpeningBalance: true,
    isCancelled: false,
    cashIn: "0.00",
    cashOut: "0.00",
    bankIn: "0.00",
    bankOut: "0.00",
    balance: money(balance),
    bankAccountId: null,
    bankName: null,
    href: null,
    paymentId: null,
    paymentNumber: null,
  });

  let totalIn = new Decimal(0);
  let totalOut = new Decimal(0);

  for (const payment of rows) {
    const amount = new Decimal(payment.amount || 0);
    const cancelled = payment.status === "CANCELLED";
    const isIn = payment.type === "PAYMENT_RECEIVED";
    const cashIn = !cancelled && isIn ? amount : new Decimal(0);
    const cashOut = !cancelled && !isIn ? amount : new Decimal(0);
    if (!cancelled) {
      balance = balance.plus(isIn ? amount : amount.negated());
      totalIn = totalIn.plus(cashIn);
      totalOut = totalOut.plus(cashOut);
    }

    ledger.push({
      id: payment.id,
      date: isoDate(payment.date),
      createdAt: payment.createdAt.toISOString(),
      description: paymentDescription(payment),
      fundClassification: "Cash",
      status: payment.status,
      isOpeningBalance: false,
      isCancelled: cancelled,
      cashIn: money(cashIn),
      cashOut: money(cashOut),
      bankIn: "0.00",
      bankOut: "0.00",
      balance: money(balance),
      bankAccountId: null,
      bankName: null,
      href: paymentHref(payment.paymentNumber),
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
    });
  }

  return {
    dateFrom: filters.dateFrom || null,
    dateTo: filters.dateTo || null,
    openingBalance: money(opening),
    closingBalance: money(balance),
    totals: { in: money(totalIn), out: money(totalOut) },
    rows: ledger,
  };
}

type BankLedgerFilter = LedgerDateFilter & { bankAccountId?: string };

function bankShortLabel(account: { bankName: string; accountName: string }) {
  const name = account.bankName?.trim() || account.accountName?.trim() || "Bank";
  return name.length > 18 ? `${name.slice(0, 16)}…` : name;
}

/** Bank Transaction Ledger — multi-bank, linked to BankLedger + Payment. */
export async function getBankLedgerReport(filters: BankLedgerFilter = {}) {
  await ensurePaymentSchema();
  const accounts = await BankAccount.findAll({
    order: [
      ["bankName", "ASC"],
      ["accountName", "ASC"],
    ],
  });
  const accountById = new Map(
    accounts.map((a) => [a.id, { ...a.get({ plain: true }), label: bankShortLabel(a) }]),
  );

  const requested = String(filters.bankAccountId || "").trim();
  const bankFilter =
    !accounts.length || !requested
      ? null
      : requested === BANK_LEDGER_UNASSIGNED
        ? BANK_LEDGER_UNASSIGNED
        : accountById.has(requested)
          ? requested
          : null;

  if (accounts.length && requested && !bankFilter) {
    throw new Error("Bank account not found");
  }

  const entryDateWhere =
    filters.dateFrom || filters.dateTo
      ? {
          entryDate: {
            ...(filters.dateFrom ? { [Op.gte]: dayStart(filters.dateFrom) } : {}),
            ...(filters.dateTo ? { [Op.lte]: dayEnd(filters.dateTo) } : {}),
          },
        }
      : {};

  const ledgerWhere: Record<string, unknown> = { ...entryDateWhere };
  if (bankFilter && bankFilter !== BANK_LEDGER_UNASSIGNED) {
    ledgerWhere.bankAccountId = bankFilter;
  }

  const [ledgerEntries, unassignedPayments, openingLedger, openingUnassigned] =
    await Promise.all([
      bankFilter === BANK_LEDGER_UNASSIGNED
        ? Promise.resolve([])
        : BankLedger.findAll({
            where: ledgerWhere,
            include: [
              {
                model: Payment,
                as: "payment",
                attributes: [
                  "id",
                  "paymentNumber",
                  "type",
                  "partyName",
                  "paymentMode",
                  "referenceNumber",
                  "notes",
                  "status",
                  "date",
                  "voucherKind",
                ],
              },
              {
                model: BankAccount,
                as: "bankAccount",
                attributes: ["id", "bankName", "accountName", "accountReference", "openingBalance"],
              },
            ],
            order: [
              ["entryDate", "ASC"],
              ["createdAt", "ASC"],
              ["id", "ASC"],
            ],
          }),
      !bankFilter || bankFilter === BANK_LEDGER_UNASSIGNED
        ? Payment.findAll({
            where: {
              paymentMode: { [Op.in]: ["BANK_TRANSFER", "UPI", "RTGS_NEFT", "CHEQUE"] },
              bankAccountId: null,
              ...(filters.dateFrom || filters.dateTo
                ? {
                    date: {
                      ...(filters.dateFrom ? { [Op.gte]: dayStart(filters.dateFrom) } : {}),
                      ...(filters.dateTo ? { [Op.lte]: dayEnd(filters.dateTo) } : {}),
                    },
                  }
                : {}),
            },
            order: [
              ["date", "ASC"],
              ["createdAt", "ASC"],
              ["id", "ASC"],
            ],
          })
        : Promise.resolve([]),
      filters.dateFrom && bankFilter !== BANK_LEDGER_UNASSIGNED
        ? BankLedger.findAll({
            where: {
              ...(bankFilter ? { bankAccountId: bankFilter } : {}),
              entryDate: { [Op.lt]: dayStart(filters.dateFrom) },
            },
            attributes: ["bankAccountId", "direction", "amount"],
            raw: true,
          })
        : Promise.resolve([] as Array<{ bankAccountId: string; direction: string; amount: string }>),
      filters.dateFrom && (!bankFilter || bankFilter === BANK_LEDGER_UNASSIGNED)
        ? Payment.findAll({
            where: {
              paymentMode: { [Op.in]: ["BANK_TRANSFER", "UPI", "RTGS_NEFT", "CHEQUE"] },
              bankAccountId: null,
              status: "POSTED",
              date: { [Op.lt]: dayStart(filters.dateFrom) },
            },
            attributes: ["amount", "type", "status"],
            raw: true,
          })
        : Promise.resolve([] as Array<{ amount: string; type: string; status: string }>),
    ]);

  // Opening = account openingBalance (for selected / all) + prior ledger + prior unassigned
  const openingByBank = new Map<string, Decimal>();
  for (const account of accounts) {
    openingByBank.set(account.id, new Decimal(account.openingBalance || 0));
  }
  for (const entry of openingLedger as Array<{
    bankAccountId: string;
    direction: string;
    amount: string;
  }>) {
    const delta =
      entry.direction === "CREDIT"
        ? new Decimal(entry.amount || 0)
        : new Decimal(entry.amount || 0).negated();
    openingByBank.set(
      entry.bankAccountId,
      (openingByBank.get(entry.bankAccountId) || new Decimal(0)).plus(delta),
    );
  }

  let unassignedOpening = new Decimal(0);
  for (const row of openingUnassigned as Array<{ amount: string; type: string; status: string }>) {
    unassignedOpening = unassignedOpening.plus(signedCash(row));
  }

  let opening = new Decimal(0);
  if (!bankFilter) {
    for (const value of openingByBank.values()) opening = opening.plus(value);
    opening = opening.plus(unassignedOpening);
  } else if (bankFilter === BANK_LEDGER_UNASSIGNED) {
    opening = unassignedOpening;
  } else {
    opening = openingByBank.get(bankFilter) || new Decimal(0);
  }

  type RawLine = {
    id: string;
    date: Date;
    createdAt: Date;
    description: string;
    status: string;
    cancelled: boolean;
    bankIn: Decimal;
    bankOut: Decimal;
    bankAccountId: string | null;
    bankName: string | null;
    href: string | null;
    paymentId: string | null;
    paymentNumber: string | null;
    fundClassification: string;
  };

  const lines: RawLine[] = [];

  for (const entry of ledgerEntries) {
    const payment = (entry as BankLedger & { payment?: Payment }).payment;
    const bank = (entry as BankLedger & { bankAccount?: BankAccount }).bankAccount;
    const amount = new Decimal(entry.amount || 0);
    const isIn = entry.direction === "CREDIT";
    // POSTING + REVERSAL both move the bank; cancelled payments keep their original posting.
    lines.push({
      id: entry.id,
      date: entry.entryDate,
      createdAt: entry.createdAt,
      description: payment
        ? `${entry.entryType === "REVERSAL" ? "Reversal · " : ""}${paymentDescription(payment)}`
        : `Bank ${entry.entryType.toLowerCase()}`,
      status: entry.entryType === "REVERSAL" ? "REVERSAL" : payment?.status || "POSTED",
      cancelled: false,
      bankIn: isIn ? amount : new Decimal(0),
      bankOut: !isIn ? amount : new Decimal(0),
      bankAccountId: entry.bankAccountId,
      bankName: bank ? bankShortLabel(bank) : accountById.get(entry.bankAccountId)?.label || null,
      href: payment ? paymentHref(payment.paymentNumber) : "/payments",
      paymentId: payment?.id || entry.paymentId,
      paymentNumber: payment?.paymentNumber || null,
      fundClassification: payment?.paymentMode?.replace(/_/g, " ") || "Bank",
    });
  }

  for (const payment of unassignedPayments) {
    const amount = new Decimal(payment.amount || 0);
    const cancelled = payment.status === "CANCELLED";
    const isIn = payment.type === "PAYMENT_RECEIVED";
    lines.push({
      id: `unassigned-${payment.id}`,
      date: payment.date,
      createdAt: payment.createdAt,
      description: paymentDescription(payment),
      status: payment.status,
      cancelled,
      bankIn: !cancelled && isIn ? amount : new Decimal(0),
      bankOut: !cancelled && !isIn ? amount : new Decimal(0),
      bankAccountId: null,
      bankName: null,
      href: paymentHref(payment.paymentNumber),
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
      fundClassification: payment.paymentMode.replace(/_/g, " "),
    });
  }

  lines.sort((a, b) => {
    const da = a.date.getTime() - b.date.getTime();
    if (da !== 0) return da;
    const ca = a.createdAt.getTime() - b.createdAt.getTime();
    if (ca !== 0) return ca;
    return a.id.localeCompare(b.id);
  });

  const ledger: MoneyLedgerRow[] = [];
  let balance = opening;
  let totalIn = new Decimal(0);
  let totalOut = new Decimal(0);
  const openingDate =
    filters.dateFrom || shopCalendarDay(new Date());

  ledger.push({
    id: "opening-bank",
    date: openingDate,
    createdAt: openingDate,
    description: "Opening Balance",
    fundClassification: "Bank",
    status: "OPENING",
    isOpeningBalance: true,
    isCancelled: false,
    cashIn: "0.00",
    cashOut: "0.00",
    bankIn: "0.00",
    bankOut: "0.00",
    balance: money(balance),
    bankAccountId: bankFilter === BANK_LEDGER_UNASSIGNED ? null : bankFilter,
    bankName: null,
    href: null,
    paymentId: null,
    paymentNumber: null,
  });

  for (const line of lines) {
    if (!line.cancelled) {
      balance = balance.plus(line.bankIn).minus(line.bankOut);
      totalIn = totalIn.plus(line.bankIn);
      totalOut = totalOut.plus(line.bankOut);
    }
    ledger.push({
      id: line.id,
      date: isoDate(line.date),
      createdAt: line.createdAt.toISOString(),
      description: line.description,
      fundClassification: line.fundClassification,
      status: line.status,
      isOpeningBalance: false,
      isCancelled: line.cancelled,
      cashIn: "0.00",
      cashOut: "0.00",
      bankIn: money(line.bankIn),
      bankOut: money(line.bankOut),
      balance: money(balance),
      bankAccountId: line.bankAccountId,
      bankName: line.bankName,
      href: line.href,
      paymentId: line.paymentId,
      paymentNumber: line.paymentNumber,
    });
  }

  // Closing per bank for chip meta
  const closingByBank = new Map<string, Decimal>();
  for (const [id, value] of openingByBank) closingByBank.set(id, value);
  let unassignedClosing = unassignedOpening;
  for (const line of lines) {
    if (line.cancelled) continue;
    const delta = line.bankIn.minus(line.bankOut);
    if (!line.bankAccountId) {
      unassignedClosing = unassignedClosing.plus(delta);
      continue;
    }
    closingByBank.set(
      line.bankAccountId,
      (closingByBank.get(line.bankAccountId) || new Decimal(0)).plus(delta),
    );
  }

  const hasUnassigned =
    unassignedClosing.abs().gt(0) ||
    lines.some((l) => !l.bankAccountId) ||
    unassignedPayments.length > 0;

  return {
    dateFrom: filters.dateFrom || null,
    dateTo: filters.dateTo || null,
    bankAccountId: bankFilter,
    openingBalance: money(opening),
    closingBalance: money(balance),
    totals: { in: money(totalIn), out: money(totalOut) },
    rows: ledger,
    banks: accounts.map((account) => ({
      id: account.id,
      label: bankShortLabel(account),
      bankName: account.bankName,
      accountName: account.accountName,
      accountReference: account.accountReference,
      active: account.isActive,
      openingBalance: money(new Decimal(account.openingBalance || 0)),
      closingBalance: money(closingByBank.get(account.id) || new Decimal(0)),
    })),
    unassignedBalance: money(unassignedClosing),
    hasUnassigned,
  };
}

function metalHref(movement: {
  purchaseId?: string | null;
  saleId?: string | null;
  exchangeId?: string | null;
  adjustmentId?: string | null;
}) {
  if (movement.purchaseId) return "/purchases";
  if (movement.saleId) return "/sales";
  if (movement.exchangeId) return "/exchanges";
  if (movement.adjustmentId) return "/adjustments";
  return "/transactions";
}

function metalDescription(movement: {
  movementType: string;
  reference?: string | null;
  metal?: { name?: string } | null;
  purity?: { label?: string } | null;
  purchase?: { invoiceNumber?: string; supplierName?: string } | null;
  sale?: { invoiceNumber?: string; buyerName?: string } | null;
}) {
  const typeLabel = movement.movementType.replace(/_/g, " ");
  const ref =
    movement.purchase?.invoiceNumber ||
    movement.sale?.invoiceNumber ||
    movement.reference ||
    "";
  const party = movement.purchase?.supplierName || movement.sale?.buyerName || "";
  const metal = [movement.metal?.name, movement.purity?.label].filter(Boolean).join(" ");
  return [typeLabel, ref, party, metal].filter(Boolean).join(" · ");
}

type MetalLedgerFilter = LedgerDateFilter & {
  metalId?: string;
  metalCode?: string;
};

/** Metal Weight Ledger — stock movements with running fine/gross grams. */
export async function getMetalLedgerReport(filters: MetalLedgerFilter = {}) {
  const metals = await Metal.findAll({
    where: { isActive: true },
    attributes: ["id", "name", "code"],
    order: [["name", "ASC"]],
    raw: true,
  });

  let metalId = filters.metalId || "";
  if (!metalId && filters.metalCode) {
    const match = metals.find(
      (m) => m.code.toLowerCase() === filters.metalCode!.toLowerCase(),
    );
    metalId = match?.id || "";
  }

  const movementWhere: Record<string, unknown> = {};
  if (metalId) movementWhere.metalId = metalId;
  if (filters.dateFrom || filters.dateTo) {
    movementWhere.createdAt = {
      ...(filters.dateFrom ? { [Op.gte]: dayStart(filters.dateFrom) } : {}),
      ...(filters.dateTo ? { [Op.lte]: dayEnd(filters.dateTo) } : {}),
    };
  }

  const openingWhere: Record<string, unknown> = {};
  if (metalId) openingWhere.metalId = metalId;
  if (filters.dateFrom) {
    openingWhere.createdAt = { [Op.lt]: dayStart(filters.dateFrom) };
  }

  const [openingMoves, moves] = await Promise.all([
    filters.dateFrom
      ? StockMovement.findAll({
          where: openingWhere,
          attributes: ["weightGrams"],
          raw: true,
        })
      : Promise.resolve([] as Array<{ weightGrams: string }>),
    StockMovement.findAll({
      where: movementWhere,
      include: [
        { model: Metal, as: "metal", attributes: ["id", "name", "code"] },
        { model: Purity, as: "purity", attributes: ["id", "label"] },
        {
          model: Purchase,
          as: "purchase",
          attributes: ["id", "invoiceNumber", "supplierName"],
          required: false,
        },
        {
          model: Sale,
          as: "sale",
          attributes: ["id", "invoiceNumber", "buyerName"],
          required: false,
        },
      ],
      order: [
        ["createdAt", "ASC"],
        ["id", "ASC"],
      ],
    }),
  ]);

  let opening = new Decimal(0);
  for (const row of openingMoves as Array<{ weightGrams: string }>) {
    opening = opening.plus(row.weightGrams || 0);
  }

  const ledger: MetalLedgerRow[] = [];
  let balance = opening;
  let totalIn = new Decimal(0);
  let totalOut = new Decimal(0);

  if (filters.dateFrom) {
    ledger.push({
      id: "opening-metal",
      date: filters.dateFrom,
      createdAt: filters.dateFrom,
      description: "Opening Balance",
      status: "OPENING",
      isOpeningBalance: true,
      weightIn: "0.0000",
      weightOut: "0.0000",
      balance: grams(balance),
      metalName: "",
      purityLabel: "",
      href: null,
      movementType: "OPENING",
    });
  }

  for (const movement of moves) {
    const row = movement as StockMovement & {
      metal?: { name?: string } | null;
      purity?: { label?: string } | null;
      purchase?: { invoiceNumber?: string; supplierName?: string } | null;
      sale?: { invoiceNumber?: string; buyerName?: string } | null;
    };
    const weight = new Decimal(row.weightGrams || 0);
    const weightIn = weight.gt(0) ? weight : new Decimal(0);
    const weightOut = weight.lt(0) ? weight.abs() : new Decimal(0);
    balance = balance.plus(weight);
    totalIn = totalIn.plus(weightIn);
    totalOut = totalOut.plus(weightOut);

    ledger.push({
      id: row.id,
      date: isoDate(row.createdAt),
      createdAt: row.createdAt.toISOString(),
      description: metalDescription(row),
      status: "POSTED",
      isOpeningBalance: false,
      weightIn: grams(weightIn),
      weightOut: grams(weightOut),
      balance: grams(balance),
      metalName: row.metal?.name || "",
      purityLabel: row.purity?.label || "",
      href: metalHref(row),
      movementType: row.movementType,
    });
  }

  return {
    dateFrom: filters.dateFrom || null,
    dateTo: filters.dateTo || null,
    metalId: metalId || null,
    metals,
    openingBalance: grams(opening),
    closingBalance: grams(balance),
    totals: { in: grams(totalIn), out: grams(totalOut) },
    rows: ledger,
  };
}
