import Decimal from "decimal.js";
import { Op } from "sequelize";
import { ExchangeEntry, ExchangeItem, Metal, Payment, Purchase, RefineEntry, Sale, SaleItem } from "@/backend/db";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { ensureSaleSchema } from "@/backend/db/ensure-sale";
import { ensureSaleItemSchema } from "@/backend/db/ensure-sale-item";
import { paymentStatusFromAmounts } from "@/shared/utils/invoice-settlement";
import { shopDayEnd, shopDayStart } from "@/shared/utils/dates";
import { metalLinesFromSale } from "./sale-service";
import { settlementDue } from "./exchange-service";
import { getBankLedgerReport, getMetalLedgerReport } from "./ledger-report-service";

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
  paymentStatus: string;
  billAmount: string;
  cashAmount: string;
  bankAmount: string;
  dueAmount: string;
  balance: string;
};

function money(value: Decimal) {
  return value.toFixed(2);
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

function tradeRow(input: {
  id: string;
  date: Date;
  href: string;
  kind: string;
  ref: string;
  party: string;
  cashIn: Decimal;
  cashOut: Decimal;
  weightOrMode: string;
  paymentStatus: string;
  billAmount?: Decimal;
  cashAmount?: Decimal;
  bankAmount?: Decimal;
  dueAmount?: Decimal;
}): RawDaybookRow {
  const signed = input.cashIn.minus(input.cashOut);
  return {
    id: input.id,
    date: input.date,
    href: input.href,
    kind: input.kind,
    ref: input.ref,
    party: input.party,
    amountIn: money(input.cashIn),
    amountOut: money(input.cashOut),
    signedAmount: money(signed),
    weightOrMode: input.weightOrMode,
    paymentStatus: input.paymentStatus,
    billAmount: money(input.billAmount || new Decimal(0)),
    cashAmount: money(input.cashAmount || new Decimal(0)),
    bankAmount: money(input.bankAmount || new Decimal(0)),
    dueAmount: money(input.dueAmount || new Decimal(0)),
  };
}

function paymentRow(row: Payment): RawDaybookRow {
  const amount = new Decimal(String(row.amount || 0));
  const received = row.type === "PAYMENT_RECEIVED";
  return tradeRow({
    id: `payment-${row.id}`,
    date: row.date,
    href: "/payments",
    kind: received ? "Receipt" : "Payment",
    ref: row.paymentNumber,
    party: row.partyName,
    cashIn: received ? amount : new Decimal(0),
    cashOut: received ? new Decimal(0) : amount,
    weightOrMode: row.paymentMode,
    paymentStatus: "PAID",
    billAmount: amount,
    cashAmount: row.paymentMode === "CASH" ? amount : new Decimal(0),
    bankAmount: row.paymentMode === "CASH" ? new Decimal(0) : amount,
    dueAmount: new Decimal(0),
  });
}

async function exchangeIdsForMetal(metalId: string) {
  const items = await ExchangeItem.findAll({
    where: { metalId },
    attributes: ["exchangeId"],
  });
  return [...new Set(items.map((item) => item.exchangeId))];
}

function paidMap(payments: Payment[], key: (payment: Payment) => string | null) {
  const map = new Map<string, Decimal>();
  for (const payment of payments) {
    const id = key(payment);
    if (!id) continue;
    map.set(id, (map.get(id) || new Decimal(0)).plus(payment.amount || 0));
  }
  return map;
}

function modeMap(payments: Payment[], key: (payment: Payment) => string | null, cash: boolean) {
  const map = new Map<string, Decimal>();
  for (const payment of payments) {
    const id = key(payment);
    if (!id) continue;
    const isCash = payment.paymentMode === "CASH";
    if (isCash !== cash) continue;
    map.set(id, (map.get(id) || new Decimal(0)).plus(payment.amount || 0));
  }
  return map;
}

async function loadPostedRows(where: Record<string, unknown>, metalId?: string | null) {
  await ensureSaleItemSchema();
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
  const [purchases, sales, payments, exchanges, refines] = await Promise.all([
    Purchase.findAll({
      where: { status: "POSTED", ...where, ...metalWhere },
      attributes: ["id", "date", "invoiceNumber", "supplierName", "totalAmount", "weightGrams"],
      order: [["date", "ASC"]],
    }),
    Sale.findAll({
      where: { status: "POSTED", ...where },
      attributes: ["id", "date", "invoiceNumber", "buyerName", "totalAmount", "weightGrams", "metalId", "purityId"],
      include: [{ model: SaleItem, as: "items", attributes: ["metalId", "purityId", "weightGrams", "totalAmount"] }],
      order: [["date", "ASC"]],
    }),
    Payment.findAll({
      where: { status: "POSTED" },
      attributes: [
        "id",
        "date",
        "type",
        "paymentNumber",
        "partyName",
        "amount",
        "paymentMode",
        "linkedSaleId",
        "linkedPurchaseId",
        "referenceNumber",
        "voucherKind",
      ],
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
        "targetFineWeight",
        "purchaseRate",
        "purchaseDiscount",
        "sellRate",
        "sellDiscount",
        "sellCharges",
        "makingAmount",
        "gstAmount",
        "pendingInvoice",
      ],
      order: [["date", "ASC"]],
    }),
    RefineEntry.findAll({
      where: { status: "POSTED", ...where, ...metalWhere },
      attributes: ["id", "date", "voucherNumber", "partyName", "outFine", "inFine"],
      order: [["date", "ASC"]],
    }),
  ]);

  const saleKey = (payment: Payment) => payment.linkedSaleId || null;
  const purchaseKey = (payment: Payment) => payment.linkedPurchaseId || null;
  const exchangeKey = (payment: Payment) =>
    payment.referenceNumber?.startsWith("EX-") ? payment.referenceNumber.slice(3) : null;
  const salePaid = paidMap(payments, saleKey);
  const purchasePaid = paidMap(payments, purchaseKey);
  const exchangePaid = paidMap(payments, exchangeKey);
  const saleCash = modeMap(payments, saleKey, true);
  const saleBank = modeMap(payments, saleKey, false);
  const purchaseCash = modeMap(payments, purchaseKey, true);
  const purchaseBank = modeMap(payments, purchaseKey, false);
  const exchangeCash = modeMap(payments, exchangeKey, true);
  const exchangeBank = modeMap(payments, exchangeKey, false);

  const tradeRows = [
    ...purchases.map((row) => {
      const paid = purchasePaid.get(row.id) || new Decimal(0);
      return tradeRow({
        id: `purchase-${row.id}`,
        date: row.date,
        href: "/purchases",
        kind: "Purchase",
        ref: row.invoiceNumber,
        party: row.supplierName,
        cashIn: new Decimal(0),
        cashOut: paid,
        weightOrMode: String(row.weightGrams),
        paymentStatus: paymentStatusFromAmounts(row.totalAmount, paid),
        billAmount: new Decimal(String(row.totalAmount || 0)),
        cashAmount: purchaseCash.get(row.id) || new Decimal(0),
        bankAmount: purchaseBank.get(row.id) || new Decimal(0),
        dueAmount: Decimal.max(0, new Decimal(String(row.totalAmount || 0)).minus(paid)),
      });
    }),
    ...sales
      .filter((row) => {
        if (!metalId) return true;
        return metalLinesFromSale({
          metalId: row.metalId,
          purityId: row.purityId,
          weightGrams: row.weightGrams,
          totalAmount: row.totalAmount,
          items: (row as Sale & { items?: Array<{ metalId: string; purityId: string; weightGrams: string | number; totalAmount: string | number }> }).items,
        }).some((line) => line.metalId === metalId);
      })
      .map((row) => {
      const paid = salePaid.get(row.id) || new Decimal(0);
      const weight = metalLinesFromSale({
        metalId: row.metalId,
        purityId: row.purityId,
        weightGrams: row.weightGrams,
        totalAmount: row.totalAmount,
        items: (row as Sale & { items?: Array<{ metalId: string; purityId: string; weightGrams: string | number; totalAmount: string | number }> }).items,
      }).reduce((sum, line) => sum.plus(line.weightGrams || 0), new Decimal(0));
      return tradeRow({
        id: `sale-${row.id}`,
        date: row.date,
        href: "/sales",
        kind: "Sale",
        ref: row.invoiceNumber,
        party: row.buyerName,
        cashIn: paid,
        cashOut: new Decimal(0),
        weightOrMode: weight.toFixed(3),
        paymentStatus: paymentStatusFromAmounts(row.totalAmount, paid),
        billAmount: new Decimal(String(row.totalAmount || 0)),
        cashAmount: saleCash.get(row.id) || new Decimal(0),
        bankAmount: saleBank.get(row.id) || new Decimal(0),
        dueAmount: Decimal.max(0, new Decimal(String(row.totalAmount || 0)).minus(paid)),
      });
    }),
    ...exchanges.map((row) => {
      const paid = exchangePaid.get(row.id) || new Decimal(0);
      const dueInfo = settlementDue(row);
      const due = dueInfo.amount;
      const sell = dueInfo.type === "PAYMENT_RECEIVED";
      const pendingBill = Boolean(row.pendingInvoice);
      return tradeRow({
        id: `exchange-${row.id}`,
        date: row.date,
        href: "/exchanges",
        kind: `Exchange ${row.mode}`,
        ref: row.voucherNumber,
        party: row.partyName,
        cashIn: sell ? paid : new Decimal(0),
        cashOut: sell ? new Decimal(0) : paid,
        weightOrMode: String(row.fineWeight || row.grossWeight || 0),
        paymentStatus: due.gt(0)
          ? paymentStatusFromAmounts(due, paid)
          : pendingBill && paid.lte(0)
            ? "PENDING"
            : "PAID",
        billAmount: due,
        cashAmount: exchangeCash.get(row.id) || new Decimal(0),
        bankAmount: exchangeBank.get(row.id) || new Decimal(0),
        dueAmount: Decimal.max(0, due.minus(paid)),
      });
    }),
    ...refines.map((row) =>
      tradeRow({
        id: `refine-${row.id}`,
        date: row.date,
        href: "/refines",
        kind: "Refine",
        ref: row.voucherNumber,
        party: row.partyName,
        cashIn: new Decimal(0),
        cashOut: new Decimal(0),
        weightOrMode: String(row.inFine || row.outFine || 0),
        paymentStatus: "—",
        billAmount: new Decimal(0),
        cashAmount: new Decimal(0),
        bankAmount: new Decimal(0),
        dueAmount: new Decimal(0),
      }),
    ),
  ];

  const range = where.date as { [Op.gte]?: Date; [Op.lte]?: Date; [Op.lt]?: Date } | undefined;
  const standalone = metalId
    ? []
    : payments
        .filter((payment) => !payment.linkedSaleId && !payment.linkedPurchaseId && !payment.referenceNumber?.startsWith("EX-"))
        .filter((payment) => {
          if (!range) return true;
          const time = payment.date.getTime();
          const gte = range[Op.gte];
          const lte = range[Op.lte];
          const lt = range[Op.lt];
          if (gte && time < gte.getTime()) return false;
          if (lte && time > lte.getTime()) return false;
          if (lt && time >= lt.getTime()) return false;
          return true;
        })
        .map(paymentRow);

  return [...tradeRows, ...standalone].sort((a, b) => {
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
  bankOpening: string;
  bankIn: string;
  bankOut: string;
  bankClosing: string;
  metalOpening: string;
  metalIn: string;
  metalOut: string;
  metalClosing: string;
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
  const [priorRows, periodRows, bankLedger, metalLedger] = await Promise.all([
    priorWhere ? loadPostedRows(priorWhere, metalId) : Promise.resolve([]),
    loadPostedRows(dateRange(filters.dateFrom, filters.dateTo), metalId),
    getBankLedgerReport({ dateFrom: filters.dateFrom || undefined, dateTo: filters.dateTo || undefined }),
    getMetalLedgerReport({
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
      metalId: metalId || undefined,
    }),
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
    bankOpening: bankLedger.openingBalance,
    bankIn: bankLedger.totals.in,
    bankOut: bankLedger.totals.out,
    bankClosing: bankLedger.closingBalance,
    metalOpening: metalLedger.openingBalance,
    metalIn: metalLedger.totals.in,
    metalOut: metalLedger.totals.out,
    metalClosing: metalLedger.closingBalance,
  };
}
