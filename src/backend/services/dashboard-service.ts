import Decimal from "decimal.js";
import {
  Counterparty,
  ExchangeEntry,
  Op,
  Payment,
  Purchase,
  RateBlock,
  RefineEntry,
  Sale,
} from "@/backend/db";
import { getDebitCreditReport } from "@/backend/services/debit-credit-report";
import { listPendingInvoicePurchases } from "@/backend/services/purchase-service";
import { listPendingInvoiceExchanges } from "@/backend/services/exchange-service";
import {
  getPurchaseRegisterReport,
  getSalesRegisterReport,
  parseDateRange,
} from "@/backend/services/report-service";
import { listPendingInvoiceSales } from "@/backend/services/sale-service";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { ensureSaleSchema } from "@/backend/db/ensure-sale";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { ensureRefineSchema } from "@/backend/db/ensure-refine";
import { getShopMoneyBalances } from "@/backend/services/shop-money-service";
import { ensureRateBlockSchema } from "@/backend/services/rate-block-service";
import { getStockBalancesInOneRead, listStockMovements } from "@/backend/services/stock-service";

export interface DashboardFilters {
  dateFrom?: string | null;
  dateTo?: string | null;
}

export interface DashboardActivityRow {
  id: string;
  href: string;
  primary: string;
  secondary: string;
  amount: string;
  status: string;
  date: string;
}

export interface DashboardStockRow {
  id: string;
  metalCode: string;
  metalName: string;
  purityLabel: string;
  grams: string;
}

export interface DashboardSnapshot {
  dateFrom: string | null;
  dateTo: string | null;
  error: string | null;
  stock: {
    goldGrams: string;
    silverGrams: string;
    rows: DashboardStockRow[];
  };
  purchases: {
    amount: string;
    postedCount: number;
    weightGrams: string;
    thisMonthAmount: string | null;
    thisMonthCount: number | null;
  };
  sales: {
    amount: string;
    postedCount: number;
    weightGrams: string;
    thisMonthAmount: string | null;
    thisMonthCount: number | null;
  };
  receiptsAmount: string;
  paymentsAmount: string;
  shopMoney: {
    cash: string;
    bank: string;
    totalMoney: string;
    bankAccounts?: Array<{ id: string; accountName: string; bankName: string; accountReference: string; currentBalance: string }>;
  };
  outstanding: {
    receivable: string;
    payable: string;
    balance: string;
  };
  pendingInvoices: number;
  activeParties: number;
  activeBookings: number;
  activity: {
    exchangeCount: number;
    exchangeFine: string;
    bookingSaleCount: number;
    bookingPurchaseCount: number;
    refineCount: number;
  };
  recentPurchases: DashboardActivityRow[];
  recentSales: DashboardActivityRow[];
  recentPayments: DashboardActivityRow[];
  recentBookings: DashboardActivityRow[];
  recentExchanges: DashboardActivityRow[];
  recentRefines: DashboardActivityRow[];
  recentMovements: Array<{
    id: string;
    date: string;
    event: string;
    metal: string;
    weightGrams: string;
    reference: string;
    user: string;
  }>;
}

export function sumStockByMetal(
  positions: Array<{ metalCode: string; currentWeightGrams: Decimal | string | number }>
): { gold: Decimal; silver: Decimal } {
  return positions.reduce(
    (totals, position) => {
      const weight = new Decimal(position.currentWeightGrams || 0);
      if (position.metalCode === "GOLD") totals.gold = totals.gold.plus(weight);
      if (position.metalCode === "SILVER") totals.silver = totals.silver.plus(weight);
      return totals;
    },
    { gold: new Decimal(0), silver: new Decimal(0) }
  );
}

function cleanDate(value?: string | null): string | null {
  const trimmed = value?.trim() || "";
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function monthToDate(now = new Date()): { dateFrom: string; dateTo: string } {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return {
    dateFrom: `${now.getFullYear()}-${month}-01`,
    dateTo: `${now.getFullYear()}-${month}-${day}`,
  };
}

function rangeWhere(field: "date" | "createdAt", dateFrom: string | null, dateTo: string | null) {
  const range = parseDateRange(dateFrom, dateTo);
  if (!range) return {};
  return {
    [field]: {
      ...(range.gte ? { [Op.gte]: range.gte } : {}),
      ...(range.lte ? { [Op.lte]: range.lte } : {}),
    },
  };
}

/** Same UTC day bounds as the Payments list. */
function paymentDateWhere(dateFrom: string | null, dateTo: string | null) {
  if (!dateFrom && !dateTo) return {};
  return {
    date: {
      ...(dateFrom ? { [Op.gte]: new Date(`${dateFrom}T00:00:00.000Z`) } : {}),
      ...(dateTo ? { [Op.lte]: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
    },
  };
}

function isoDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export async function getDashboardSnapshot(filters: DashboardFilters = {}): Promise<DashboardSnapshot> {
  const dateFrom = cleanDate(filters.dateFrom);
  const dateTo = cleanDate(filters.dateTo);
  const empty = emptySnapshot(dateFrom, dateTo);

  if (dateFrom && dateTo && dateFrom > dateTo) {
    return { ...empty, error: "Date from is after date to." };
  }

  await Promise.all([
    ensureExchangeSchema(),
    ensureRefineSchema(),
    ensurePurchaseSchema(),
    ensureSaleSchema(),
    ensurePaymentSchema(),
    ensurePartyCreditSchema(),
  ]);
  const reportFilters = { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined };
  const month = dateFrom || dateTo ? null : monthToDate();

  const [
    positions,
    purchases,
    sales,
    monthPurchases,
    monthSales,
    receipts,
    paymentsMade,
    debitCredit,
    pendingPurchases,
    pendingSales,
    pendingExchanges,
    activeParties,
    activeBookings,
    recentPurchases,
    recentSales,
    recentPayments,
    recentBookings,
    recentExchanges,
    recentRefines,
    movements,
    shopMoney,
  ] = await Promise.all([
    getStockBalancesInOneRead(),
    getPurchaseRegisterReport(reportFilters),
    getSalesRegisterReport(reportFilters),
    month ? getPurchaseRegisterReport(month) : Promise.resolve(null),
    month ? getSalesRegisterReport(month) : Promise.resolve(null),
    Payment.sum("amount", {
      where: { status: "POSTED", type: "PAYMENT_RECEIVED", ...paymentDateWhere(dateFrom, dateTo) },
    }),
    Payment.sum("amount", {
      where: { status: "POSTED", type: "PAYMENT_MADE", ...paymentDateWhere(dateFrom, dateTo) },
    }),
    getDebitCreditReport(reportFilters),
    listPendingInvoicePurchases(reportFilters),
    listPendingInvoiceSales(reportFilters),
    listPendingInvoiceExchanges(reportFilters),
    Counterparty.count({ where: { isActive: true } }),
    RateBlock.count({
      where: { status: "ACTIVE", validUntil: { [Op.gte]: new Date() } },
    }),
    Purchase.findAll({
      where: rangeWhere("date", dateFrom, dateTo),
      attributes: ["id", "invoiceNumber", "date", "supplierName", "totalAmount", "status"],
      order: [["date", "DESC"], ["createdAt", "DESC"]],
      limit: 5,
    }),
    Sale.findAll({
      where: rangeWhere("date", dateFrom, dateTo),
      attributes: ["id", "invoiceNumber", "date", "buyerName", "totalAmount", "status"],
      order: [["date", "DESC"], ["createdAt", "DESC"]],
      limit: 5,
    }),
    Payment.findAll({
      where: paymentDateWhere(dateFrom, dateTo),
      attributes: ["id", "paymentNumber", "date", "partyName", "amount", "type", "status", "paymentMode"],
      order: [["date", "DESC"], ["createdAt", "DESC"]],
      limit: 5,
    }),
    RateBlock.findAll({
      where: rangeWhere("createdAt", dateFrom, dateTo),
      attributes: ["id", "blockNumber", "createdAt", "blockedWeightGrams", "status", "counterpartyId"],
      include: [{ model: Counterparty, as: "counterparty", attributes: ["name"] }],
      order: [["createdAt", "DESC"]],
      limit: 5,
    }),
    ExchangeEntry.findAll({
      where: rangeWhere("date", dateFrom, dateTo),
      attributes: ["id", "voucherNumber", "date", "partyName", "status"],
      order: [["date", "DESC"], ["createdAt", "DESC"]],
      limit: 5,
    }),
    RefineEntry.findAll({
      where: rangeWhere("date", dateFrom, dateTo),
      attributes: ["id", "voucherNumber", "date", "partyName"],
      order: [["date", "DESC"], ["createdAt", "DESC"]],
      limit: 5,
    }),
    listStockMovements({ limit: 6 }),
    getShopMoneyBalances(),
  ]);

  await ensureRateBlockSchema();
  const postedExchange = { status: "POSTED" as const, ...paymentDateWhere(dateFrom, dateTo) };
  const [exchangeCount, exchangeFine, bookingSaleCount, bookingPurchaseCount, refineCount] = await Promise.all([
    ExchangeEntry.count({ where: postedExchange }),
    ExchangeEntry.sum("fineWeight", { where: postedExchange }),
    RateBlock.count({ where: { bookingSide: "SALE", status: { [Op.ne]: "CANCELLED" } } }),
    RateBlock.count({ where: { bookingSide: "PURCHASE", status: { [Op.ne]: "CANCELLED" } } }),
    RefineEntry.count({ where: paymentDateWhere(dateFrom, dateTo) }),
  ]);

  const stock = sumStockByMetal(positions);
  const stockRows = positions
    .filter((position) => !position.currentWeightGrams.isZero())
    .map((position) => ({
      id: `${position.metalId}-${position.purityId}`,
      metalCode: position.metalCode,
      metalName: position.metalName,
      purityLabel: position.purityLabel,
      grams: position.currentWeightGrams.toFixed(4),
    }))
    .sort((a, b) => a.metalName.localeCompare(b.metalName) || a.purityLabel.localeCompare(b.purityLabel));

  return {
    dateFrom,
    dateTo,
    error: null,
    stock: {
      goldGrams: stock.gold.toFixed(4),
      silverGrams: stock.silver.toFixed(4),
      rows: stockRows,
    },
    purchases: {
      amount: purchases.summary.totalPurchaseAmount.toFixed(2),
      postedCount: purchases.summary.postedCount,
      weightGrams: purchases.summary.totalPurchaseWeightGrams.toFixed(4),
      thisMonthAmount: monthPurchases ? monthPurchases.summary.totalPurchaseAmount.toFixed(2) : null,
      thisMonthCount: monthPurchases ? monthPurchases.summary.postedCount : null,
    },
    sales: {
      amount: sales.summary.totalSalesAmount.toFixed(2),
      postedCount: sales.summary.postedCount,
      weightGrams: sales.summary.totalSoldWeightGrams.toFixed(4),
      thisMonthAmount: monthSales ? monthSales.summary.totalSalesAmount.toFixed(2) : null,
      thisMonthCount: monthSales ? monthSales.summary.postedCount : null,
    },
    receiptsAmount: new Decimal(receipts || 0).toFixed(2),
    paymentsAmount: new Decimal(paymentsMade || 0).toFixed(2),
    shopMoney: {
      cash: shopMoney.cash,
      bank: shopMoney.bank,
      totalMoney: shopMoney.totalMoney,
      bankAccounts: shopMoney.bankAccounts,
    },
    outstanding: {
      receivable: debitCredit.totals.debit,
      payable: debitCredit.totals.credit,
      balance: debitCredit.totals.balance,
    },
    pendingInvoices: pendingPurchases.length + pendingSales.length + pendingExchanges.length,
    activeParties,
    activeBookings,
    activity: {
      exchangeCount,
      exchangeFine: new Decimal(exchangeFine || 0).toFixed(4),
      bookingSaleCount,
      bookingPurchaseCount,
      refineCount,
    },
    recentPurchases: recentPurchases.map((row) => ({
      id: row.id,
      href: "/purchases",
      primary: row.invoiceNumber,
      secondary: row.supplierName,
      amount: new Decimal(row.totalAmount || 0).toFixed(2),
      status: row.status,
      date: isoDate(row.date),
    })),
    recentSales: recentSales.map((row) => ({
      id: row.id,
      href: "/sales",
      primary: row.invoiceNumber,
      secondary: row.buyerName,
      amount: new Decimal(row.totalAmount || 0).toFixed(2),
      status: row.status,
      date: isoDate(row.date),
    })),
    recentPayments: recentPayments.map((row) => ({
      id: row.id,
      href: "/payments",
      primary: row.paymentNumber,
      secondary: `${row.partyName} · ${row.paymentMode}`,
      amount: new Decimal(row.amount || 0).toFixed(2),
      status: `${row.type === "PAYMENT_RECEIVED" ? "Receipt" : "Payment"} · ${row.status}`,
      date: isoDate(row.date),
    })),
    recentBookings: recentBookings.map((row) => ({
      id: row.id,
      href: "/rate-blocks",
      primary: row.blockNumber,
      secondary: (row as { counterparty?: { name?: string } }).counterparty?.name || "Party",
      amount: `${new Decimal(row.blockedWeightGrams || 0).toFixed(4)} g`,
      status: row.status,
      date: isoDate(row.createdAt),
    })),
    recentExchanges: recentExchanges.map((row) => ({
      id: row.id,
      href: "/exchanges",
      primary: row.voucherNumber,
      secondary: row.partyName,
      amount: "",
      status: row.status,
      date: isoDate(row.date),
    })),
    recentRefines: recentRefines.map((row) => ({
      id: row.id,
      href: "/refines",
      primary: row.voucherNumber,
      secondary: row.partyName,
      amount: "",
      status: "",
      date: isoDate(row.date),
    })),
    recentMovements: movements.map((movement) => ({
      id: movement.id,
      date: isoDate(movement.createdAt),
      event: movement.movementType,
      metal: `${movement.metal?.name || ""} (${movement.purity?.label || ""})`,
      weightGrams: new Decimal(movement.weightGrams || 0).toFixed(4),
      reference: movement.reference || "",
      user: movement.createdBy?.name || "System",
    })),
  };
}

function emptySnapshot(dateFrom: string | null, dateTo: string | null): DashboardSnapshot {
  return {
    dateFrom,
    dateTo,
    error: null,
    stock: { goldGrams: "0.0000", silverGrams: "0.0000", rows: [] },
    purchases: { amount: "0.00", postedCount: 0, weightGrams: "0.0000", thisMonthAmount: null, thisMonthCount: null },
    sales: { amount: "0.00", postedCount: 0, weightGrams: "0.0000", thisMonthAmount: null, thisMonthCount: null },
    receiptsAmount: "0.00",
    paymentsAmount: "0.00",
    shopMoney: { cash: "0.00", bank: "0.00", totalMoney: "0.00", bankAccounts: [] },
    outstanding: { receivable: "0.00", payable: "0.00", balance: "0.00" },
    pendingInvoices: 0,
    activeParties: 0,
    activeBookings: 0,
    activity: { exchangeCount: 0, exchangeFine: "0.0000", bookingSaleCount: 0, bookingPurchaseCount: 0, refineCount: 0 },
    recentPurchases: [],
    recentSales: [],
    recentPayments: [],
    recentBookings: [],
    recentExchanges: [],
    recentRefines: [],
    recentMovements: [],
  };
}
