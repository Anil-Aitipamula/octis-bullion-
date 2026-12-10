import Decimal from "decimal.js";
import type { Transaction } from "sequelize";
import { sequelize } from "@/backend/db";
import { OperationalRecord } from "@/backend/db/models/OperationalRecord";
import { nextEventOrder } from "@/shared/domain/event-order";

/** Postgres stores camelCase columns quoted; MySQL does not need quotes. */
function isPg() {
  return sequelize.getDialect() === "postgres";
}

export async function reverseOrderFulfilmentsForSale(t: Transaction, saleId: string, actorId: string) {
  if (isPg()) {
    const [tables] = await sequelize.query(
      `SELECT 1 AS ok FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'operational_link'`,
      { transaction: t },
    );
    if ((tables as unknown[]).length === 0) return;
  }
  const [links] = await sequelize.query(
    isPg()
      ? `SELECT id, "recordId", weight FROM operational_link WHERE "saleId" = :saleId AND status = 'ACTIVE'`
      : `SELECT id, recordId, weight FROM operational_link WHERE saleId = :saleId AND status = 'ACTIVE'`,
    { replacements: { saleId }, transaction: t },
  );
  for (const link of links as Array<{ id: string; recordId: string; weight: string }>) {
    const row = await OperationalRecord.findByPk(link.recordId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row) continue;
    const previous = row.status;
    const next = Decimal.max(new Decimal(row.fulfilledWeight || 0).minus(link.weight), 0);
    row.fulfilledWeight = next.toFixed(4);
    row.status = next.isZero() ? "OPEN" : "PARTIAL";
    await row.save({ transaction: t });
    await sequelize.query(`UPDATE operational_link SET status = 'REVERSED' WHERE id = :id`, {
      replacements: { id: link.id },
      transaction: t,
    });
    await sequelize.query(
      isPg()
        ? `INSERT INTO operational_event (id, "recordId", action, "previousStatus", "newStatus", detail, "saleId", weight, "actorId", "sortKey", "createdAt")
           VALUES (:id, :recordId, 'FULFIL_REVERSE', :previousStatus, :newStatus, 'Sale cancelled', :saleId, :weight, :actorId, :sortKey, :createdAt)`
        : `INSERT INTO operational_event (id, recordId, action, previousStatus, newStatus, detail, saleId, weight, actorId, sortKey, createdAt)
           VALUES (:id, :recordId, 'FULFIL_REVERSE', :previousStatus, :newStatus, 'Sale cancelled', :saleId, :weight, :actorId, :sortKey, :createdAt)`,
      {
        replacements: {
          id: crypto.randomUUID(),
          recordId: row.id,
          previousStatus: previous,
          newStatus: row.status,
          saleId,
          weight: link.weight,
          actorId,
          sortKey: nextEventOrder(),
          createdAt: new Date(),
        },
        transaction: t,
      },
    );
  }
}
