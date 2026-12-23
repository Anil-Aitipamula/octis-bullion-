import Decimal from "decimal.js";
import { Op } from "sequelize";
import { ExchangeEntry, ExchangeItem, Metal, Payment, Purchase, Sale } from "@/backend/db";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { ensureSaleSchema } from "@/backend/db/ensure-sale";
import { shopDayEnd, shopDayStart } from "@/shared/utils/dates";

export type DaybookRow = {
  id: string;
  date: Date;
  href: string;
  kind: string;
  ref: string;
  party: string;
  amountIn: string;
  amountOut: string;
  signedAmount: string;
  weightOrMode: string;
  balance: string;
};

function money(value: Decimal) {
  return value.toFixed(2);
}

function signedFromInOut(amountIn: Decimal, amountOut: Decimal) {
  return amountIn.minus(amountOut);
}

function dateRange(dateFrom?: string | null, dateTo?: string | null) {
  if (!dateFrom && !dateTo) return {};
  return {
    date: {
      ...(dateFrom ? { [Op.gte]: shopDayStart(dateFrom) } : {}),
      ...(dateTo ? { [Op.lte]: shopDayEnd(dateTo) } : {}),
    },
  };
}

function beforeRange(dateFrom?: string | null) {
  if (!dateFrom) return null;
  return { date: { [Op.lt]: shopDayStart(dateFrom) } };
}

type RawDaybookRow = Omit<DaybookRow, "balance">;

function purchaseRow(row: Purchase): RawDaybookRow {
  const amount = new Decimal(String(row.totalAmount || 0));
  return {
    id: `purchase-${row.id}`,
    date: row.date,
    href: "/purchases",
    kind: "Purchase",
    ref: row.invoiceNumber,
    party: row.supplierName,
    amountIn: "0.00",
    amountOut: money(amount),
    signedAmount: money(amount.negated()),
    weightOrMode: String(row.weightGrams),
  };
}

function saleRow(row: Sale): RawDaybookRow {
  const amount = new Decimal(String(row.totalAmount || 0));
  return {
    id: `sale-${row.id}`,
    date: row.date,
    href: "/sales",
    kind: "Sale",
    ref: row.invoiceNumber,
    party: row.buyerName,
    amountIn: money(amount),
    amountOut: "0.00",
    signedAmount: money(amount),
    weightOrMode: String(row.weightGrams),
  };
}

function paymentRow(row: Payment): RawDaybookRow {
  const amount = new Decimal(String(row.amount || 0));
  const received = row.type === "PAYMENT_RECEIVED";
  return {
    id: `payment-${row.id}`,
    date: row.date,
    href: "/payments",
    kind: received ? "Receipt" : "Payment",
    ref: row.paymentNumber,
    party: row.partyName,
    amountIn: received ? money(amount) : "0.00",
    amountOut: received ? "0.00" : money(amount),
    signedAmount: money(received ? amount : amount.negated()),
    weightOrMode: row.paymentMode,
  };
}

function exchangeRow(row: ExchangeEntry): RawDaybookRow {
  const sellIn = new Decimal(String(row.sellReceipt || 0));
  const purchaseOut = new Decimal(String(row.purchaseReceipt || 0));
  const signed = signedFromInOut(sellIn, purchaseOut);
  return {
    id: `exchange-${row.id}`,
    date: row.date,
    href: "/exchanges",
    kind: `Exchange ${row.mode}`,
    ref: row.voucherNumber,
    party: row.partyName,
    amountIn: money(sellIn),
    amountOut: money(purchaseOut),
    signedAmount: money(signed),
    weightOrMode: String(row.fineWeight || row.grossWeight || 0),
  };
}

async function exchangeIdsForMetal(metalId: string) {
  const items = await ExchangeItem.findAll({
    where: { metalId },
    attributes: ["exchangeId"],
  });
  return [...new Set(items.map((item) => item.exchangeId))];
}

async function loadPostedRows(where: Record<string, unknown>, metalId?: string | null) {
  const metalWhere = metalId ? { metalId } : {};
  const exchangeItemIds = metalId ? await exchangeIdsForMetal(metalId) : [];
  const exchangeWhere = metalId
    ? {
        [Op.or]: [
          { metalId },
          ...(exchangeItemIds.length > 0 ? [{ id: { [Op.in]: exchangeItemIds } }] : []),
        ],
      }
    : {};
  const [purchases, sales, payments, exchanges] = await Promise.all([
    Purchase.findAll({
      where: { status: "POSTED", ...where, ...metalWhere },
      attributes: ["id", "date", "invoiceNumber", "supplierName", "totalAmount", "weightGrams"],
      order: [["date", "ASC"]],
    }),
    Sale.findAll({
      where: { status: "POSTED", ...where, ...metalWhere },
      attributes: ["id", "date", "invoiceNumber", "buyerName", "totalAmount", "weightGrams"],
      order: [["date", "ASC"]],
    }),
    metalId
      ? Promise.resolve([])
      : Payment.findAll({
          where: { status: "POSTED", ...where },
          attributes: ["id", "date", "type", "paymentNumber", "partyName", "amount", "paymentMode"],
          order: [["date", "ASC"]],
        }),
    ExchangeEntry.findAll({
      where: { status: "POSTED", ...where, ...exchangeWhere },
      attributes: [
        "id",
        "date",
        "mode",
        "voucherNumber",
        "partyName",
        "sellReceipt",
        "purchaseReceipt",
        "fineWeight",
        "grossWeight",
      ],
      order: [["date", "ASC"]],
    }),
  ]);
  return [
    ...purchases.map(purchaseRow),
    ...sales.map(saleRow),
    ...payments.map(paymentRow),
    ...exchanges.map(exchangeRow),
  ].sort((a, b) => {
    const byDate = a.date.getTime() - b.date.getTime();
    if (byDate !== 0) return byDate;
    return a.ref.localeCompare(b.ref);
  });
}

export async function getDaybookReport(filters: {
  dateFrom?: string | null;
  dateTo?: string | null;
  metalId?: string | null;
}): Promise<{
  openingBalance: string;
  closingBalance: string;
  totals: { in: string; out: string };
  rows: DaybookRow[];
  metalId: string | null;
  metals: Array<{ id: string; name: string; code: string }>;
}> {
  await Promise.all([
    ensurePurchaseSchema(),
    ensureSaleSchema(),
    ensureExchangeSchema(),
    ensurePartyCreditSchema(),
  ]);
  const metalId = filters.metalId?.trim() || null;
  const metals = (
    await Metal.findAll({
      where: { isActive: true },
      attributes: ["id", "name", "code"],
      order: [["name", "ASC"]],
      raw: true,
    })
  ).map((row) => ({
    id: String((row as { id: string }).id),
    name: String((row as { name: string }).name),
    code: String((row as { code: string }).code),
  }));
  const priorWhere = beforeRange(filters.dateFrom);
  const [priorRows, periodRows] = await Promise.all([
    priorWhere ? loadPostedRows(priorWhere, metalId) : Promise.resolve([]),
    loadPostedRows(dateRange(filters.dateFrom, filters.dateTo), metalId),
  ]);

  let balance = priorRows.reduce(
    (sum, row) => sum.plus(row.signedAmount),
    new Decimal(0),
  );
  const openingBalance = money(balance);
  let totalIn = new Decimal(0);
  let totalOut = new Decimal(0);

  const rows: DaybookRow[] = periodRows.map((row) => {
    const amountIn = new Decimal(row.amountIn);
    const amountOut = new Decimal(row.amountOut);
    totalIn = totalIn.plus(amountIn);
    totalOut = totalOut.plus(amountOut);
    balance = balance.plus(row.signedAmount);
    return { ...row, balance: money(balance) };
  });

  return {
    openingBalance,
    closingBalance: money(balance),
    totals: { in: money(totalIn), out: money(totalOut) },
    rows,
    metalId,
    metals,
  };
}
