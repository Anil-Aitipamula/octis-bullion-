import Decimal from "decimal.js";
import { Op } from "sequelize";
import { sequelize } from "@/backend/db/sequelize";
import {
  RateBlock,
  RateBlockFulfillment,
  Counterparty,
  Metal,
  Purity,
  Sale,
  User,
  runTransaction,
} from "@/backend/db";
import { writeAudit } from "./audit-service";
import { shopCalendarDay } from "@/shared/utils/dates";
import type { Role } from "@/backend/db/types";

export interface CreateRateBlockServiceInput {
  counterpartyId: string;
  metalId: string;
  purityId: string;
  blockedWeightGrams: string | number;
  blockedRatePerGram: string | number;
  advanceAmount?: string | number;
  validHours?: number;
  notes?: string;
  origin?: string;
  bookingSide?: "SALE" | "PURCHASE";
}

async function columnExists(table: string, column: string) {
  const postgres = sequelize.getDialect() === "postgres";
  const result = await sequelize.query(
    postgres
      ? `SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = 'public' AND LOWER(table_name) = LOWER(:table) AND LOWER(column_name) = LOWER(:column)`
      : `SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = DATABASE() AND LOWER(table_name) = LOWER(:table) AND LOWER(column_name) = LOWER(:column)`,
    { replacements: { table, column } }
  );
  const rows = Array.isArray(result) ? result[0] : result;
  return Array.isArray(rows) && rows.length > 0;
}

export async function ensureRateBlockSchema() {
  if (sequelize.getDialect() === "postgres") {
    // Columns/tables come from supabase/migrations — no request-time DDL/asserts.
    return;
  }
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS rate_block_fulfillment (
      id VARCHAR(191) NOT NULL PRIMARY KEY,
      rate_block_id VARCHAR(191) NOT NULL,
      sale_id VARCHAR(191) NOT NULL,
      fulfilled_weight_grams DECIMAL(14,4) NOT NULL,
      status ENUM('ACTIVE','REVERSED') NOT NULL DEFAULT 'ACTIVE',
      reversed_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY rate_block_sale (rate_block_id, sale_id)
    )
  `);
  const columns = [
    { name: "fulfilledWeightGrams", ddl: "DECIMAL(14,4) NOT NULL DEFAULT 0" },
    { name: "origin", ddl: "VARCHAR(191) NULL" },
    { name: "bookingSide", ddl: "VARCHAR(20) NOT NULL DEFAULT 'SALE'" },
    { name: "deliveryLog", ddl: "TEXT NULL" },
  ];
  for (const column of columns) {
    if (await columnExists("rate_block", column.name)) continue;
    await sequelize.query(`ALTER TABLE rate_block ADD COLUMN ${column.name} ${column.ddl}`);
  }
}

/**
 * Generates sequential unique Rate Block number (RB-YYYYMMDD-XXXX)
 */
async function generateBlockNumber(): Promise<string> {
  const prefix = "RB";
  const now = new Date();
  const dateStr = shopCalendarDay(now).replace(/-/g, "");
  const likePattern = `${prefix}-${dateStr}-%`;

  const count = await RateBlock.count({
    where: {
      blockNumber: {
        [Op.like]: likePattern,
      },
    },
  });

  const seq = String(count + 1).padStart(4, "0");
  return `${prefix}-${dateStr}-${seq}`;
}

/**
 * Create a new active rate block reserving price for a customer/party
 */
export async function createRateBlock(
  actorId: string,
  _actorRole: Role,
  input: CreateRateBlockServiceInput
): Promise<RateBlock> {
  const weight = new Decimal(input.blockedWeightGrams);
  const rate = new Decimal(input.blockedRatePerGram);
  const totalAmount = weight.times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const advance = input.advanceAmount
    ? new Decimal(input.advanceAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    : new Decimal(0);

  const hours = input.validHours && input.validHours > 0 ? input.validHours : 4;
  const validUntil = new Date(Date.now() + hours * 60 * 60 * 1000);

  await ensureRateBlockSchema();
  return runTransaction(async (t) => {
    const blockNumber = await generateBlockNumber();

    const block = await RateBlock.create(
      {
        blockNumber,
        counterpartyId: input.counterpartyId,
        metalId: input.metalId,
        purityId: input.purityId,
        blockedWeightGrams: weight.toFixed(4),
        blockedRatePerGram: rate.toFixed(4),
        totalBlockedAmount: totalAmount.toFixed(2),
        advanceAmount: advance.toFixed(2),
        validUntil,
        status: "ACTIVE",
        origin: input.origin?.trim() || null,
        bookingSide: input.bookingSide === "PURCHASE" ? "PURCHASE" : "SALE",
        notes: input.notes?.trim() || null,
        createdById: actorId,
      },
      { transaction: t }
    );

    await writeAudit(t, {
      action: "CREATE",
      entityType: "RATE_BLOCK",
      entityId: block.id,
      actorId,
      metalId: input.metalId,
      purityId: input.purityId,
      nextState: {
        blockNumber,
        counterpartyId: input.counterpartyId,
        weight: weight.toFixed(4),
        rate: rate.toFixed(4),
        total: totalAmount.toFixed(2),
        advance: advance.toFixed(2),
        validUntil,
      },
      description: `Rate Block ${blockNumber} booked: ${weight.toFixed(4)}g @ ₹${rate.toFixed(2)}/g (Total ₹${totalAmount.toFixed(2)}) valid until ${validUntil.toISOString()}`,
    });

    return block;
  });
}

/**
 * Fetch rate blocks with automatic expiry check
 */
export async function getRateBlocks(filters?: {
  status?: "ACTIVE" | "FULFILLED" | "EXPIRED" | "CANCELLED" | "ALL";
  counterpartyId?: string;
  metalId?: string;
  search?: string;
}) {
  await ensureRateBlockSchema();
  const now = new Date();

  // Expire any ACTIVE rate blocks whose validUntil is in the past
  await RateBlock.update(
    { status: "EXPIRED" },
    {
      where: {
        status: "ACTIVE",
        validUntil: {
          [Op.lt]: now,
        },
      },
    }
  );

  const where: Record<string, unknown> = {};

  if (filters?.status && filters.status !== "ALL") {
    where.status = filters.status;
  }

  if (filters?.counterpartyId) {
    where.counterpartyId = filters.counterpartyId;
  }

  if (filters?.metalId) {
    where.metalId = filters.metalId;
  }

  if (filters?.search) {
    where[Op.or as unknown as string] = [
      { blockNumber: { [Op.like]: `%${filters.search}%` } },
      { notes: { [Op.like]: `%${filters.search}%` } },
    ];
  }

  return RateBlock.findAll({
    where,
    order: [["createdAt", "DESC"]],
    include: [
      {
        model: Counterparty,
        as: "counterparty",
        attributes: ["id", "name", "phone", "type"],
      },
      {
        model: Metal,
        as: "metal",
        attributes: ["id", "name", "code"],
      },
      {
        model: Purity,
        as: "purity",
        attributes: ["id", "label", "fineness"],
      },
      {
        model: Sale,
        as: "fulfilledSale",
        attributes: ["id", "invoiceNumber", "totalAmount", "status"],
      },
      { model: RateBlockFulfillment, as: "fulfillments", attributes: ["id", "saleId", "fulfilledWeightGrams", "status", "reversedAt", "createdAt"], include: [{ model: Sale, as: "sale", attributes: ["invoiceNumber", "status"] }] },
      {
        model: User,
        as: "createdBy",
        attributes: ["id", "name", "email"],
      },
    ],
  });
}

/**
 * Cancel an active rate block
 */
export async function cancelRateBlock(
  actorId: string,
  _actorRole: Role,
  blockId: string,
  reason: string
): Promise<RateBlock> {
  return runTransaction(async (t) => {
    const block = await RateBlock.findByPk(blockId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!block) {
      throw new Error("Rate Block not found");
    }

    if (block.status !== "ACTIVE") {
      throw new Error(`Cannot cancel rate block in ${block.status} status`);
    }

    const prevState = { ...block.toJSON() };

    block.status = "CANCELLED";
    block.notes = block.notes ? `${block.notes} | Cancel Reason: ${reason}` : `Cancel Reason: ${reason}`;
    await block.save({ transaction: t });

    await writeAudit(t, {
      action: "CANCEL",
      entityType: "RATE_BLOCK",
      entityId: block.id,
      actorId,
      metalId: block.metalId,
      purityId: block.purityId,
      prevState,
      nextState: { status: block.status, notes: block.notes },
      description: `Rate Block ${block.blockNumber} cancelled: ${reason}`,
    });

    return block;
  });
}

/**
 * Fulfill a rate block by linking it to a completed/draft Sale
 */
export async function fulfillRateBlock(
  actorId: string,
  _actorRole: Role,
  blockId: string,
  saleId: string
): Promise<RateBlock> {
  return runTransaction(async (t) => {
    const sale = await Sale.findByPk(saleId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!sale) throw new Error("Target Sale invoice not found");
    if (sale.status === "CANCELLED") throw new Error("A cancelled sale cannot be used to fulfill a booking.");

    const block = await RateBlock.findByPk(blockId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!block) {
      throw new Error("Rate Block not found");
    }

    if (block.status !== "ACTIVE") {
      throw new Error(`Cannot fulfill rate block in ${block.status} status`);
    }

    const prevState = { ...block.toJSON() };

    if ((block.bookingSide || "SALE") === "PURCHASE") throw new Error("A purchase booking is delivered from the booking screen. It does not fulfil a sale.");
    if (sale.metalId !== block.metalId || sale.purityId !== block.purityId) throw new Error("Sale metal and purity must match the booking.");
    const Decimal = (await import("decimal.js")).default;
    const fulfilled = new Decimal(block.fulfilledWeightGrams || 0);
    if (await RateBlockFulfillment.findOne({ where: { rateBlockId: block.id, saleId }, transaction: t, lock: t.LOCK.UPDATE })) throw new Error("Sale is already fulfilled against this booking.");
    const remaining = new Decimal(block.blockedWeightGrams).minus(fulfilled);
    const quantity = new Decimal(sale.weightGrams);
    if (quantity.lte(0) || quantity.gt(remaining)) throw new Error("Sale quantity exceeds booking remaining quantity.");
    block.fulfilledWeightGrams = fulfilled.plus(quantity).toFixed(4);
    await RateBlockFulfillment.create({ rateBlockId: block.id, saleId, fulfilledWeightGrams: quantity.toFixed(4) }, { transaction: t });
    block.status = fulfilled.plus(quantity).equals(block.blockedWeightGrams) ? "FULFILLED" : "ACTIVE";
    block.fulfilledSaleId = saleId;
    await block.save({ transaction: t });

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "RATE_BLOCK",
      entityId: block.id,
      actorId,
      saleId,
      metalId: block.metalId,
      purityId: block.purityId,
      prevState,
      nextState: { status: block.status, fulfilledSaleId: saleId, fulfilledWeightGrams: block.fulfilledWeightGrams },
      description: `Rate Block ${block.blockNumber} fulfilled into Sale ${sale.invoiceNumber}`,
    });

    return block;
  });
}

export async function recordPurchaseDelivery(actorId: string, blockId: string, weightGrams: string) {
  await ensureRateBlockSchema();
  const quantity = new Decimal(weightGrams);
  if (quantity.lte(0)) throw new Error("Delivery weight must be positive.");
  return runTransaction(async (t) => {
    const block = await RateBlock.findByPk(blockId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!block) throw new Error("Rate Block not found");
    if (block.bookingSide !== "PURCHASE") throw new Error("Only a purchase booking records delivery here.");
    if (block.status !== "ACTIVE") throw new Error(`Cannot deliver a booking in ${block.status} status`);
    const fulfilled = new Decimal(block.fulfilledWeightGrams || 0);
    const remaining = new Decimal(block.blockedWeightGrams).minus(fulfilled);
    if (quantity.gt(remaining)) throw new Error("Delivery exceeds the remaining booking weight.");
    const next = fulfilled.plus(quantity);
    block.fulfilledWeightGrams = next.toFixed(4);
    block.status = next.equals(block.blockedWeightGrams) ? "FULFILLED" : "ACTIVE";
    const line = `${shopCalendarDay(new Date())} ${quantity.toFixed(4)}`;
    block.deliveryLog = block.deliveryLog ? `${block.deliveryLog}\n${line}` : line;
    await block.save({ transaction: t });
    await writeAudit(t, {
      action: "UPDATE",
      entityType: "RATE_BLOCK",
      entityId: block.id,
      actorId,
      nextState: { fulfilledWeightGrams: block.fulfilledWeightGrams, status: block.status },
      description: `Purchase booking ${block.blockNumber} delivered ${quantity.toFixed(4)} g. No purchase invoice was created.`,
    });
    return block;
  });
}
