/**
 * StockService — B1
 *
 * Authoritative service for all stock queries and calculations.
 * Stock is derived EXCLUSIVELY from the append-only StockMovement table.
 * Clean pure Sequelize implementation.
 */

import Decimal from "decimal.js";
import type { Transaction } from "sequelize";
import { Op, QueryTypes, fn, col } from "sequelize";
import {
  StockMovement,
  Metal,
  Purity,
  Purchase,
  Sale,
  StockAdjustment,
  OpeningStock,
  User,
  ExchangeEntry,
  RefineEntry,
  sequelize,
} from "@/backend/db";
import { stockBusinessDate } from "./stock-voucher-date";
import type { MovementType } from "@/backend/db/types";
import { ensureSaleItemSchema } from "@/backend/db/ensure-sale-item";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensureRefineSchema } from "@/backend/db/ensure-refine";
import { stockCurrentFromBuckets } from "@/shared/domain/stock-balance";

export { stockCurrentFromBuckets };

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface StockPosition {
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
  currentWeightGrams: Decimal;
}

// ---------------------------------------------------------------------------
// Stock Calculation (Single Authoritative Source)
// ---------------------------------------------------------------------------

/**
 * Derive the current stock position for one (metalId, purityId) bucket.
 * All arithmetic uses Decimal to avoid floating-point loss.
 */
export async function getCurrentStock(
  metalId: string,
  purityId: string,
  t?: Transaction
): Promise<Decimal> {
  const sum = await StockMovement.sum("weightGrams", {
    where: { metalId, purityId },
    transaction: t,
  });
  return sum != null ? new Decimal(sum) : new Decimal(0);
}

/**
 * Derive a full breakdown for one (metalId, purityId) bucket.
 */
export async function getStockPosition(
  metalId: string,
  purityId: string
): Promise<StockPosition> {
  await ensureExchangeSchema();
  await ensureRefineSchema();
  const [metalRow, purityRow, movements] = await Promise.all([
    Metal.findByPk(metalId, { raw: true }),
    Purity.findByPk(purityId, { raw: true }),
    StockMovement.findAll({ where: { metalId, purityId }, raw: true }),
  ]);

  if (!metalRow) throw new Error(`Metal ${metalId} not found.`);
  if (!purityRow) throw new Error(`Purity ${purityId} not found.`);

  const metal = metalRow as unknown as { id: string; code: string; name: string };
  const purity = purityRow as unknown as { id: string; label: string; fineness: string };

  let opening = new Decimal(0);
  let purchased = new Decimal(0);
  let sold = new Decimal(0);
  let adjIncrease = new Decimal(0);
  let adjDecrease = new Decimal(0);
  let exchangeIn = new Decimal(0);
  let exchangeOut = new Decimal(0);
  let refineIn = new Decimal(0);
  let refineOut = new Decimal(0);

  for (const m of movements as unknown as { weightGrams: string; movementType: string }[]) {
    const w = new Decimal(m.weightGrams);
    switch (m.movementType) {
      case "OPENING":
        opening = opening.plus(w);
        break;
      case "PURCHASE":
        purchased = purchased.plus(w);
        break;
      case "PURCHASE_CANCEL":
        purchased = purchased.plus(w); // w is negative
        break;
      case "SALE":
        sold = sold.plus(w.abs()); // w is negative; track absolute sold
        break;
      case "SALE_CANCEL":
        sold = sold.minus(w.abs()); // reversal reduces sold
        break;
      case "ADJUSTMENT_INCREASE":
        adjIncrease = adjIncrease.plus(w);
        break;
      case "ADJUSTMENT_DECREASE":
        adjDecrease = adjDecrease.plus(w.abs()); // w is negative; track absolute
        break;
      case "EXCHANGE_RECEIPT":
        exchangeIn = exchangeIn.plus(w);
        break;
      case "EXCHANGE_RECEIPT_CANCEL":
        exchangeIn = exchangeIn.plus(w);
        break;
      case "EXCHANGE_ISSUE":
        exchangeOut = exchangeOut.plus(w.abs());
        break;
      case "EXCHANGE_ISSUE_CANCEL":
        exchangeOut = exchangeOut.minus(w.abs());
        break;
      case "REFINE_IN":
        refineIn = refineIn.plus(w);
        break;
      case "REFINE_IN_CANCEL":
        refineIn = refineIn.plus(w);
        break;
      case "REFINE_OUT":
        refineOut = refineOut.plus(w.abs());
        break;
      case "REFINE_OUT_CANCEL":
        refineOut = refineOut.minus(w.abs());
        break;
    }
  }

  const current = stockCurrentFromBuckets({
    opening,
    purchased,
    sold,
    adjustmentIncrease: adjIncrease,
    adjustmentDecrease: adjDecrease,
    exchangeReceipt: exchangeIn,
    exchangeIssue: exchangeOut,
    refineIn,
    refineOut,
  });

  return {
    metalId,
    metalCode: metal.code,
    metalName: metal.name,
    purityId,
    purityLabel: purity.label,
    fineness: new Decimal(purity.fineness),
    openingWeightGrams: opening,
    purchasedWeightGrams: purchased,
    soldWeightGrams: sold,
    adjustmentIncreaseGrams: adjIncrease,
    adjustmentDecreaseGrams: adjDecrease,
    exchangeReceiptGrams: exchangeIn,
    exchangeIssueGrams: exchangeOut,
    refineInGrams: refineIn,
    refineOutGrams: refineOut,
    currentWeightGrams: current,
  };
}

export interface DetailedStockPosition extends StockPosition {
  averagePurchaseRate: Decimal;
  totalPurchaseValue: Decimal;
  averageSellingRate: Decimal;
  totalSalesValue: Decimal;
  hasOpeningStock: boolean;
  openingStockId: string | null;
  openingEffectiveDate: string | null;
  openingNotes: string | null;
}

interface StockDateWindow {
  start?: Date;
  end?: Date;
}

/** MySQL stores shop-day bounds as UTC datetimes. Pass the same clock in raw SQL. */
function sqlDateTime(value: Date) {
  return value.toISOString().slice(0, 19).replace("T", " ");
}

/**
 * Get all stock positions across all active (Metal × Purity) pairs.
 * Built from one movement scan so Vercel does not open one query per purity.
 */
export async function getAllStockPositions(window?: StockDateWindow): Promise<StockPosition[]> {
  await ensureExchangeSchema();
  await ensureRefineSchema();
  const [moved, purities, metals] = await Promise.all([
    getStockBalancesInOneRead(window),
    Purity.findAll({
      where: { isActive: true },
      attributes: ["id", "metalId", "label", "fineness"],
      raw: true,
    }),
    Metal.findAll({
      attributes: ["id", "code", "name"],
      raw: true,
    }),
  ]);

  const byBucket = new Map(moved.map((row) => [`${row.metalId}_${row.purityId}`, row]));
  const metalById = new Map(
    (metals as unknown as Array<{ id: string; code: string; name: string }>).map((row) => [
      row.id,
      row,
    ]),
  );

  for (const purity of purities as unknown as Array<{
    id: string;
    metalId: string;
    label: string;
    fineness: string;
  }>) {
    const key = `${purity.metalId}_${purity.id}`;
    if (byBucket.has(key)) continue;
    const metal = metalById.get(purity.metalId);
    byBucket.set(key, {
      metalId: purity.metalId,
      metalCode: metal?.code || "",
      metalName: metal?.name || "",
      purityId: purity.id,
      purityLabel: purity.label,
      fineness: new Decimal(purity.fineness || 0),
      openingWeightGrams: new Decimal(0),
      purchasedWeightGrams: new Decimal(0),
      soldWeightGrams: new Decimal(0),
      adjustmentIncreaseGrams: new Decimal(0),
      adjustmentDecreaseGrams: new Decimal(0),
      exchangeReceiptGrams: new Decimal(0),
      exchangeIssueGrams: new Decimal(0),
      refineInGrams: new Decimal(0),
      refineOutGrams: new Decimal(0),
      currentWeightGrams: new Decimal(0),
    });
  }

  return Array.from(byBucket.values());
}

/**
 * Same bucket balance as Stock Master, read in one movement scan.
 * Used by the dashboard so it does not open one connection per purity.
 */
export async function getStockBalancesInOneRead(window?: StockDateWindow): Promise<StockPosition[]> {
  await ensureExchangeSchema();
  await ensureRefineSchema();
  const [movementRows, metalRows, purityRows] = await Promise.all([
    StockMovement.findAll({
      attributes: ["metalId", "purityId", "movementType", "weightGrams", "createdAt"],
      include: [
        { model: Purchase, as: "purchase", attributes: ["date"], required: false },
        { model: Sale, as: "sale", attributes: ["date"], required: false },
        { model: ExchangeEntry, as: "exchange", attributes: ["date"], required: false },
        { model: RefineEntry, as: "refine", attributes: ["date"], required: false },
        { model: StockAdjustment, as: "adjustment", attributes: ["date"], required: false },
        { model: OpeningStock, as: "openingStock", attributes: ["effectiveDate"], required: false },
      ],
    }),
    Metal.findAll({ attributes: ["id", "code", "name"], raw: true }),
    Purity.findAll({ attributes: ["id", "label", "fineness", "metalId"], raw: true }),
  ]);

  const metals = new Map((metalRows as unknown as { id: string; code: string; name: string }[]).map((row) => [row.id, row]));
  const purities = new Map((purityRows as unknown as { id: string; label: string; fineness: string }[]).map((row) => [row.id, row]));
  const buckets = new Map<string, {
    metalId: string;
    purityId: string;
    opening: Decimal;
    purchased: Decimal;
    sold: Decimal;
    adjustmentIncrease: Decimal;
    adjustmentDecrease: Decimal;
    exchangeReceipt: Decimal;
    exchangeIssue: Decimal;
    refineIn: Decimal;
    refineOut: Decimal;
  }>();

  for (const movement of movementRows) {
    const key = `${movement.metalId}_${movement.purityId}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        metalId: movement.metalId,
        purityId: movement.purityId,
        opening: new Decimal(0),
        purchased: new Decimal(0),
        sold: new Decimal(0),
        adjustmentIncrease: new Decimal(0),
        adjustmentDecrease: new Decimal(0),
        exchangeReceipt: new Decimal(0),
        exchangeIssue: new Decimal(0),
        refineIn: new Decimal(0),
        refineOut: new Decimal(0),
      };
      buckets.set(key, bucket);
    }
    const weight = new Decimal(movement.weightGrams || 0);
    const businessDate = stockBusinessDate(movement);
    if (window?.end && businessDate > window.end) continue;
    if (window?.start && businessDate < window.start) {
      bucket.opening = bucket.opening.plus(weight);
      continue;
    }
    switch (movement.movementType) {
      case "OPENING":
        bucket.opening = bucket.opening.plus(weight);
        break;
      case "PURCHASE":
        bucket.purchased = bucket.purchased.plus(weight);
        break;
      case "PURCHASE_CANCEL":
        bucket.purchased = bucket.purchased.plus(weight);
        break;
      case "SALE":
        bucket.sold = bucket.sold.plus(weight.abs());
        break;
      case "SALE_CANCEL":
        bucket.sold = bucket.sold.minus(weight.abs());
        break;
      case "ADJUSTMENT_INCREASE":
        bucket.adjustmentIncrease = bucket.adjustmentIncrease.plus(weight);
        break;
      case "ADJUSTMENT_DECREASE":
        bucket.adjustmentDecrease = bucket.adjustmentDecrease.plus(weight.abs());
        break;
      case "EXCHANGE_RECEIPT":
        bucket.exchangeReceipt = bucket.exchangeReceipt.plus(weight);
        break;
      case "EXCHANGE_RECEIPT_CANCEL":
        bucket.exchangeReceipt = bucket.exchangeReceipt.plus(weight);
        break;
      case "EXCHANGE_ISSUE":
        bucket.exchangeIssue = bucket.exchangeIssue.plus(weight.abs());
        break;
      case "EXCHANGE_ISSUE_CANCEL":
        bucket.exchangeIssue = bucket.exchangeIssue.minus(weight.abs());
        break;
      case "REFINE_IN":
        bucket.refineIn = bucket.refineIn.plus(weight);
        break;
      case "REFINE_IN_CANCEL":
        bucket.refineIn = bucket.refineIn.plus(weight);
        break;
      case "REFINE_OUT":
        bucket.refineOut = bucket.refineOut.plus(weight.abs());
        break;
      case "REFINE_OUT_CANCEL":
        bucket.refineOut = bucket.refineOut.minus(weight.abs());
        break;
      default:
        break;
    }
  }

  return Array.from(buckets.values()).map((bucket) => {
    const metal = metals.get(bucket.metalId);
    const purity = purities.get(bucket.purityId);
    return {
      metalId: bucket.metalId,
      metalCode: metal?.code || "",
      metalName: metal?.name || "",
      purityId: bucket.purityId,
      purityLabel: purity?.label || "",
      fineness: new Decimal(purity?.fineness || 0),
      openingWeightGrams: bucket.opening,
      purchasedWeightGrams: bucket.purchased,
      soldWeightGrams: bucket.sold,
      adjustmentIncreaseGrams: bucket.adjustmentIncrease,
      adjustmentDecreaseGrams: bucket.adjustmentDecrease,
      exchangeReceiptGrams: bucket.exchangeReceipt,
      exchangeIssueGrams: bucket.exchangeIssue,
      refineInGrams: bucket.refineIn,
      refineOutGrams: bucket.refineOut,
      currentWeightGrams: stockCurrentFromBuckets(bucket),
    };
  });
}

/**
 * Get detailed stock positions with financial valuation for the /stock page.
 * Uses a few grouped queries (not one connection per purity) so Vercel/Supabase stays healthy.
 */
export async function getDetailedStockPositions(window?: StockDateWindow): Promise<DetailedStockPosition[]> {
  await ensureSaleItemSchema();
  const purchaseDates = {
    ...(window?.start ? { [Op.gte]: window.start } : {}),
    ...(window?.end ? { [Op.lte]: window.end } : {}),
  };
  const saleDates = [
    window?.start ? "AND s.date >= :start" : "",
    window?.end ? "AND s.date <= :end" : "",
  ].join(" ");
  const replacements = {
    ...(window?.start ? { start: sqlDateTime(window.start) } : {}),
    ...(window?.end ? { end: sqlDateTime(window.end) } : {}),
  };
  const [basePositions, purchaseAgg, saleAgg, openings] = await Promise.all([
    getAllStockPositions(window),
    Purchase.findAll({
      attributes: [
        "metalId",
        "purityId",
        [fn("SUM", col("totalAmount")), "totalAmount"],
        [fn("SUM", col("weightGrams")), "weightGrams"],
      ],
      where: { status: "POSTED", ...(window?.start || window?.end ? { date: purchaseDates } : {}) },
      group: ["metalId", "purityId"],
      raw: true,
    }),
    // Raw group-by: Sequelize's SaleItem + include + GROUP BY breaks on Postgres
    // ("missing FROM-clause entry for table SaleItem").
    sequelize.query(
      sequelize.getDialect() === "postgres"
        ? `SELECT si."metalId" AS "metalId", si."purityId" AS "purityId",
                  SUM(si."totalAmount") AS "totalAmount",
                  SUM(si."weightGrams") AS "weightGrams"
           FROM sale_item si
           INNER JOIN sale s ON s.id = si."saleId"
           WHERE s.status = 'POSTED' ${saleDates}
           GROUP BY si."metalId", si."purityId"`
        : `SELECT si.metalId AS metalId, si.purityId AS purityId,
                  SUM(si.totalAmount) AS totalAmount,
                  SUM(si.weightGrams) AS weightGrams
           FROM sale_item si
           INNER JOIN sale s ON s.id = si.saleId
           WHERE s.status = 'POSTED' ${saleDates}
           GROUP BY si.metalId, si.purityId`,
      { type: QueryTypes.SELECT, replacements },
    ),
    OpeningStock.findAll({
      attributes: ["id", "metalId", "purityId", "effectiveDate", "notes"],
      raw: true,
    }),
  ]);

  const purchaseByBucket = new Map<
    string,
    { totalAmount?: string | null; weightGrams?: string | null }
  >();
  for (const row of purchaseAgg as unknown as Array<{
    metalId: string;
    purityId: string;
    totalAmount: string | null;
    weightGrams: string | null;
  }>) {
    purchaseByBucket.set(`${row.metalId}_${row.purityId}`, row);
  }

  const saleByBucket = new Map<
    string,
    { totalAmount?: string | null; weightGrams?: string | null }
  >();
  for (const row of saleAgg as unknown as Array<{
    metalId: string;
    purityId: string;
    totalAmount: string | null;
    weightGrams: string | null;
  }>) {
    saleByBucket.set(`${row.metalId}_${row.purityId}`, row);
  }

  const openingByBucket = new Map(
    (openings as unknown as Array<{
      id: string;
      metalId: string;
      purityId: string;
      effectiveDate: Date | string;
      notes: string | null;
    }>).map((row) => [`${row.metalId}_${row.purityId}`, row]),
  );

  return basePositions.map((pos) => {
    const key = `${pos.metalId}_${pos.purityId}`;
    const pRow = purchaseByBucket.get(key) || {};
    const sRow = saleByBucket.get(key) || {};

    const totalPurchaseValue =
      pRow.totalAmount != null ? new Decimal(String(pRow.totalAmount)) : new Decimal(0);
    const totalPurchasedWeight =
      pRow.weightGrams != null ? new Decimal(String(pRow.weightGrams)) : new Decimal(0);
    const totalSalesValue =
      sRow.totalAmount != null ? new Decimal(String(sRow.totalAmount)) : new Decimal(0);
    const totalSoldWeight =
      sRow.weightGrams != null ? new Decimal(String(sRow.weightGrams)) : new Decimal(0);

    const avgPurchaseRate = totalPurchasedWeight.greaterThan(0)
      ? totalPurchaseValue.dividedBy(totalPurchasedWeight).toDecimalPlaces(2)
      : new Decimal(0);
    const avgSellingRate = totalSoldWeight.greaterThan(0)
      ? totalSalesValue.dividedBy(totalSoldWeight).toDecimalPlaces(2)
      : new Decimal(0);

    return {
      ...pos,
      averagePurchaseRate: avgPurchaseRate,
      totalPurchaseValue,
      averageSellingRate: avgSellingRate,
      totalSalesValue,
      hasOpeningStock: openingByBucket.has(key),
      openingStockId: openingByBucket.get(key)?.id || null,
      openingEffectiveDate: openingByBucket.get(key)?.effectiveDate
        ? new Date(openingByBucket.get(key)!.effectiveDate).toISOString()
        : null,
      openingNotes: openingByBucket.get(key)?.notes || null,
    };
  });
}

/**
 * Get movement history for a specific bucket.
 */
export async function getBucketMovements(metalId: string, purityId: string) {
  await ensureExchangeSchema();
  const movements = await StockMovement.findAll({
    where: { metalId, purityId },
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: User, as: "createdBy", attributes: ["id", "name", "role"] },
      { model: OpeningStock, as: "openingStock", attributes: ["id", "notes"] },
    ],
    order: [["createdAt", "DESC"]],
  });
  return movements.map((m) => m.get({ plain: true }));
}

/**
 * List all stock movements with comprehensive metadata for transaction history.
 */
export async function listStockMovements(filters?: {
  metalId?: string;
  purityId?: string;
  movementType?: MovementType;
  startDate?: Date;
  endDate?: Date;
  limit?: number | null;
  skip?: number;
}) {
  await ensureExchangeSchema();
  await ensureRefineSchema();
  const where: any = {};
  if (filters?.metalId) where.metalId = filters.metalId;
  if (filters?.purityId) where.purityId = filters.purityId;
  if (filters?.movementType) where.movementType = filters.movementType;

  const movements = await StockMovement.findAll({
    where,
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: User, as: "createdBy", attributes: ["id", "name", "role"] },
      { model: Purchase, as: "purchase", attributes: ["id", "invoiceNumber", "supplierName", "status", "date"] },
      { model: Sale, as: "sale", attributes: ["id", "invoiceNumber", "buyerName", "status", "date"] },
      { model: ExchangeEntry, as: "exchange", attributes: ["id", "voucherNumber", "partyName", "status", "date"] },
      { model: RefineEntry, as: "refine", attributes: ["id", "voucherNumber", "partyName", "status", "date"] },
      { model: StockAdjustment, as: "adjustment", attributes: ["id", "reason", "direction", "status", "date"] },
      { model: OpeningStock, as: "openingStock", attributes: ["id", "effectiveDate"] },
    ],
    order: [["createdAt", "DESC"]],
  });

  const dated = movements
    .map((movement) => movement.get({ plain: true }))
    .filter((movement) => {
      const date = stockBusinessDate(movement);
      if (filters?.startDate && date < filters.startDate) return false;
      if (filters?.endDate && date > filters.endDate) return false;
      return true;
    })
    .sort((left, right) => stockBusinessDate(right).getTime() - stockBusinessDate(left).getTime());

  const skip = filters?.skip ?? 0;
  const limit = filters?.limit === null ? dated.length : filters?.limit ?? 100;
  return dated.slice(skip, skip + limit);
}

/**
 * Validate that a given (metalId, purityId) has at least `requiredGrams`
 * available. Throws a descriptive error if not.
 * Must be called INSIDE a transaction to be safe.
 */
export async function assertSufficientStock(
  t: Transaction | undefined,
  metalId: string,
  purityId: string,
  requiredGrams: Decimal
): Promise<void> {
  // Concurrency Guard: Lock the bucket's purity record using SELECT ... FOR UPDATE.
  if (t) {
    await Purity.findByPk(purityId, { lock: t.LOCK.UPDATE, transaction: t });
  }

  const sum = await StockMovement.sum("weightGrams", {
    where: { metalId, purityId },
    transaction: t,
  });
  const available = sum != null ? new Decimal(sum) : new Decimal(0);
  if (available.lessThan(requiredGrams)) {
    const [metal, purity] = await Promise.all([
      Metal.findByPk(metalId, { attributes: ["name", "code"], transaction: t }),
      Purity.findByPk(purityId, { attributes: ["label"], transaction: t }),
    ]);
    const metalLabel = metal?.name || metal?.code || "metal";
    const purityLabel = purity?.label || "purity";
    throw new InsufficientStockError(
      metalId,
      purityId,
      available,
      requiredGrams,
      `${metalLabel} / ${purityLabel}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Custom Errors
// ---------------------------------------------------------------------------

export class InsufficientStockError extends Error {
  constructor(
    public readonly metalId: string,
    public readonly purityId: string,
    public readonly available: Decimal,
    public readonly requested: Decimal,
    bucketLabel?: string,
  ) {
    const label = bucketLabel || "selected metal / purity";
    super(
      `Insufficient stock for ${label}. ` +
        `Available: ${available.toFixed(4)}g, Requested: ${requested.toFixed(4)}g`
    );
    this.name = "InsufficientStockError";
  }
}

export class InactiveEntityError extends Error {
  constructor(entity: string, id: string) {
    super(`${entity} with id=${id} is inactive and cannot be used for new transactions.`);
    this.name = "InactiveEntityError";
  }
}

export class UnauthorizedError extends Error {
  constructor(action: string) {
    super(`You are not authorized to perform: ${action}`);
    this.name = "UnauthorizedError";
  }
}
