import Decimal from "decimal.js";
import { Op } from "sequelize";
import {
  BankAccount,
  BankLedger,
  ExchangeEntry,
  Metal,
  Payment,
  Purchase,
  Purity,
  RefineEntry,
  Sale,
  StockMovement,
  StockAdjustment,
  OpeningStock,
} from "@/backend/db";
import { BANK_LEDGER_UNASSIGNED } from "@/shared/domain/ledger-constants";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { getCashLedgerOpening } from "./ledger-opening-service";
import {
  effectivePaymentDate,
  loadExchangeDates,
  paymentVoucherIncludes,
} from "./payment-voucher-date";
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
  return value.toFixed(3);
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
  const [cashOpening, allRows] = await Promise.all([
    getCashLedgerOpening(),
    Payment.findAll({
      where: { paymentMode: "CASH", status: "POSTED" },
      include: paymentVoucherIncludes,
      order: [
        ["date", "ASC"],
        ["createdAt", "ASC"],
        ["id", "ASC"],
      ],
    }),
  ]);
  const exchangeDates = await loadExchangeDates(allRows.map((row) => row.referenceNumber));
  const dated = allRows
    .map((payment) => ({ payment, date: effectivePaymentDate(payment, exchangeDates) }))
    .sort((a, b) => a.date.getTime() - b.date.getTime() || a.payment.id.localeCompare(b.payment.id));
  const from = filters.dateFrom ? dayStart(filters.dateFrom) : null;
  const to = filters.dateTo ? dayEnd(filters.dateTo) : null;

  let opening = new Decimal(cashOpening.amount || 0);
  const rows: typeof allRows = [];
  for (const item of dated) {
    if (from && item.date < from) {
      opening = opening.plus(signedCash(item.payment));
      continue;
    }
    if (to && item.date > to) continue;
    rows.push(Object.assign(item.payment, { date: item.date }));
  }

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

  const ledgerWhere: Record<string, unknown> = {};
  if (bankFilter && bankFilter !== BANK_LEDGER_UNASSIGNED) {
    ledgerWhere.bankAccountId = bankFilter;
  }

  const [ledgerEntries, unassignedPayments] =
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
                  "linkedSaleId",
                  "linkedPurchaseId",
                ],
                include: paymentVoucherIncludes,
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
              status: "POSTED",
            },
            include: paymentVoucherIncludes,
            order: [
              ["date", "ASC"],
              ["createdAt", "ASC"],
              ["id", "ASC"],
            ],
          })
        : Promise.resolve([]),
    ]);

  const bankPayments = [
    ...ledgerEntries.map((entry) => (entry as BankLedger & { payment?: Payment }).payment).filter(Boolean),
    ...unassignedPayments,
  ] as Payment[];
  const exchangeDates = await loadExchangeDates(bankPayments.map((payment) => payment.referenceNumber));
  const from = filters.dateFrom ? dayStart(filters.dateFrom) : null;
  const to = filters.dateTo ? dayEnd(filters.dateTo) : null;
  const paymentDay = (payment?: Payment | null, fallback?: Date) =>
    payment ? effectivePaymentDate(payment, exchangeDates) : fallback || new Date();

  // Opening = account openingBalance (for selected / all) + prior ledger + prior unassigned
  const openingByBank = new Map<string, Decimal>();
  for (const account of accounts) {
    openingByBank.set(account.id, new Decimal(account.openingBalance || 0));
  }
  for (const entry of ledgerEntries) {
    const payment = (entry as BankLedger & { payment?: Payment }).payment;
    if (entry.entryType !== "POSTING") continue;
    if (payment && payment.status !== "POSTED") continue;
    const date = paymentDay(payment, entry.entryDate);
    if (!from || date >= from) continue;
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
  for (const payment of unassignedPayments) {
    if (payment.status !== "POSTED") continue;
    const date = paymentDay(payment, payment.date);
    if (!from || date >= from) continue;
    unassignedOpening = unassignedOpening.plus(signedCash(payment));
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
    if (entry.entryType === "REVERSAL" || (payment && payment.status !== "POSTED")) continue;
    const date = paymentDay(payment, entry.entryDate);
    if (from && date < from) continue;
    if (to && date > to) continue;
    const amount = new Decimal(entry.amount || 0);
    const isIn = entry.direction === "CREDIT";
    lines.push({
      id: entry.id,
      date,
      createdAt: entry.createdAt,
      description: payment
        ? paymentDescription(payment)
        : `Bank ${entry.entryType.toLowerCase()}`,
      status: payment?.status || "POSTED",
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
    if (payment.status !== "POSTED") continue;
    const date = paymentDay(payment, payment.date);
    if (from && date < from) continue;
    if (to && date > to) continue;
    const amount = new Decimal(payment.amount || 0);
    const cancelled = false;
    const isIn = payment.type === "PAYMENT_RECEIVED";
    lines.push({
      id: `unassigned-${payment.id}`,
      date,
      createdAt: payment.createdAt,
      description: paymentDescription(payment),
      status: payment.status,
      cancelled,
      bankIn: isIn ? amount : new Decimal(0),
      bankOut: !isIn ? amount : new Decimal(0),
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

type MetalMove = StockMovement & {
  metal?: { name?: string } | null;
  purity?: { label?: string } | null;
  purchase?: { invoiceNumber?: string; supplierName?: string; date?: Date; status?: string; cancelReason?: string | null } | null;
  sale?: { invoiceNumber?: string; buyerName?: string; date?: Date; status?: string; cancelReason?: string | null } | null;
  exchange?: { voucherNumber?: string; partyName?: string; date?: Date; status?: string; cancelReason?: string | null } | null;
  refine?: { voucherNumber?: string; partyName?: string; date?: Date; status?: string; cancelReason?: string | null } | null;
  adjustment?: { date?: Date; status?: string; cancelReason?: string | null } | null;
  openingStock?: { effectiveDate?: Date } | null;
};

function voucherHidden(row?: { status?: string; cancelReason?: string | null } | null) {
  if (!row) return false;
  return row.status === "CANCELLED" || row.status === "DRAFT";
}

function metalBusinessDate(row: MetalMove) {
  return row.purchase?.date || row.sale?.date || row.exchange?.date || row.refine?.date || row.adjustment?.date || row.openingStock?.effectiveDate || row.createdAt;
}

function metalGroupKey(row: MetalMove) {
  const parent = row.purchaseId || row.saleId || row.exchangeId || row.refineId;
  if (!parent) return `move:${row.id}`;
  if (row.refineId) return `${parent}|${row.metalId}|${row.purityId}|${row.movementType}`;
  return `${parent}|${row.metalId}|${row.purityId}`;
}

/** Metal Weight Ledger — one live row per voucher, dated on the voucher day. */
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

  const moves = (await StockMovement.findAll({
    where: movementWhere,
    include: [
      { model: Metal, as: "metal", attributes: ["id", "name", "code"] },
      { model: Purity, as: "purity", attributes: ["id", "label"] },
      {
        model: Purchase,
        as: "purchase",
        attributes: ["id", "invoiceNumber", "supplierName", "date", "status", "cancelReason"],
        required: false,
      },
      {
        model: Sale,
        as: "sale",
        attributes: ["id", "invoiceNumber", "buyerName", "date", "status", "cancelReason"],
        required: false,
      },
      {
        model: ExchangeEntry,
        as: "exchange",
        attributes: ["id", "voucherNumber", "partyName", "date", "status", "cancelReason"],
        required: false,
      },
      {
        model: RefineEntry,
        as: "refine",
        attributes: ["id", "voucherNumber", "partyName", "date", "status", "cancelReason"],
        required: false,
      },
      {
        model: StockAdjustment,
        as: "adjustment",
        attributes: ["id", "date", "status", "cancelReason"],
        required: false,
      },
      {
        model: OpeningStock,
        as: "openingStock",
        attributes: ["id", "effectiveDate"],
        required: false,
      },
    ],
    order: [
      ["createdAt", "ASC"],
      ["id", "ASC"],
    ],
  })) as MetalMove[];

  const grouped = new Map<string, { row: MetalMove; weight: Decimal; date: Date }>();
  for (const row of moves) {
    if (voucherHidden(row.purchase) || voucherHidden(row.sale) || voucherHidden(row.exchange) || voucherHidden(row.refine) || voucherHidden(row.adjustment)) {
      continue;
    }
    const key = metalGroupKey(row);
    const current = grouped.get(key);
    const weight = new Decimal(row.weightGrams || 0);
    if (!current) {
      grouped.set(key, { row, weight, date: metalBusinessDate(row) });
    } else {
      current.weight = current.weight.plus(weight);
      current.row = row;
      current.date = metalBusinessDate(row);
    }
  }

  const live = [...grouped.values()]
    .filter((item) => !item.weight.isZero())
    .sort((a, b) => a.date.getTime() - b.date.getTime() || a.row.id.localeCompare(b.row.id));

  const from = filters.dateFrom ? dayStart(filters.dateFrom) : null;
  const to = filters.dateTo ? dayEnd(filters.dateTo) : null;
  let opening = new Decimal(0);
  const period: typeof live = [];
  for (const item of live) {
    if (from && item.date < from) {
      opening = opening.plus(item.weight);
      continue;
    }
    if (to && item.date > to) continue;
    period.push(item);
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
      weightIn: "0.000",
      weightOut: "0.000",
      balance: grams(balance),
      metalName: "",
      purityLabel: "",
      href: null,
      movementType: "OPENING",
    });
  }

  for (const item of period) {
    const row = item.row;
    const weight = item.weight;
    const weightIn = weight.gt(0) ? weight : new Decimal(0);
    const weightOut = weight.lt(0) ? weight.abs() : new Decimal(0);
    balance = balance.plus(weight);
    totalIn = totalIn.plus(weightIn);
    totalOut = totalOut.plus(weightOut);
    const description = [
      row.movementType.replace(/_CANCEL$/, "").replace(/_/g, " "),
      row.purchase?.invoiceNumber || row.sale?.invoiceNumber || row.exchange?.voucherNumber || row.refine?.voucherNumber || row.reference || "",
      row.purchase?.supplierName || row.sale?.buyerName || row.exchange?.partyName || row.refine?.partyName || "",
      [row.metal?.name, row.purity?.label].filter(Boolean).join(" "),
    ].filter(Boolean).join(" · ");

    ledger.push({
      id: row.id,
      date: isoDate(item.date),
      createdAt: row.createdAt.toISOString(),
      description,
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
