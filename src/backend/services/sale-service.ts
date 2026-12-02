/**
 * SaleService — B1
 *
 * Handles DRAFT → POSTED lifecycle for sales.
 * Posting is atomic: Sale row + StockMovement row in one transaction.
 * Stock is checked INSIDE the transaction before committing.
 *
 * CRITICAL: Sale posting NEVER allows stock to go negative.
 * The stock check and the stock movement write are in the SAME transaction.
 *
 * Stock effect of POST:  -weightGrams  (SALE movement, negative)
 * Stock effect of CANCEL: +weightGrams (SALE_CANCEL movement, positive)
 *
 * Financial precision: all weight, rate, and amount fields use Decimal.
 * The totalAmount is always server-derived: weightGrams × ratePerGram.
 */

import Decimal from "decimal.js";
import { Op } from "sequelize";
import {
  Sale,
  SaleItem,
  SaleRateHistory,
  StockMovement,
  Metal,
  Purity,
  Counterparty,
  User,
  RateBlock,
  RateBlockFulfillment,
  Payment,
  runTransaction,
} from "@/backend/db";
import { ensureSaleItemSchema } from "@/backend/db/ensure-sale-item";
import { ensureSaleSchema } from "@/backend/db/ensure-sale";
import { writeAudit } from "./audit-service";
import { ensureOperationalSchema } from "@/backend/db/ensure-operational";
import { reverseOrderFulfilmentsForSale } from "./order-fulfilment";
import { assertMetalActive, assertPurityActive } from "./master-service";
import {
  assertSufficientStock,
  UnauthorizedError,
} from "./stock-service";
import { cancelPostedPaymentsInTransaction } from "./payment-service";
import type { Role, PaymentMode, TransactionStatus } from "@/backend/db/types";
import { resolveVoucherNumber } from "@/shared/voucher/generate-voucher-number";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";

// ---------------------------------------------------------------------------
// Input Types
// ---------------------------------------------------------------------------

export interface SaleItemInput {
  itemCode?: string;
  itemName?: string;
  metalId: string;
  purityId: string;
  weightGrams: string;
  ratePerGram?: string;
  makingCharge?: string;
  bookingRatePerGram?: string;
  origin?: string;
  discountAmount?: string;
  otherCharges?: string;
  quantity?: string;
  unit?: string;
  calculatedWeight?: string;
  tdsAmount?: string;
}

export interface CreateSaleInput {
  invoiceNumber: string;
  date: Date;
  buyerName: string;
  buyerContact?: string;
  counterpartyId?: string;
  metalId?: string;
  purityId?: string;
  /** Passed as string to preserve Decimal precision */
  weightGrams?: string;
  /** Passed as string to preserve Decimal precision */
  ratePerGram?: string;
  paymentMode: PaymentMode;
  makingCharge?: string;
  notes?: string;
  rateType?: "FIXED" | "UNFIXED";
  provisionalRate?: string;
  items?: SaleItemInput[];
}

export interface SaleMetalLine {
  metalId: string;
  purityId: string;
  weightGrams: number | string;
  totalAmount: number | string;
}

interface PreparedLine {
  itemCode: string | null;
  itemName: string | null;
  metalId: string;
  purityId: string;
  weight: Decimal;
  rate: Decimal;
  total: Decimal;
  making: Decimal | null;
  bookingRate: Decimal | null;
  origin: string | null;
  discountAmount: Decimal | null;
  otherCharges: Decimal | null;
  quantity: Decimal | null;
  unit: string | null;
  calculatedWeight: Decimal | null;
  tdsAmount: Decimal | null;
}

export function metalLinesFromSale(sale: {
  metalId: string;
  purityId: string;
  weightGrams: number | string;
  totalAmount: number | string;
  items?: Array<{
    metalId: string;
    purityId: string;
    weightGrams: number | string;
    totalAmount: number | string;
  }> | null;
}): SaleMetalLine[] {
  if (sale.items && sale.items.length > 0) {
    return sale.items.map((item) => ({
      metalId: item.metalId,
      purityId: item.purityId,
      weightGrams: item.weightGrams,
      totalAmount: item.totalAmount,
    }));
  }
  return [{
    metalId: sale.metalId,
    purityId: sale.purityId,
    weightGrams: sale.weightGrams,
    totalAmount: sale.totalAmount,
  }];
}

function prepareLines(input: CreateSaleInput, isUnfixed: boolean): PreparedLine[] {
  const source: SaleItemInput[] = input.items && input.items.length > 0
    ? input.items
    : [{
        metalId: input.metalId || "",
        purityId: input.purityId || "",
        weightGrams: input.weightGrams || "",
        ratePerGram: input.ratePerGram,
        makingCharge: input.makingCharge,
      }];

  if (source.length === 0) throw new Error("A sale needs at least one item.");
  if (isUnfixed && source.length > 1) throw new Error("An unfixed sale can contain one item.");

  return source.map((line, index) => {
    const weight = new Decimal(line.weightGrams || "0");
    const rate = line.ratePerGram ? new Decimal(line.ratePerGram) : new Decimal(0);
    if (weight.lessThanOrEqualTo(0)) throw new Error(`Item ${index + 1} weight must be positive.`);
    if (!isUnfixed && rate.lessThanOrEqualTo(0)) throw new Error(`Item ${index + 1} rate must be positive.`);
    if (!line.metalId || !line.purityId) throw new Error(`Item ${index + 1} needs a metal and purity.`);
    const making = line.makingCharge != null && line.makingCharge.trim() !== ""
      ? new Decimal(line.makingCharge).toDecimalPlaces(2)
      : null;
    if (making && making.lessThan(0)) throw new Error("Making charge cannot be negative.");
    const booking = line.bookingRatePerGram != null && line.bookingRatePerGram.trim() !== ""
      ? new Decimal(line.bookingRatePerGram)
      : null;
    const discount = optionalStoredAmount(line.discountAmount, "Discount");
    const charges = optionalStoredAmount(line.otherCharges, "Other charges");
    return {
      itemCode: line.itemCode?.trim() || null,
      itemName: line.itemName?.trim() || null,
      metalId: line.metalId,
      purityId: line.purityId,
      weight,
      rate,
      total: weight.times(rate).toDecimalPlaces(2),
      making,
      bookingRate: booking,
      origin: line.origin?.trim() || null,
      discountAmount: discount,
      otherCharges: charges,
      quantity: optionalStoredAmount(line.quantity, "Quantity", 4),
      unit: line.unit?.trim() || null,
      calculatedWeight: optionalStoredAmount(line.calculatedWeight, "Calculated weight", 4),
      tdsAmount: optionalStoredAmount(line.tdsAmount, "TDS amount"),
    };
  });
}

function optionalStoredAmount(value: string | undefined, label: string, scale = 2): Decimal | null {
  if (value == null || value.trim() === "") return null;
  const amount = new Decimal(value);
  if (amount.isNegative()) throw new Error(`${label} cannot be negative.`);
  return amount.toDecimalPlaces(scale);
}

function headerFromLines(lines: PreparedLine[]) {
  const first = lines[0];
  const weight = lines.reduce((sum, line) => sum.plus(line.weight), new Decimal(0));
  const total = lines.reduce((sum, line) => sum.plus(line.total), new Decimal(0));
  const makingLines = lines.filter((line) => line.making != null);
  const making = makingLines.length > 0
    ? makingLines.reduce((sum, line) => sum.plus(line.making || 0), new Decimal(0))
    : null;
  return {
    metalId: first.metalId,
    purityId: first.purityId,
    weightGrams: weight.toFixed(4),
    ratePerGram: first.rate.toFixed(4),
    totalAmount: total.toFixed(2),
    makingCharge: making ? making.toFixed(2) : null,
  };
}

const itemInclude = [
  { model: Metal, as: "metal" },
  { model: Purity, as: "purity" },
];

// ---------------------------------------------------------------------------
// Create Sale (DRAFT)
// ---------------------------------------------------------------------------

export async function createSale(
  actorId: string,
  _actorRole: Role,
  input: CreateSaleInput
) {
  await ensureSaleItemSchema();
  await ensureSaleSchema();
  const isUnfixed = input.rateType === "UNFIXED";
  const lines = prepareLines(input, isUnfixed);
  const header = headerFromLines(lines);

  return runTransaction(async (t) => {
    for (const line of lines) {
      await assertMetalActive(t, line.metalId);
      await assertPurityActive(t, line.purityId, line.metalId);
    }

    const invoiceNumber = await resolveVoucherNumber(
      VOUCHER_PREFIX.SALE,
      input.invoiceNumber,
      input.date,
      { transaction: t },
    );

    const sale = await Sale.create(
      {
        invoiceNumber,
        date: input.date,
        buyerName: input.buyerName,
        buyerContact: input.buyerContact || null,
        counterpartyId: input.counterpartyId || null,
        metalId: header.metalId,
        purityId: header.purityId,
        weightGrams: header.weightGrams,
        ratePerGram: header.ratePerGram,
        totalAmount: header.totalAmount,
        paymentMode: input.paymentMode,
        pendingInvoice: false,
        paymentDone: false,
        deliveryDone: false,
        makingCharge: header.makingCharge,
        notes: input.notes || null,
        status: "DRAFT",
        rateType: isUnfixed ? "UNFIXED" : "FIXED",
        rateStatus: isUnfixed ? "UNFIXED" : "FIXED",
        provisionalRate: isUnfixed && lines[0].rate.greaterThan(0) ? lines[0].rate.toString() : null,
        createdById: actorId,
      },
      { transaction: t }
    );

    await SaleItem.bulkCreate(
      lines.map((line, index) => ({
        saleId: sale.id,
        lineNumber: index + 1,
        itemCode: line.itemCode,
        itemName: line.itemName,
        metalId: line.metalId,
        purityId: line.purityId,
        weightGrams: line.weight.toFixed(4),
        ratePerGram: line.rate.toFixed(4),
        totalAmount: line.total.toFixed(2),
        makingCharge: line.making ? line.making.toFixed(2) : null,
        bookingRatePerGram: line.bookingRate ? line.bookingRate.toFixed(4) : null,
        origin: line.origin,
        discountAmount: line.discountAmount ? line.discountAmount.toFixed(2) : null,
        otherCharges: line.otherCharges ? line.otherCharges.toFixed(2) : null,
        quantity: line.quantity ? line.quantity.toFixed(4) : null,
        unit: line.unit,
        calculatedWeight: line.calculatedWeight ? line.calculatedWeight.toFixed(4) : null,
        tdsAmount: line.tdsAmount ? line.tdsAmount.toFixed(2) : null,
      })),
      { transaction: t }
    );

    await writeAudit(t, {
      action: "CREATE",
      entityType: "Sale",
      entityId: sale.id,
      actorId,
      saleId: sale.id,
      metalId: input.metalId,
      purityId: input.purityId,
      nextState: { status: "DRAFT", invoiceNumber: sale.invoiceNumber },
      description: `Sale draft created: ${sale.invoiceNumber}`,
    });

    return sale.get({ plain: true });
  });
}

// ---------------------------------------------------------------------------
// Post Sale (DRAFT → POSTED)
// ---------------------------------------------------------------------------

export async function postSale(
  actorId: string,
  _actorRole: Role,
  saleId: string
) {
  await ensureSaleItemSchema();
  await ensureSaleSchema();
  return runTransaction(async (t) => {
    const sale = await Sale.findByPk(saleId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!sale) {
      throw new Error(`Sale ${saleId} not found.`);
    }

    if (sale.status !== "DRAFT") {
      throw new Error(
        `Sale ${saleId} is in status ${sale.status} and cannot be posted.`
      );
    }

    const existingMovements = await StockMovement.count({
      where: { saleId: sale.id, movementType: "SALE" },
      transaction: t,
    });
    if (existingMovements > 0) {
      throw new Error(`Sale ${sale.invoiceNumber} already has stock movements.`);
    }

    const storedItems = (await SaleItem.findAll({
      where: { saleId: sale.id },
      transaction: t,
      order: [["lineNumber", "ASC"]],
    }));
    const lines = storedItems.length > 0
      ? storedItems.map((item) => ({
          lineNumber: item.lineNumber,
          metalId: item.metalId,
          purityId: item.purityId,
          weight: new Decimal(item.weightGrams),
        }))
      : [{
          lineNumber: 1,
          metalId: sale.metalId,
          purityId: sale.purityId,
          weight: new Decimal(sale.weightGrams),
        }];

    const buckets = new Map<string, { metalId: string; purityId: string; weight: Decimal }>();
    for (const line of lines) {
      await assertMetalActive(t, line.metalId);
      await assertPurityActive(t, line.purityId, line.metalId);
      const key = `${line.metalId}|${line.purityId}`;
      const current = buckets.get(key) || { metalId: line.metalId, purityId: line.purityId, weight: new Decimal(0) };
      current.weight = current.weight.plus(line.weight);
      buckets.set(key, current);
    }

    for (const bucket of buckets.values()) {
      await assertSufficientStock(t, bucket.metalId, bucket.purityId, bucket.weight);
    }

    // Posting dispatches metal — delivery is done; payment stays independent
    sale.status = "POSTED";
    sale.deliveryDone = true;
    await sale.save({ transaction: t });

    for (const line of lines) {
      await StockMovement.create(
        {
          metalId: line.metalId,
          purityId: line.purityId,
          movementType: "SALE",
          weightGrams: line.weight.negated().toFixed(4),
          saleId: sale.id,
          createdById: actorId,
          reference: `Sale ${sale.invoiceNumber} line ${line.lineNumber}`,
        },
        { transaction: t }
      );
    }

    // 3. Audit
    await writeAudit(t, {
      action: "POST",
      entityType: "Sale",
      entityId: saleId,
      actorId,
      saleId,
      metalId: sale.metalId,
      purityId: sale.purityId,
      prevState: { status: "DRAFT" },
      nextState: { status: "POSTED" },
      description: `Sale posted: ${sale.invoiceNumber} -${lines.reduce((sum, line) => sum.plus(line.weight), new Decimal(0)).toFixed(4)}g across ${lines.length} item${lines.length === 1 ? "" : "s"}`,
    });

    const reloaded = await Sale.findByPk(saleId, {
      include: [
        { model: Metal, as: "metal" },
        { model: Purity, as: "purity" },
        { model: SaleItem, as: "items", include: itemInclude },
      ],
      transaction: t,
    });

    return reloaded!.get({ plain: true });
  });
}

// ---------------------------------------------------------------------------
// Cancel Sale (POSTED → CANCELLED)
// ---------------------------------------------------------------------------

export async function cancelSale(
  actorId: string,
  actorRole: Role,
  saleId: string,
  reason: string
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("cancel sale");
  }
  if (!reason?.trim()) throw new Error("Cancellation reason is required.");
  await ensureSaleItemSchema();
  await ensureOperationalSchema();

  return runTransaction(async (t) => {
    const sale = await Sale.findByPk(saleId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!sale) {
      throw new Error(`Sale ${saleId} not found.`);
    }

    if (sale.status !== "POSTED") {
      throw new Error(
        `Only POSTED sales can be cancelled. Current status: ${sale.status}`
      );
    }

    // 1. Mark CANCELLED
    sale.status = "CANCELLED";
    sale.pendingInvoice = false;
    sale.paymentDone = false;
    sale.cancelReason = reason.trim();
    sale.cancelledAt = new Date();
    await sale.save({ transaction: t });

    await cancelPostedPaymentsInTransaction(t, actorId, reason.trim(), {
      linkedSaleId: sale.id,
    });

    const postedMovements = await StockMovement.findAll({
      where: { saleId: sale.id, movementType: "SALE" },
      transaction: t,
    });
    if (postedMovements.length === 0) {
      throw new Error(`Sale ${sale.invoiceNumber} has no stock movement to reverse.`);
    }

    for (const movement of postedMovements) {
      await StockMovement.create(
        {
          metalId: movement.metalId,
          purityId: movement.purityId,
          movementType: "SALE_CANCEL",
          weightGrams: new Decimal(movement.weightGrams).abs().toFixed(4),
          saleId: sale.id,
          createdById: actorId,
          reference: `Cancel of sale ${sale.invoiceNumber}: ${reason}`,
        },
        { transaction: t }
      );
    }
    const fulfillments = await RateBlockFulfillment.findAll({ where: { saleId: sale.id, status: "ACTIVE" }, transaction: t, lock: t.LOCK.UPDATE });
    for (const fulfillment of fulfillments) {
      const block = await RateBlock.findByPk(fulfillment.rateBlockId, { transaction: t, lock: t.LOCK.UPDATE });
      if (!block) continue;
      block.fulfilledWeightGrams = new Decimal(block.fulfilledWeightGrams).minus(fulfillment.fulfilledWeightGrams).toFixed(4);
      block.status = "ACTIVE";
      await block.save({ transaction: t });
      await fulfillment.update({ status: "REVERSED", reversedAt: new Date() }, { transaction: t });
    }
    await reverseOrderFulfilmentsForSale(t, sale.id, actorId);

    // 3. Audit
    await writeAudit(t, {
      action: "CANCEL",
      entityType: "Sale",
      entityId: saleId,
      actorId,
      saleId,
      metalId: sale.metalId,
      purityId: sale.purityId,
      prevState: { status: "POSTED" },
      nextState: { status: "CANCELLED", cancelReason: reason },
      description: `Sale cancelled: ${sale.invoiceNumber}. Reason: ${reason}`,
    });

    return sale.get({ plain: true });
  });
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function getSale(id: string) {
  await ensureSaleItemSchema();
  const sale = await Sale.findByPk(id, {
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: Counterparty, as: "counterparty" },
      { model: User, as: "createdBy" },
      { model: SaleItem, as: "items", include: itemInclude },
    ],
  });
  if (!sale) throw new Error(`Sale ${id} not found.`);
  return sale.get({ plain: true });
}

export async function listSales(opts?: {
  metalId?: string;
  purityId?: string;
  status?: TransactionStatus;
}) {
  await ensureSaleItemSchema();
  const where: any = {};
  if (opts?.status) where.status = opts.status;

  const sales = await Sale.findAll({
    where,
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: Counterparty, as: "counterparty" },
      { model: User, as: "createdBy", attributes: ["id", "name", "email"] },
      { model: User, as: "fixedBy", attributes: ["id", "name", "email"] },
      { model: SaleItem, as: "items", include: itemInclude },
    ],
    order: [["date", "DESC"]],
  });

  return sales
    .map((s) => s.get({ plain: true }))
    .filter((sale) => {
      if (!opts?.metalId && !opts?.purityId) return true;
      return metalLinesFromSale(sale).some((line) =>
        (!opts.metalId || line.metalId === opts.metalId) &&
        (!opts.purityId || line.purityId === opts.purityId)
      );
    });
}

// ---------------------------------------------------------------------------
// Fix Rate (UNFIXED → FIXED)
// ---------------------------------------------------------------------------

export async function fixSaleRate(
  actorId: string,
  _actorRole: Role,
  saleId: string,
  fixedRatePerGram: string,
  fixingNotes?: string
) {
  const rate = new Decimal(fixedRatePerGram);
  if (rate.lessThanOrEqualTo(0)) throw new Error("Fixed rate must be positive.");
  await ensureSaleItemSchema();

  return runTransaction(async (t) => {
    const sale = await Sale.findByPk(saleId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!sale) throw new Error(`Sale ${saleId} not found.`);
    if (sale.status === "CANCELLED") {
      throw new Error("Cannot fix rate on a cancelled sale.");
    }
    if (sale.rateStatus === "FIXED") {
      throw new Error(`Rate is already fixed for sale ${sale.invoiceNumber}.`);
    }

    const items = await SaleItem.findAll({
      where: { saleId: sale.id },
      transaction: t,
      order: [["lineNumber", "ASC"]],
    });
    if (items.length > 1) {
      throw new Error("Fix rate applies to a one-item unfixed sale. Each line of a multi-item invoice already stores its rate.");
    }

    const weight = new Decimal(items[0] ? items[0].weightGrams : sale.weightGrams);
    const previousTotal = new Decimal(items[0] ? items[0].totalAmount : sale.totalAmount);
    const newTotal = weight.times(rate).toDecimalPlaces(2);
    const oldRate = new Decimal(items[0] ? items[0].ratePerGram : sale.ratePerGram);
    const provisional = sale.provisionalRate != null && String(sale.provisionalRate) !== ""
      ? new Decimal(sale.provisionalRate)
      : oldRate;

    await SaleRateHistory.create(
      {
        saleId: sale.id,
        lineNumber: items[0]?.lineNumber || 1,
        previousRatePerGram: oldRate.toFixed(4),
        previousTotalAmount: previousTotal.toFixed(2),
        newRatePerGram: rate.toFixed(4),
        newTotalAmount: newTotal.toFixed(2),
        provisionalRate: provisional.toFixed(4),
        fixingNotes: fixingNotes?.trim() || null,
        actorId,
      },
      { transaction: t }
    );

    if (items[0]) {
      items[0].ratePerGram = rate.toString();
      items[0].totalAmount = newTotal.toString();
      await items[0].save({ transaction: t });
    }
    if (sale.provisionalRate == null || String(sale.provisionalRate) === "") {
      sale.provisionalRate = oldRate.toString();
    }

    sale.ratePerGram = rate.toString();
    sale.totalAmount = newTotal.toString();
    sale.rateStatus = "FIXED";
    sale.fixedAt = new Date();
    sale.fixedById = actorId;
    sale.fixingNotes = fixingNotes?.trim() || null;
    await sale.save({ transaction: t });

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Sale",
      entityId: sale.id,
      actorId,
      saleId: sale.id,
      metalId: sale.metalId,
      purityId: sale.purityId,
      prevState: { rateStatus: "UNFIXED", ratePerGram: oldRate.toString(), totalAmount: previousTotal.toString() },
      nextState: { rateStatus: "FIXED", ratePerGram: rate.toString(), totalAmount: newTotal.toString() },
      description: `Rate fixed for sale ${sale.invoiceNumber} @ ₹${rate.toFixed(2)}/g. Final Amount: ₹${newTotal.toFixed(2)}`,
    });

    return sale.get({ plain: true });
  });
}

export async function setSalePendingInvoice(
  actorId: string,
  _actorRole: Role,
  saleId: string,
  pendingInvoice: boolean
) {
  return runTransaction(async (t) => {
    const sale = await Sale.findByPk(saleId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!sale) throw new Error(`Sale ${saleId} not found.`);
    if (sale.status === "CANCELLED") {
      throw new Error("A cancelled sale cannot be marked as a pending invoice.");
    }
    if (sale.paymentMode !== "BANK_TRANSFER") {
      throw new Error("Pending invoice applies to bank sales only.");
    }

    const previous = sale.pendingInvoice;
    sale.pendingInvoice = pendingInvoice;
    await sale.save({ transaction: t });

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Sale",
      entityId: sale.id,
      actorId,
      saleId: sale.id,
      prevState: { pendingInvoice: previous },
      nextState: { pendingInvoice },
      description: pendingInvoice
        ? `Sale ${sale.invoiceNumber} marked as pending invoice`
        : `Sale ${sale.invoiceNumber} cleared from pending invoice`,
    });

    return sale.get({ plain: true });
  });
}

/** Update payment × delivery fulfillment flags (independent of ledger status). */
export async function updateSaleFulfillment(
  actorId: string,
  _actorRole: Role,
  saleId: string,
  paymentDone: boolean,
  deliveryDone: boolean,
) {
  await ensureSaleSchema();
  return runTransaction(async (t) => {
    const sale = await Sale.findByPk(saleId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!sale) throw new Error(`Sale ${saleId} not found.`);
    if (sale.status === "CANCELLED") {
      throw new Error("Cannot update fulfillment on a cancelled sale.");
    }

    const prev = { paymentDone: sale.paymentDone, deliveryDone: sale.deliveryDone };

    if (paymentDone) {
      const linked = await Payment.count({
        where: { linkedSaleId: sale.id, status: "POSTED" },
        transaction: t,
      });
      if (linked === 0) {
        throw new Error(
          "Mark paid only after a posted payment is linked to this sale on Payments.",
        );
      }
    }
    if (sale.status === "POSTED" && deliveryDone === false) {
      throw new Error(
        "Posted sales keep delivery done (stock already issued). Cancel the sale to reverse stock.",
      );
    }

    sale.paymentDone = paymentDone;
    sale.deliveryDone = sale.status === "POSTED" ? true : deliveryDone;
    await sale.save({ transaction: t });

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Sale",
      entityId: sale.id,
      actorId,
      saleId: sale.id,
      prevState: prev,
      nextState: { paymentDone: sale.paymentDone, deliveryDone: sale.deliveryDone },
      description: `Sale ${sale.invoiceNumber} fulfillment updated`,
    });

    return sale.get({ plain: true });
  });
}

export async function listPendingInvoiceSales(filters?: {
  dateFrom?: string;
  dateTo?: string;
  metalId?: string;
  purityId?: string;
  search?: string;
}) {
  const where: any = {
    pendingInvoice: true,
    paymentMode: "BANK_TRANSFER",
    status: { [Op.ne]: "CANCELLED" },
  };

  if (filters?.dateFrom || filters?.dateTo) {
    where.date = {};
    if (filters.dateFrom) where.date[Op.gte] = new Date(`${filters.dateFrom}T00:00:00`);
    if (filters.dateTo) where.date[Op.lte] = new Date(`${filters.dateTo}T23:59:59`);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { invoiceNumber: { [Op.like]: q } },
      { buyerName: { [Op.like]: q } },
    ];
  }

  await ensureSaleItemSchema();
  const sales = await Sale.findAll({
    where,
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      // Dashboard and pending-invoice counts only need the metal lines. Keep
      // this read compatible while the commercial columns are migrated.
      { model: SaleItem, as: "items", attributes: ["metalId", "purityId", "weightGrams", "totalAmount"] },
    ],
    order: [["date", "DESC"]],
  });

  return sales
    .map((sale) => sale.get({ plain: true }))
    .filter((sale) => {
      if (!filters?.metalId && !filters?.purityId) return true;
      return metalLinesFromSale(sale).some((line) =>
        (!filters?.metalId || line.metalId === filters.metalId) &&
        (!filters?.purityId || line.purityId === filters.purityId)
      );
    });
}

