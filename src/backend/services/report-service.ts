/**
 * ReportService — Bullion Phase B3
 *
 * Dedicated authoritative reporting service for the Bullion platform.
 * Clean pure Sequelize implementation.
 *
 * CORE INVARIANTS:
 * 1. REPORTS RECONCILE WITH UNDERLYING TRANSACTIONS:
 *    - All figures derive from authoritative domain tables (Purchase, Sale, StockMovement).
 * 2. CANCELLATION ISOLATION:
 *    - Cancelled transactions (status === "CANCELLED") do NOT contribute to active purchase
 *      or sales totals, nor to supplier/buyer summaries or profit calculations.
 *    - Reversal movements remain visible in audit logs, transaction history, and stock ledger.
 * 3. DECIMAL PRECISION:
 *    - All financial values, rates, weights, averages, cost basis, and margins are computed
 *      strictly with Decimal.js to prevent IEEE-754 floating-point inaccuracies.
 * 4. WEIGHTED AVERAGES:
 *    - Weighted Average Rate = Total Value / Total Weight.
 *    - Handled safely when Total Weight = 0 (defaults to 0, never produces NaN or Infinity).
 * 5. PROFIT METHODOLOGY:
 *    - Transparently documented as "Weighted Average Cost Basis".
 */

import Decimal from "decimal.js";
import { Op } from "sequelize";
import {
  Purchase,
  Sale,
  SaleItem,
  StockMovement,
  Metal,
  Purity,
  User,
  StockAdjustment,
  OpeningStock,
  ExchangeEntry,
  RefineEntry,
} from "@/backend/db";
import type { MovementType } from "@/backend/db/types";
import { getAllStockPositions, getDetailedStockPositions } from "./stock-service";
import { ensureSaleItemSchema } from "@/backend/db/ensure-sale-item";
import { ensureSaleSchema } from "@/backend/db/ensure-sale";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { metalLinesFromSale } from "./sale-service";
import { isDeletedTrade } from "@/shared/utils/draft-deletion";
import { shopDayEnd, shopDayStart } from "@/shared/utils/dates";
import { calculatePurchaseBilling } from "@/shared/utils/sale-billing";
import { stockBusinessDate } from "./stock-voucher-date";

// ---------------------------------------------------------------------------
// Types & Interfaces
// ---------------------------------------------------------------------------

export interface BaseReportFilters {
  dateFrom?: string | null;
  dateTo?: string | null;
  metalId?: string | null;
  purityId?: string | null;
  counterpartyId?: string | null;
  status?: string | null;
  search?: string | null;
}

export interface DateRange {
  gte?: Date;
  lte?: Date;
}

/**
 * Shop-day bounds for a YYYY-MM-DD range.
 * Start is 00:00 IST and end is 23:59:59.999 IST, so an evening voucher
 * stays on the calendar day the register shows.
 */
export function parseDateRange(
  dateFrom?: string | null,
  dateTo?: string | null
): DateRange | undefined {
  if (!dateFrom && !dateTo) return undefined;

  const range: DateRange = {};

  if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom.trim())) {
    range.gte = shopDayStart(dateFrom.trim());
  }

  if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo.trim())) {
    range.lte = shopDayEnd(dateTo.trim());
  }

  return Object.keys(range).length > 0 ? range : undefined;
}

function allocatedSaleAmount(
  sale: { totalAmount: number | string },
  matchingLines: Array<{ totalAmount: number | string }>,
  allLines?: Array<{ totalAmount: number | string }>,
) {
  const header = new Decimal(sale.totalAmount.toString());
  const source = allLines && allLines.length > 0 ? allLines : matchingLines;
  const lineSum = source.reduce((sum, line) => sum.plus(line.totalAmount || 0), new Decimal(0));
  if (lineSum.lte(0)) return header;
  const matchingSum = matchingLines.reduce((sum, line) => sum.plus(line.totalAmount || 0), new Decimal(0));
  return header.times(matchingSum).div(lineSum);
}

function saleLines(sale: Sale) {
  return metalLinesFromSale({
    metalId: sale.metalId,
    purityId: sale.purityId,
    weightGrams: sale.weightGrams,
    totalAmount: sale.totalAmount,
    items: (sale as Sale & { items?: Array<{ metalId: string; purityId: string; weightGrams: string | number; totalAmount: string | number }> }).items,
  });
}

// ---------------------------------------------------------------------------
// 1. Purchase Register
// ---------------------------------------------------------------------------

export interface PurchaseRegisterRow {
  id: string;
  invoiceNumber: string;
  date: Date;
  supplierName: string;
  supplierContact: string | null;
  counterpartyId: string | null;
  metalId: string;
  metalCode: string;
  metalName: string;
  purityId: string;
  purityLabel: string;
  weightGrams: Decimal;
  ratePerGram: Decimal;
  totalAmount: Decimal;
  paymentMode: string;
  status: "DRAFT" | "POSTED" | "CANCELLED";
  cancelReason: string | null;
  cancelledAt: Date | null;
  notes: string | null;
}

export interface PurchaseRegisterSummary {
  totalPurchaseWeightGrams: Decimal;
  totalPurchaseAmount: Decimal;
  weightedAverageRate: Decimal;
  totalPurchasesCount: number;
  postedCount: number;
  cancelledCount: number;
  draftCount: number;
}

export interface PurchaseRegisterResult {
  summary: PurchaseRegisterSummary;
  rows: PurchaseRegisterRow[];
}

export async function getPurchaseRegisterReport(
  filters: BaseReportFilters = {}
): Promise<PurchaseRegisterResult> {
  await Promise.all([ensurePurchaseSchema(), ensurePartyCreditSchema()]);
  const dateRange = parseDateRange(filters.dateFrom, filters.dateTo);

  const where: any = {};

  if (dateRange) {
    where.date = {};
    if (dateRange.gte) where.date[Op.gte] = dateRange.gte;
    if (dateRange.lte) where.date[Op.lte] = dateRange.lte;
  }

  if (filters.metalId) where.metalId = filters.metalId;
  if (filters.purityId) where.purityId = filters.purityId;
  if (filters.counterpartyId) where.counterpartyId = filters.counterpartyId;

  if (filters.status && filters.status !== "ALL") {
    where.status = filters.status;
  } else {
    where.status = { [Op.ne]: "CANCELLED" };
  }

  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { invoiceNumber: { [Op.like]: q } },
      { supplierName: { [Op.like]: q } },
      { notes: { [Op.like]: q } },
    ];
  }

  const purchases = (await Purchase.findAll({
    where,
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
    ],
    order: [
      ["date", "DESC"],
      ["createdAt", "DESC"],
    ],
  })).filter((purchase) => !isDeletedTrade(purchase));

  let totalWeight = new Decimal(0);
  let totalAmount = new Decimal(0);
  let postedCount = 0;
  let cancelledCount = 0;
  let draftCount = 0;

  const rows: PurchaseRegisterRow[] = purchases.map((p) => {
    const weight = new Decimal(p.weightGrams.toString());
    const rate = new Decimal(p.ratePerGram.toString());
    const amount = new Decimal(p.totalAmount.toString());

    if (p.status === "POSTED") {
      totalWeight = totalWeight.plus(weight);
      totalAmount = totalAmount.plus(amount);
      postedCount++;
    } else if (p.status === "CANCELLED") {
      cancelledCount++;
    } else if (p.status === "DRAFT") {
      draftCount++;
    }

    const metal = (p as any).metal;
    const purity = (p as any).purity;

    return {
      id: p.id,
      invoiceNumber: p.invoiceNumber,
      date: p.date,
      supplierName: p.supplierName,
      supplierContact: p.supplierContact,
      counterpartyId: p.counterpartyId,
      metalId: p.metalId,
      metalCode: metal?.code ?? "",
      metalName: metal?.name ?? "",
      purityId: p.purityId,
      purityLabel: purity?.label ?? "",
      weightGrams: weight,
      ratePerGram: rate,
      totalAmount: amount,
      paymentMode: p.paymentMode,
      status: p.status as "DRAFT" | "POSTED" | "CANCELLED",
      cancelReason: p.cancelReason,
      cancelledAt: p.cancelledAt,
      notes: p.notes,
    };
  });

  const weightedAverageRate = totalWeight.greaterThan(0)
    ? totalAmount.dividedBy(totalWeight).toDecimalPlaces(2)
    : new Decimal(0);

  return {
    summary: {
      totalPurchaseWeightGrams: totalWeight,
      totalPurchaseAmount: totalAmount,
      weightedAverageRate,
      totalPurchasesCount: rows.length,
      postedCount,
      cancelledCount,
      draftCount,
    },
    rows,
  };
}

// ---------------------------------------------------------------------------
// 2. Sales Register
// ---------------------------------------------------------------------------

export interface SalesRegisterRow {
  id: string;
  invoiceNumber: string;
  date: Date;
  buyerName: string;
  buyerContact: string | null;
  counterpartyId: string | null;
  metalId: string;
  metalCode: string;
  metalName: string;
  purityId: string;
  purityLabel: string;
  weightGrams: Decimal;
  ratePerGram: Decimal;
  totalAmount: Decimal;
  paymentMode: string;
  status: "DRAFT" | "POSTED" | "CANCELLED";
  cancelReason: string | null;
  cancelledAt: Date | null;
  notes: string | null;
}

export interface SalesRegisterSummary {
  totalSoldWeightGrams: Decimal;
  totalSalesAmount: Decimal;
  weightedAverageSellingRate: Decimal;
  totalSalesCount: number;
  postedCount: number;
  cancelledCount: number;
  draftCount: number;
}

export interface SalesRegisterResult {
  summary: SalesRegisterSummary;
  rows: SalesRegisterRow[];
}

export async function getSalesRegisterReport(
  filters: BaseReportFilters = {}
): Promise<SalesRegisterResult> {
  await Promise.all([ensureSaleSchema(), ensureSaleItemSchema(), ensurePartyCreditSchema()]);
  const dateRange = parseDateRange(filters.dateFrom, filters.dateTo);

  const where: any = {};

  if (dateRange) {
    where.date = {};
    if (dateRange.gte) where.date[Op.gte] = dateRange.gte;
    if (dateRange.lte) where.date[Op.lte] = dateRange.lte;
  }

  if (filters.counterpartyId) where.counterpartyId = filters.counterpartyId;

  if (filters.status && filters.status !== "ALL") {
    where.status = filters.status;
  } else {
    where.status = { [Op.ne]: "CANCELLED" };
  }

  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { invoiceNumber: { [Op.like]: q } },
      { buyerName: { [Op.like]: q } },
      { notes: { [Op.like]: q } },
    ];
  }

  const sales = (await Sale.findAll({
    where,
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: SaleItem, as: "items", attributes: ["metalId", "purityId", "weightGrams", "totalAmount"] },
    ],
    order: [
      ["date", "DESC"],
      ["createdAt", "DESC"],
    ],
  })).filter((sale) => {
    if (isDeletedTrade(sale)) return false;
    if (!filters.metalId && !filters.purityId) return true;
    return saleLines(sale).some((line) => {
      if (filters.metalId && line.metalId !== filters.metalId) return false;
      if (filters.purityId && line.purityId !== filters.purityId) return false;
      return true;
    });
  });

  let totalWeight = new Decimal(0);
  let totalAmount = new Decimal(0);
  let postedCount = 0;
  let cancelledCount = 0;
  let draftCount = 0;

  const rows: SalesRegisterRow[] = sales.map((s) => {
    const lines = saleLines(s);
    const weight = lines.reduce((sum, line) => sum.plus(line.weightGrams || 0), new Decimal(0));
    const rate = new Decimal(s.ratePerGram.toString());
    const amount = new Decimal(s.totalAmount.toString());

    if (s.status === "POSTED") {
      totalWeight = totalWeight.plus(weight);
      totalAmount = totalAmount.plus(amount);
      postedCount++;
    } else if (s.status === "CANCELLED") {
      cancelledCount++;
    } else if (s.status === "DRAFT") {
      draftCount++;
    }

    const metal = (s as any).metal;
    const purity = (s as any).purity;

    return {
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      date: s.date,
      buyerName: s.buyerName,
      buyerContact: s.buyerContact,
      counterpartyId: s.counterpartyId,
      metalId: s.metalId,
      metalCode: metal?.code ?? "",
      metalName: metal?.name ?? "",
      purityId: s.purityId,
      purityLabel: purity?.label ?? "",
      weightGrams: weight,
      ratePerGram: rate,
      totalAmount: amount,
      paymentMode: s.paymentMode,
      status: s.status as "DRAFT" | "POSTED" | "CANCELLED",
      cancelReason: s.cancelReason,
      cancelledAt: s.cancelledAt,
      notes: s.notes,
    };
  });

  const weightedAverageSellingRate = totalWeight.greaterThan(0)
    ? totalAmount.dividedBy(totalWeight).toDecimalPlaces(2)
    : new Decimal(0);

  return {
    summary: {
      totalSoldWeightGrams: totalWeight,
      totalSalesAmount: totalAmount,
      weightedAverageSellingRate,
      totalSalesCount: rows.length,
      postedCount,
      cancelledCount,
      draftCount,
    },
    rows,
  };
}

// ---------------------------------------------------------------------------
// 3. Current Stock Report
// ---------------------------------------------------------------------------

export interface CurrentStockReportRow {
  metalId: string;
  metalCode: string;
  metalName: string;
  purityId: string;
  purityLabel: string;
  fineness: Decimal;
  openingWeightGrams: Decimal;
  purchasedWeightGrams: Decimal;
  soldWeightGrams: Decimal;
  adjustmentIncreaseGrams: Decimal;
  adjustmentDecreaseGrams: Decimal;
  exchangeReceiptGrams: Decimal;
  exchangeIssueGrams: Decimal;
  refineInGrams: Decimal;
  refineOutGrams: Decimal;
  availableWeightGrams: Decimal;
  averagePurchaseRate: Decimal;
  totalPurchaseValue: Decimal;
  averageSellingRate: Decimal;
  totalSalesValue: Decimal;
  hasOpeningStock: boolean;
}

export interface CurrentStockReportSummary {
  totalGoldGrams: Decimal;
  totalSilverGrams: Decimal;
  totalInventoryGrams: Decimal;
  totalPurchaseValuation: Decimal;
  totalSalesRealized: Decimal;
  activeBucketsCount: number;
}

export interface CurrentStockReportResult {
  summary: CurrentStockReportSummary;
  rows: CurrentStockReportRow[];
}

export async function getCurrentStockReport(
  filters: Pick<BaseReportFilters, "dateFrom" | "dateTo" | "metalId" | "purityId" | "search"> = {}
): Promise<CurrentStockReportResult> {
  const range = parseDateRange(filters.dateFrom, filters.dateTo);
  const detailed = await getDetailedStockPositions(range ? { start: range.gte, end: range.lte } : undefined);

  let totalGold = new Decimal(0);
  let totalSilver = new Decimal(0);
  let totalInventory = new Decimal(0);
  let totalPurchaseVal = new Decimal(0);
  let totalSalesVal = new Decimal(0);

  const filtered = detailed.filter((pos) => {
    if (filters.metalId && pos.metalId !== filters.metalId) return false;
    if (filters.purityId && pos.purityId !== filters.purityId) return false;
    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      const match =
        pos.metalName.toLowerCase().includes(q) ||
        pos.metalCode.toLowerCase().includes(q) ||
        pos.purityLabel.toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  const rows: CurrentStockReportRow[] = filtered.map((pos) => {
    const available = pos.currentWeightGrams;
    totalInventory = totalInventory.plus(available);
    totalPurchaseVal = totalPurchaseVal.plus(pos.totalPurchaseValue);
    totalSalesVal = totalSalesVal.plus(pos.totalSalesValue);

    if (pos.metalCode.toUpperCase() === "GOLD") {
      totalGold = totalGold.plus(available);
    } else if (pos.metalCode.toUpperCase() === "SILVER") {
      totalSilver = totalSilver.plus(available);
    }

    return {
      metalId: pos.metalId,
      metalCode: pos.metalCode,
      metalName: pos.metalName,
      purityId: pos.purityId,
      purityLabel: pos.purityLabel,
      fineness: pos.fineness,
      openingWeightGrams: pos.openingWeightGrams,
      purchasedWeightGrams: pos.purchasedWeightGrams,
      soldWeightGrams: pos.soldWeightGrams,
      adjustmentIncreaseGrams: pos.adjustmentIncreaseGrams,
      adjustmentDecreaseGrams: pos.adjustmentDecreaseGrams,
      exchangeReceiptGrams: pos.exchangeReceiptGrams,
      exchangeIssueGrams: pos.exchangeIssueGrams,
      refineInGrams: pos.refineInGrams,
      refineOutGrams: pos.refineOutGrams,
      availableWeightGrams: available,
      averagePurchaseRate: pos.averagePurchaseRate,
      totalPurchaseValue: pos.totalPurchaseValue,
      averageSellingRate: pos.averageSellingRate,
      totalSalesValue: pos.totalSalesValue,
      hasOpeningStock: pos.hasOpeningStock,
    };
  });

  return {
    summary: {
      totalGoldGrams: totalGold,
      totalSilverGrams: totalSilver,
      totalInventoryGrams: totalInventory,
      totalPurchaseValuation: totalPurchaseVal,
      totalSalesRealized: totalSalesVal,
      activeBucketsCount: rows.length,
    },
    rows,
  };
}

/** Bill split for a posted purchase. Metal value is weight × rate only. */
function purchaseReportBill(purchase: {
  weightGrams: number | string;
  ratePerGram: number | string;
  provisionalRate?: number | string | null;
  makingCharge?: number | string | null;
  wastage?: number | string | null;
  discountAmount?: number | string | null;
  gstPct?: number | string | null;
  gstAmount?: number | string | null;
  totalAmount: number | string;
}): {
  metalValue: Decimal;
  makingCharge: Decimal;
  wastage: Decimal;
  discountAmount: Decimal;
  gstAmount: Decimal;
  totalAmount: Decimal;
} {
  const storedRate = new Decimal(String(purchase.ratePerGram || 0));
  const provisional = new Decimal(String(purchase.provisionalRate || 0));
  const rate = storedRate.gt(0) ? storedRate : provisional;
  const bill = calculatePurchaseBilling({
    weightGrams: purchase.weightGrams,
    ratePerGram: rate,
    makingCharge: purchase.makingCharge,
    wastage: purchase.wastage,
    discountAmount: purchase.discountAmount,
    gstPct: purchase.gstPct,
    gstAmount: purchase.gstAmount,
  });
  return {
    metalValue: bill.metalAmount,
    makingCharge: bill.makingCharge,
    wastage: bill.wastage,
    discountAmount: bill.discountAmount,
    gstAmount: bill.gstAmount,
    totalAmount: rate.gt(0) ? bill.lineTotal : new Decimal(String(purchase.totalAmount || 0)),
  };
}

/** Bill value for a posted purchase: metal (weight × rate) + making + wastage − discount + GST. */
function purchaseReportValue(purchase: Parameters<typeof purchaseReportBill>[0]): Decimal {
  return purchaseReportBill(purchase).totalAmount;
}

// ---------------------------------------------------------------------------
// 4. Supplier-wise Purchase Report
// ---------------------------------------------------------------------------

export interface SupplierWisePurchaseRow {
  supplierName: string;
  counterpartyId: string | null;
  supplierContact: string | null;
  purchaseCount: number;
  totalWeightGrams: Decimal;
  metalValue: Decimal;
  makingCharge: Decimal;
  wastage: Decimal;
  discountAmount: Decimal;
  gstAmount: Decimal;
  totalPurchaseAmount: Decimal;
  weightedAverageRate: Decimal;
}

export interface SupplierWisePurchaseSummary {
  uniqueSuppliersCount: number;
  totalPurchasesCount: number;
  totalPurchaseWeightGrams: Decimal;
  totalMetalValue: Decimal;
  totalMakingCharge: Decimal;
  totalWastage: Decimal;
  totalDiscountAmount: Decimal;
  totalGstAmount: Decimal;
  totalPurchaseAmount: Decimal;
  overallWeightedAverageRate: Decimal;
}

export interface SupplierWisePurchaseResult {
  summary: SupplierWisePurchaseSummary;
  rows: SupplierWisePurchaseRow[];
}

export async function getSupplierWisePurchaseReport(
  filters: BaseReportFilters = {}
): Promise<SupplierWisePurchaseResult> {
  await Promise.all([ensurePurchaseSchema(), ensurePartyCreditSchema()]);
  const dateRange = parseDateRange(filters.dateFrom, filters.dateTo);

  const where: any = {
    status: "POSTED", // Cancelled & drafts strictly excluded
  };

  if (dateRange) {
    where.date = {};
    if (dateRange.gte) where.date[Op.gte] = dateRange.gte;
    if (dateRange.lte) where.date[Op.lte] = dateRange.lte;
  }

  if (filters.metalId) where.metalId = filters.metalId;
  if (filters.purityId) where.purityId = filters.purityId;
  if (filters.counterpartyId) where.counterpartyId = filters.counterpartyId;

  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { supplierName: { [Op.like]: q } },
      { supplierContact: { [Op.like]: q } },
      { invoiceNumber: { [Op.like]: q } },
    ];
  }

  const purchases = await Purchase.findAll({
    where,
    attributes: [
      "supplierName",
      "supplierContact",
      "counterpartyId",
      "weightGrams",
      "ratePerGram",
      "provisionalRate",
      "makingCharge",
      "wastage",
      "discountAmount",
      "gstPct",
      "gstAmount",
      "totalAmount",
    ],
  });

  const supplierMap = new Map<
    string,
    {
      supplierName: string;
      counterpartyId: string | null;
      supplierContact: string | null;
      purchaseCount: number;
      totalWeight: Decimal;
      metalValue: Decimal;
      makingCharge: Decimal;
      wastage: Decimal;
      discountAmount: Decimal;
      gstAmount: Decimal;
      totalAmount: Decimal;
    }
  >();

  let overallWeight = new Decimal(0);
  let overallMetal = new Decimal(0);
  let overallMaking = new Decimal(0);
  let overallWastage = new Decimal(0);
  let overallDiscount = new Decimal(0);
  let overallGst = new Decimal(0);
  let overallAmount = new Decimal(0);
  let overallPurchasesCount = 0;

  for (const p of purchases) {
    const key = p.supplierName.trim().toLowerCase();
    const weight = new Decimal(p.weightGrams.toString());
    const bill = purchaseReportBill(p);

    overallWeight = overallWeight.plus(weight);
    overallMetal = overallMetal.plus(bill.metalValue);
    overallMaking = overallMaking.plus(bill.makingCharge);
    overallWastage = overallWastage.plus(bill.wastage);
    overallDiscount = overallDiscount.plus(bill.discountAmount);
    overallGst = overallGst.plus(bill.gstAmount);
    overallAmount = overallAmount.plus(new Decimal(p.totalAmount.toString()));
    overallPurchasesCount++;

    const existing = supplierMap.get(key);
    if (!existing) {
      supplierMap.set(key, {
        supplierName: p.supplierName,
        counterpartyId: p.counterpartyId,
        supplierContact: p.supplierContact,
        purchaseCount: 1,
        totalWeight: weight,
        metalValue: bill.metalValue,
        makingCharge: bill.makingCharge,
        wastage: bill.wastage,
        discountAmount: bill.discountAmount,
        gstAmount: bill.gstAmount,
        totalAmount: new Decimal(p.totalAmount.toString()),
      });
    } else {
      existing.purchaseCount += 1;
      existing.totalWeight = existing.totalWeight.plus(weight);
      existing.metalValue = existing.metalValue.plus(bill.metalValue);
      existing.makingCharge = existing.makingCharge.plus(bill.makingCharge);
      existing.wastage = existing.wastage.plus(bill.wastage);
      existing.discountAmount = existing.discountAmount.plus(bill.discountAmount);
      existing.gstAmount = existing.gstAmount.plus(bill.gstAmount);
      existing.totalAmount = existing.totalAmount.plus(new Decimal(p.totalAmount.toString()));
      if (!existing.supplierContact && p.supplierContact) {
        existing.supplierContact = p.supplierContact;
      }
    }
  }

  const rows: SupplierWisePurchaseRow[] = Array.from(supplierMap.values())
    .map((s) => ({
      supplierName: s.supplierName,
      counterpartyId: s.counterpartyId,
      supplierContact: s.supplierContact,
      purchaseCount: s.purchaseCount,
      totalWeightGrams: s.totalWeight,
      metalValue: s.metalValue,
      makingCharge: s.makingCharge,
      wastage: s.wastage,
      discountAmount: s.discountAmount,
      gstAmount: s.gstAmount,
      totalPurchaseAmount: s.totalAmount,
      weightedAverageRate: s.totalWeight.greaterThan(0)
        ? s.metalValue.dividedBy(s.totalWeight).toDecimalPlaces(2)
        : new Decimal(0),
    }))
    .sort((a, b) => b.totalPurchaseAmount.comparedTo(a.totalPurchaseAmount));

  const overallWeightedAverageRate = overallWeight.greaterThan(0)
    ? overallMetal.dividedBy(overallWeight).toDecimalPlaces(2)
    : new Decimal(0);

  return {
    summary: {
      uniqueSuppliersCount: rows.length,
      totalPurchasesCount: overallPurchasesCount,
      totalPurchaseWeightGrams: overallWeight,
      totalMetalValue: overallMetal,
      totalMakingCharge: overallMaking,
      totalWastage: overallWastage,
      totalDiscountAmount: overallDiscount,
      totalGstAmount: overallGst,
      totalPurchaseAmount: overallAmount,
      overallWeightedAverageRate,
    },
    rows,
  };
}

// ---------------------------------------------------------------------------
// 5. Buyer-wise Sales Report
// ---------------------------------------------------------------------------

export interface BuyerWiseSalesRow {
  buyerName: string;
  counterpartyId: string | null;
  buyerContact: string | null;
  saleCount: number;
  totalWeightGrams: Decimal;
  totalSalesAmount: Decimal;
  weightedAverageSellingRate: Decimal;
}

export interface BuyerWiseSalesSummary {
  uniqueBuyersCount: number;
  totalSalesCount: number;
  totalSoldWeightGrams: Decimal;
  totalSalesAmount: Decimal;
  overallWeightedAverageRate: Decimal;
}

export interface BuyerWiseSalesResult {
  summary: BuyerWiseSalesSummary;
  rows: BuyerWiseSalesRow[];
}

export async function getBuyerWiseSalesReport(
  filters: BaseReportFilters = {}
): Promise<BuyerWiseSalesResult> {
  await Promise.all([ensureSaleSchema(), ensureSaleItemSchema(), ensurePartyCreditSchema()]);
  const dateRange = parseDateRange(filters.dateFrom, filters.dateTo);

  const where: any = {
    status: "POSTED", // Cancelled & drafts strictly excluded
  };

  if (dateRange) {
    where.date = {};
    if (dateRange.gte) where.date[Op.gte] = dateRange.gte;
    if (dateRange.lte) where.date[Op.lte] = dateRange.lte;
  }

  if (filters.counterpartyId) where.counterpartyId = filters.counterpartyId;

  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { buyerName: { [Op.like]: q } },
      { buyerContact: { [Op.like]: q } },
      { invoiceNumber: { [Op.like]: q } },
    ];
  }

  const sales = await Sale.findAll({
    where,
    attributes: [
      "buyerName",
      "buyerContact",
      "counterpartyId",
      "metalId",
      "purityId",
      "weightGrams",
      "totalAmount",
    ],
    include: [{ model: SaleItem, as: "items", attributes: ["metalId", "purityId", "weightGrams", "totalAmount"] }],
  });

  const buyerMap = new Map<
    string,
    {
      buyerName: string;
      counterpartyId: string | null;
      buyerContact: string | null;
      saleCount: number;
      totalWeight: Decimal;
      totalAmount: Decimal;
    }
  >();

  let overallWeight = new Decimal(0);
  let overallAmount = new Decimal(0);
  let overallSalesCount = 0;

  for (const s of sales) {
    const allLines = saleLines(s);
    const lines = allLines.filter((line) => {
      if (filters.metalId && line.metalId !== filters.metalId) return false;
      if (filters.purityId && line.purityId !== filters.purityId) return false;
      return true;
    });
    if (lines.length === 0) continue;
    const key = s.buyerName.trim().toLowerCase();
    const weight = lines.reduce((sum, line) => sum.plus(line.weightGrams || 0), new Decimal(0));
    const amount = allocatedSaleAmount(s, lines, allLines);

    overallWeight = overallWeight.plus(weight);
    overallAmount = overallAmount.plus(amount);
    overallSalesCount++;

    const existing = buyerMap.get(key);
    if (!existing) {
      buyerMap.set(key, {
        buyerName: s.buyerName,
        counterpartyId: s.counterpartyId,
        buyerContact: s.buyerContact,
        saleCount: 1,
        totalWeight: weight,
        totalAmount: amount,
      });
    } else {
      existing.saleCount += 1;
      existing.totalWeight = existing.totalWeight.plus(weight);
      existing.totalAmount = existing.totalAmount.plus(amount);
      if (!existing.buyerContact && s.buyerContact) {
        existing.buyerContact = s.buyerContact;
      }
    }
  }

  const rows: BuyerWiseSalesRow[] = Array.from(buyerMap.values())
    .map((b) => ({
      buyerName: b.buyerName,
      counterpartyId: b.counterpartyId,
      buyerContact: b.buyerContact,
      saleCount: b.saleCount,
      totalWeightGrams: b.totalWeight,
      totalSalesAmount: b.totalAmount,
      weightedAverageSellingRate: b.totalWeight.greaterThan(0)
        ? b.totalAmount.dividedBy(b.totalWeight).toDecimalPlaces(2)
        : new Decimal(0),
    }))
    .sort((a, b) => b.totalSalesAmount.comparedTo(a.totalSalesAmount));

  const overallWeightedAverageRate = overallWeight.greaterThan(0)
    ? overallAmount.dividedBy(overallWeight).toDecimalPlaces(2)
    : new Decimal(0);

  return {
    summary: {
      uniqueBuyersCount: rows.length,
      totalSalesCount: overallSalesCount,
      totalSoldWeightGrams: overallWeight,
      totalSalesAmount: overallAmount,
      overallWeightedAverageRate,
    },
    rows,
  };
}

// ---------------------------------------------------------------------------
// 6. Purchase vs Sales Report (Comparative Period Flow)
// ---------------------------------------------------------------------------

export interface BucketComparativeFlow {
  metalId: string;
  metalCode: string;
  metalName: string;
  purityId: string;
  purityLabel: string;
  purchaseWeightGrams: Decimal;
  purchaseAmount: Decimal;
  purchaseAverageRate: Decimal;
  salesWeightGrams: Decimal;
  salesAmount: Decimal;
  salesAverageRate: Decimal;
  differenceWeightGrams: Decimal;
  differenceAmount: Decimal;
}

export interface PurchaseVsSalesSummary {
  purchaseWeightGrams: Decimal;
  purchaseAmount: Decimal;
  purchaseAverageRate: Decimal;
  purchaseCount: number;

  salesWeightGrams: Decimal;
  salesAmount: Decimal;
  salesAverageRate: Decimal;
  salesCount: number;

  differenceWeightGrams: Decimal;
  differenceAmount: Decimal;
}

export interface PurchaseVsSalesResult {
  summary: PurchaseVsSalesSummary;
  bucketRows: BucketComparativeFlow[];
  reportNote: string;
}

export async function getPurchaseVsSalesReport(
  filters: { dateFrom?: string | null; dateTo?: string | null; metalId?: string | null; purityId?: string | null; search?: string | null } = {}
): Promise<PurchaseVsSalesResult> {
  const dateRange = parseDateRange(filters.dateFrom, filters.dateTo);

  const purchaseWhere: any = { status: "POSTED" };
  const saleWhere: any = { status: "POSTED" };

  if (dateRange) {
    purchaseWhere.date = {};
    saleWhere.date = {};
    if (dateRange.gte) {
      purchaseWhere.date[Op.gte] = dateRange.gte;
      saleWhere.date[Op.gte] = dateRange.gte;
    }
    if (dateRange.lte) {
      purchaseWhere.date[Op.lte] = dateRange.lte;
      saleWhere.date[Op.lte] = dateRange.lte;
    }
  }

  if (filters.metalId) purchaseWhere.metalId = filters.metalId;
  if (filters.purityId) purchaseWhere.purityId = filters.purityId;

  await ensureSaleItemSchema();
  const [purchases, sales, metals, purities] = await Promise.all([
    Purchase.findAll({
      where: purchaseWhere,
      attributes: ["metalId", "purityId", "weightGrams", "totalAmount"],
    }),
    Sale.findAll({
      where: saleWhere,
      attributes: ["id", "metalId", "purityId", "weightGrams", "totalAmount"],
      include: [{ model: SaleItem, as: "items", attributes: ["metalId", "purityId", "weightGrams", "totalAmount"] }],
    }),
    Metal.findAll({ where: { isActive: true } }),
    Purity.findAll({ where: { isActive: true } }),
  ]);

  let totalPurchaseWeight = new Decimal(0);
  let totalPurchaseAmount = new Decimal(0);
  let totalSalesWeight = new Decimal(0);
  let totalSalesAmount = new Decimal(0);

  const bucketMap = new Map<
    string,
    {
      metalId: string;
      purityId: string;
      purchaseWeight: Decimal;
      purchaseAmount: Decimal;
      salesWeight: Decimal;
      salesAmount: Decimal;
    }
  >();

  for (const m of metals) {
    if (filters.metalId && m.id !== filters.metalId) continue;
    const bucketPurities = purities.filter((p) => p.metalId === m.id);
    for (const p of bucketPurities) {
      if (filters.purityId && p.id !== filters.purityId) continue;
      const key = `${m.id}_${p.id}`;
      bucketMap.set(key, {
        metalId: m.id,
        purityId: p.id,
        purchaseWeight: new Decimal(0),
        purchaseAmount: new Decimal(0),
        salesWeight: new Decimal(0),
        salesAmount: new Decimal(0),
      });
    }
  }

  for (const p of purchases) {
    const w = new Decimal(p.weightGrams.toString());
    const a = new Decimal(p.totalAmount.toString());
    totalPurchaseWeight = totalPurchaseWeight.plus(w);
    totalPurchaseAmount = totalPurchaseAmount.plus(a);

    const key = `${p.metalId}_${p.purityId}`;
    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = {
        metalId: p.metalId,
        purityId: p.purityId,
        purchaseWeight: new Decimal(0),
        purchaseAmount: new Decimal(0),
        salesWeight: new Decimal(0),
        salesAmount: new Decimal(0),
      };
      bucketMap.set(key, bucket);
    }
    bucket.purchaseWeight = bucket.purchaseWeight.plus(w);
    bucket.purchaseAmount = bucket.purchaseAmount.plus(a);
  }

  for (const s of sales) {
    const allLines = saleLines(s);
    for (const line of allLines) {
      if (filters.metalId && line.metalId !== filters.metalId) continue;
      if (filters.purityId && line.purityId !== filters.purityId) continue;
      const w = new Decimal(line.weightGrams.toString());
      const a = allocatedSaleAmount(s, [line], allLines);
      totalSalesWeight = totalSalesWeight.plus(w);
      totalSalesAmount = totalSalesAmount.plus(a);

      const key = `${line.metalId}_${line.purityId}`;
      let bucket = bucketMap.get(key);
      if (!bucket) {
        bucket = {
          metalId: line.metalId,
          purityId: line.purityId,
          purchaseWeight: new Decimal(0),
          purchaseAmount: new Decimal(0),
          salesWeight: new Decimal(0),
          salesAmount: new Decimal(0),
        };
        bucketMap.set(key, bucket);
      }
      bucket.salesWeight = bucket.salesWeight.plus(w);
      bucket.salesAmount = bucket.salesAmount.plus(a);
    }
  }

  const metalLookup = new Map(metals.map((m) => [m.id, m]));
  const purityLookup = new Map(purities.map((p) => [p.id, p]));

  const bucketRows: BucketComparativeFlow[] = Array.from(bucketMap.values())
    .map((b) => {
      const metal = metalLookup.get(b.metalId);
      const purity = purityLookup.get(b.purityId);

      const purchaseAvgRate = b.purchaseWeight.greaterThan(0)
        ? b.purchaseAmount.dividedBy(b.purchaseWeight).toDecimalPlaces(2)
        : new Decimal(0);

      const salesAvgRate = b.salesWeight.greaterThan(0)
        ? b.salesAmount.dividedBy(b.salesWeight).toDecimalPlaces(2)
        : new Decimal(0);

      return {
        metalId: b.metalId,
        metalCode: metal?.code ?? "UNKNOWN",
        metalName: metal?.name ?? "Unknown Metal",
        purityId: b.purityId,
        purityLabel: purity?.label ?? "Unknown Purity",
        purchaseWeightGrams: b.purchaseWeight,
        purchaseAmount: b.purchaseAmount,
        purchaseAverageRate: purchaseAvgRate,
        salesWeightGrams: b.salesWeight,
        salesAmount: b.salesAmount,
        salesAverageRate: salesAvgRate,
        differenceWeightGrams: b.purchaseWeight.minus(b.salesWeight),
        differenceAmount: b.purchaseAmount.minus(b.salesAmount),
      };
    })
    .filter((b) => b.purchaseWeightGrams.greaterThan(0) || b.salesWeightGrams.greaterThan(0))
    .filter((b) => {
      const q = filters.search?.trim().toLowerCase();
      if (!q) return true;
      return `${b.metalName} ${b.metalCode} ${b.purityLabel}`.toLowerCase().includes(q);
    });

  const purchaseAverageRate = totalPurchaseWeight.greaterThan(0)
    ? totalPurchaseAmount.dividedBy(totalPurchaseWeight).toDecimalPlaces(2)
    : new Decimal(0);

  const salesAverageRate = totalSalesWeight.greaterThan(0)
    ? totalSalesAmount.dividedBy(totalSalesWeight).toDecimalPlaces(2)
    : new Decimal(0);

  return {
    summary: {
      purchaseWeightGrams: totalPurchaseWeight,
      purchaseAmount: totalPurchaseAmount,
      purchaseAverageRate,
      purchaseCount: purchases.length,
      salesWeightGrams: totalSalesWeight,
      salesAmount: totalSalesAmount,
      salesAverageRate,
      salesCount: sales.length,
      differenceWeightGrams: totalPurchaseWeight.minus(totalSalesWeight),
      differenceAmount: totalPurchaseAmount.minus(totalSalesAmount),
    },
    bucketRows,
    reportNote:
      "Important Note: This is a transaction-period comparative report tracking incoming and outgoing trade volume. It is NOT point-in-time inventory (Current Stock).",
  };
}

// ---------------------------------------------------------------------------
// 7. Bullion Profit Report (Weighted Average Cost Basis)
// ---------------------------------------------------------------------------

export interface BucketProfitRow {
  metalId: string;
  metalCode: string;
  metalName: string;
  purityId: string;
  purityLabel: string;
  soldWeightGrams: Decimal;
  salesValue: Decimal;
  unitCostBasis: Decimal;
  totalCostBasis: Decimal;
  grossProfit: Decimal;
  profitMarginPercent: Decimal;
}

export interface BullionProfitSummary {
  methodology: string;
  totalSalesValue: Decimal;
  totalCostBasis: Decimal;
  totalGrossProfit: Decimal;
  overallProfitMarginPercent: Decimal;
  totalSoldWeightGrams: Decimal;
}

export interface BullionProfitResult {
  summary: BullionProfitSummary;
  bucketRows: BucketProfitRow[];
  methodologyExplanation: string;
}

export async function getBullionProfitReport(
  filters: { dateFrom?: string | null; dateTo?: string | null; metalId?: string | null; purityId?: string | null; search?: string | null } = {}
): Promise<BullionProfitResult> {
  const dateRange = parseDateRange(filters.dateFrom, filters.dateTo);

  const purchaseWhere: any = {
    status: "POSTED",
  };
  if (filters.metalId) purchaseWhere.metalId = filters.metalId;
  if (filters.purityId) purchaseWhere.purityId = filters.purityId;

  const saleWhere: any = {
    status: "POSTED",
  };
  if (dateRange) {
    saleWhere.date = {};
    if (dateRange.gte) saleWhere.date[Op.gte] = dateRange.gte;
    if (dateRange.lte) saleWhere.date[Op.lte] = dateRange.lte;
  }
  await ensureSaleItemSchema();
  const [allPurchases, periodSales, metals, purities] = await Promise.all([
    Purchase.findAll({
      where: purchaseWhere,
      attributes: ["metalId", "purityId", "weightGrams", "totalAmount"],
    }),
    Sale.findAll({
      where: saleWhere,
      attributes: ["id", "metalId", "purityId", "weightGrams", "totalAmount"],
      include: [{ model: SaleItem, as: "items", attributes: ["metalId", "purityId", "weightGrams", "totalAmount"] }],
    }),
    Metal.findAll({ where: { isActive: true } }),
    Purity.findAll({ where: { isActive: true } }),
  ]);

  const bucketCostMap = new Map<
    string,
    { totalCost: Decimal; totalWeight: Decimal }
  >();

  for (const p of allPurchases) {
    const key = `${p.metalId}_${p.purityId}`;
    const existing = bucketCostMap.get(key) ?? {
      totalCost: new Decimal(0),
      totalWeight: new Decimal(0),
    };
    existing.totalCost = existing.totalCost.plus(new Decimal(p.totalAmount.toString()));
    existing.totalWeight = existing.totalWeight.plus(new Decimal(p.weightGrams.toString()));
    bucketCostMap.set(key, existing);
  }

  const bucketSalesMap = new Map<
    string,
    { metalId: string; purityId: string; soldWeight: Decimal; salesAmount: Decimal }
  >();

  for (const s of periodSales) {
    const allLines = saleLines(s);
    for (const line of allLines) {
      if (filters.metalId && line.metalId !== filters.metalId) continue;
      if (filters.purityId && line.purityId !== filters.purityId) continue;
      const key = `${line.metalId}_${line.purityId}`;
      const existing = bucketSalesMap.get(key) ?? {
        metalId: line.metalId,
        purityId: line.purityId,
        soldWeight: new Decimal(0),
        salesAmount: new Decimal(0),
      };
      existing.soldWeight = existing.soldWeight.plus(new Decimal(line.weightGrams.toString()));
      existing.salesAmount = existing.salesAmount.plus(allocatedSaleAmount(s, [line], allLines));
      bucketSalesMap.set(key, existing);
    }
  }

  const metalLookup = new Map(metals.map((m) => [m.id, m]));
  const purityLookup = new Map(purities.map((p) => [p.id, p]));

  let totalSalesValue = new Decimal(0);
  let totalCostBasis = new Decimal(0);
  let totalSoldWeight = new Decimal(0);

  const bucketRows: BucketProfitRow[] = [];

  for (const [key, salesData] of bucketSalesMap.entries()) {
    const costData = bucketCostMap.get(key);
    const metal = metalLookup.get(salesData.metalId);
    const purity = purityLookup.get(salesData.purityId);

    const unitCostBasis =
      costData && costData.totalWeight.greaterThan(0)
        ? costData.totalCost.dividedBy(costData.totalWeight).toDecimalPlaces(4)
        : new Decimal(0);

    const bucketCostBasis = salesData.soldWeight.times(unitCostBasis).toDecimalPlaces(2);
    const bucketGrossProfit = salesData.salesAmount.minus(bucketCostBasis);
    const bucketMargin = salesData.salesAmount.greaterThan(0)
      ? bucketGrossProfit.dividedBy(salesData.salesAmount).times(100).toDecimalPlaces(2)
      : new Decimal(0);

    totalSalesValue = totalSalesValue.plus(salesData.salesAmount);
    totalCostBasis = totalCostBasis.plus(bucketCostBasis);
    totalSoldWeight = totalSoldWeight.plus(salesData.soldWeight);

    const metalName = metal?.name ?? "Unknown Metal";
    const metalCode = metal?.code ?? "UNKNOWN";
    const purityLabel = purity?.label ?? "Unknown Purity";
    const q = filters.search?.trim().toLowerCase();
    if (q && !`${metalName} ${metalCode} ${purityLabel}`.toLowerCase().includes(q)) continue;

    bucketRows.push({
      metalId: salesData.metalId,
      metalCode,
      metalName,
      purityId: salesData.purityId,
      purityLabel,
      soldWeightGrams: salesData.soldWeight,
      salesValue: salesData.salesAmount,
      unitCostBasis,
      totalCostBasis: bucketCostBasis,
      grossProfit: bucketGrossProfit,
      profitMarginPercent: bucketMargin,
    });
  }

  const totalGrossProfit = totalSalesValue.minus(totalCostBasis);
  const overallMargin = totalSalesValue.greaterThan(0)
    ? totalGrossProfit.dividedBy(totalSalesValue).times(100).toDecimalPlaces(2)
    : new Decimal(0);

  return {
    summary: {
      methodology: "Weighted Average Cost Basis",
      totalSalesValue,
      totalCostBasis,
      totalGrossProfit,
      overallProfitMarginPercent: overallMargin,
      totalSoldWeightGrams: totalSoldWeight,
    },
    bucketRows,
    methodologyExplanation:
      "Profit Method: Weighted Average Cost Basis. Unit cost basis is mathematically derived as Total Acquisition Cost / Total Acquisition Weight for each (Metal × Purity) bucket from posted purchases. Cost basis for realized sales is computed as Sold Weight × Weighted Average Cost per gram. Only POSTED transactions contribute.",
  };
}

// ---------------------------------------------------------------------------
// 8. Transaction History Report (StockMovement Ledger)
// ---------------------------------------------------------------------------

export interface TransactionHistoryRow {
  id: string;
  createdAt: Date;
  movementType: MovementType;
  metalId: string;
  metalCode: string;
  metalName: string;
  purityId: string;
  purityLabel: string;
  signedWeightGrams: Decimal;
  absoluteWeightGrams: Decimal;
  reference: string | null;
  operatorId: string;
  operatorName: string;
  operatorRole: string;
  relatedTransactionType: "PURCHASE" | "SALE" | "EXCHANGE" | "REFINE" | "ADJUSTMENT" | "OPENING" | "SYSTEM";
  relatedInvoiceOrReason: string | null;
  status: string;
}

export interface TransactionHistorySummary {
  totalMovementsCount: number;
  netWeightMovementGrams: Decimal;
  totalInflowGrams: Decimal;
  totalOutflowGrams: Decimal;
}

export interface TransactionHistoryResult {
  summary: TransactionHistorySummary;
  rows: TransactionHistoryRow[];
}

export async function getTransactionHistoryReport(
  filters: {
    dateFrom?: string | null;
    dateTo?: string | null;
    metalId?: string | null;
    purityId?: string | null;
    movementType?: MovementType | null;
    search?: string | null;
    limit?: number;
    skip?: number;
  } = {}
): Promise<TransactionHistoryResult> {
  await ensureExchangeSchema();
  const { ensureRefineSchema } = await import("@/backend/db/ensure-refine");
  await ensureRefineSchema();
  const dateRange = parseDateRange(filters.dateFrom, filters.dateTo);

  const where: any = {};

  if (filters.metalId) where.metalId = filters.metalId;
  if (filters.purityId) where.purityId = filters.purityId;
  if (filters.movementType) where.movementType = filters.movementType;

  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { reference: { [Op.like]: q } },
    ];
  }

  const loaded = await StockMovement.findAll({
    where,
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: User, as: "createdBy", attributes: ["id", "name", "role"] },
      { model: Purchase, as: "purchase", attributes: ["id", "invoiceNumber", "status", "supplierName", "date"] },
      { model: Sale, as: "sale", attributes: ["id", "invoiceNumber", "status", "buyerName", "date"] },
      { model: ExchangeEntry, as: "exchange", attributes: ["id", "voucherNumber", "partyName", "status", "date"] },
      { model: RefineEntry, as: "refine", attributes: ["id", "voucherNumber", "partyName", "status", "date"] },
      { model: StockAdjustment, as: "adjustment", attributes: ["id", "reason", "status", "direction", "date"] },
      { model: OpeningStock, as: "openingStock", attributes: ["id", "effectiveDate"] },
    ],
    order: [["createdAt", "DESC"]],
  });

  const movements = loaded
    .filter((movement) => {
      if (!dateRange) return true;
      const date = stockBusinessDate(movement as any);
      if (dateRange.gte && date < dateRange.gte) return false;
      if (dateRange.lte && date > dateRange.lte) return false;
      return true;
    })
    .sort((left, right) => stockBusinessDate(right as any).getTime() - stockBusinessDate(left as any).getTime())
    .slice(filters.skip ?? 0, (filters.skip ?? 0) + (filters.limit ?? 250));

  let netWeight = new Decimal(0);
  let totalInflow = new Decimal(0);
  let totalOutflow = new Decimal(0);

  const rows: TransactionHistoryRow[] = movements.map((m: any) => {
    const signedWeight = new Decimal(m.weightGrams.toString());
    const absWeight = signedWeight.abs();

    netWeight = netWeight.plus(signedWeight);
    if (signedWeight.greaterThan(0)) {
      totalInflow = totalInflow.plus(signedWeight);
    } else {
      totalOutflow = totalOutflow.plus(absWeight);
    }

    let relatedType: "PURCHASE" | "SALE" | "EXCHANGE" | "REFINE" | "ADJUSTMENT" | "OPENING" | "SYSTEM" = "SYSTEM";
    let relatedInvoiceOrReason: string | null = null;
    let status = "COMPLETED";

    if (m.purchase) {
      relatedType = "PURCHASE";
      relatedInvoiceOrReason = `Invoice: ${m.purchase.invoiceNumber} (${m.purchase.supplierName})`;
      status = m.purchase.status;
    } else if (m.sale) {
      relatedType = "SALE";
      relatedInvoiceOrReason = `Invoice: ${m.sale.invoiceNumber} (${m.sale.buyerName})`;
      status = m.sale.status;
    } else if (m.exchange) {
      relatedType = "EXCHANGE";
      relatedInvoiceOrReason = `Voucher: ${m.exchange.voucherNumber} (${m.exchange.partyName})`;
      status = m.exchange.status;
    } else if (m.refine) {
      relatedType = "REFINE";
      relatedInvoiceOrReason = `Voucher: ${m.refine.voucherNumber} (${m.refine.partyName})`;
      status = m.refine.status;
    } else if (m.adjustment) {
      relatedType = "ADJUSTMENT";
      relatedInvoiceOrReason = `Reason: ${m.adjustment.reason}`;
      status = m.adjustment.status;
    } else if (m.openingStock) {
      relatedType = "OPENING";
      const effDate = m.openingStock.effectiveDate instanceof Date
        ? m.openingStock.effectiveDate.toISOString().split("T")[0]
        : String(m.openingStock.effectiveDate);
      relatedInvoiceOrReason = `Opening Stock (Effective: ${effDate})`;
      status = "POSTED";
    }

    return {
      id: m.id,
      createdAt: stockBusinessDate(m),
      movementType: m.movementType,
      metalId: m.metalId,
      metalCode: m.metal?.code ?? "",
      metalName: m.metal?.name ?? "",
      purityId: m.purityId,
      purityLabel: m.purity?.label ?? "",
      signedWeightGrams: signedWeight,
      absoluteWeightGrams: absWeight,
      reference: m.reference,
      operatorId: m.createdBy?.id ?? "",
      operatorName: m.createdBy?.name ?? "",
      operatorRole: m.createdBy?.role ?? "",
      relatedTransactionType: relatedType,
      relatedInvoiceOrReason,
      status,
    };
  });

  return {
    summary: {
      totalMovementsCount: rows.length,
      netWeightMovementGrams: netWeight,
      totalInflowGrams: totalInflow,
      totalOutflowGrams: totalOutflow,
    },
    rows,
  };
}
