import Decimal from "decimal.js";
import { StockAdjustment, StockClosing, runTransaction } from "@/backend/db";
import { sequelize } from "@/backend/db/sequelize";
import { getCurrentStock, UnauthorizedError } from "./stock-service";
import { createAdjustment } from "./adjustment-service";
import type { Role } from "@/backend/db/types";

async function ensureStockClosingSchema() {
  if (sequelize.getDialect() === "postgres") return;
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS stock_closing (
      id VARCHAR(191) NOT NULL PRIMARY KEY,
      closingDate DATE NOT NULL,
      metalId VARCHAR(191) NOT NULL,
      purityId VARCHAR(191) NOT NULL,
      expectedWeight DECIMAL(14,4) NOT NULL,
      physicalWeight DECIMAL(14,4) NOT NULL,
      differenceWeight DECIMAL(14,4) NOT NULL,
      notes TEXT NULL,
      adjustmentId VARCHAR(191) NULL,
      createdById VARCHAR(191) NOT NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL
    )
  `);
  const [rows] = await sequelize.query(`SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = DATABASE() AND LOWER(table_name)='stock_closing' AND LOWER(column_name)='adjustmentid'`);
  if ((rows as unknown[]).length > 0) return;
  await sequelize.query(`ALTER TABLE stock_closing ADD COLUMN adjustmentId VARCHAR(191) NULL`);
}

export async function recordStockClosing(actorId:string,input:{closingDate:string;metalId:string;purityId:string;physicalWeight:string;notes?:string}){
  await ensureStockClosingSchema();
  const expected=await getCurrentStock(input.metalId,input.purityId);const physical=new Decimal(input.physicalWeight);if(physical.lt(0))throw new Error("Physical weight cannot be negative");return runTransaction(t=>StockClosing.create({closingDate:new Date(input.closingDate),metalId:input.metalId,purityId:input.purityId,expectedWeight:expected.toFixed(4),physicalWeight:physical.toFixed(4),differenceWeight:physical.minus(expected).toFixed(4),notes:input.notes||null,createdById:actorId},{transaction:t}));
}
export async function listStockClosings(){await ensureStockClosingSchema();return StockClosing.findAll({order:[["closingDate","DESC"],["createdAt","DESC"]]});}

export async function postStockClosingAdjustment(actorId: string, actorRole: Role, closingId: string) {
  if (actorRole !== "ADMIN") throw new UnauthorizedError("post a stock closing adjustment");
  await ensureStockClosingSchema();
  const closing = await StockClosing.findByPk(closingId);
  if (!closing) throw new Error("Stock closing not found");
  const reason = `Stock closing difference ${closing.id}`;
  const existing = await StockAdjustment.findOne({ where: { reason, status: "POSTED" } });
  if (closing.adjustmentId || existing) {
    if (existing && !closing.adjustmentId) {
      closing.adjustmentId = existing.id;
      await closing.save();
    }
    throw new Error("This difference is already posted as an adjustment.");
  }
  const difference = new Decimal(closing.differenceWeight);
  if (difference.isZero()) throw new Error("There is no difference to post.");
  const adjustment = await createAdjustment(actorId, actorRole, {
    date: new Date(closing.closingDate),
    metalId: closing.metalId,
    purityId: closing.purityId,
    direction: difference.greaterThan(0) ? "INCREASE" : "DECREASE",
    weightGrams: difference.abs().toFixed(4),
    reason,
    notes: closing.notes || undefined,
  });
  closing.adjustmentId = adjustment.id;
  await closing.save();
  return closing;
}
