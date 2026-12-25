import { Op } from "sequelize";
import { ExchangeEntry, Purchase, Sale, SaleItem } from "@/backend/db";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { shopDayEnd, shopDayStart } from "@/shared/utils/dates";

function postedWithinDates(from?: string, to?: string) {
  return {
    status: "POSTED" as const,
    ...(from || to ? {
      date: {
        ...(from ? { [Op.gte]: shopDayStart(from) } : {}),
        ...(to ? { [Op.lte]: shopDayEnd(to) } : {}),
      },
    } : {}),
  };
}

export async function getRepeatCustomers(dateFrom?: string, dateTo?: string) {
  await ensurePartyCreditSchema();
  const where = postedWithinDates(dateFrom, dateTo);
  const [sales, purchases, exchanges] = await Promise.all([
    Sale.findAll({ where, raw: true }),
    Purchase.findAll({ where, raw: true }),
    ExchangeEntry.findAll({ where, raw: true }),
  ]);
  const rows = [
    ...sales.map((row) => ({ ...row, name: row.buyerName, kind: "sales" as const })),
    ...purchases.map((row) => ({ ...row, name: row.supplierName, kind: "purchases" as const })),
    ...exchanges.map((row) => ({ ...row, name: row.partyName, kind: "exchanges" as const })),
  ];
  const byParty = new Map<string, {
    party: string;
    first: Date;
    last: Date;
    sales: number;
    purchases: number;
    exchanges: number;
  }>();
  for (const row of rows) {
    const id = row.counterpartyId || (row.kind === "exchanges" ? row.name : null);
    if (!id) continue;
    const date = new Date(row.date);
    const activity = byParty.get(id) || {
      party: row.name || "Party", first: date, last: date, sales: 0, purchases: 0, exchanges: 0,
    };
    if (date < activity.first) activity.first = date;
    if (date > activity.last) activity.last = date;
    activity[row.kind] += 1;
    byParty.set(id, activity);
  }
  return [...byParty.values()]
    .map((activity) => ({ ...activity, total: activity.sales + activity.purchases + activity.exchanges }))
    .sort((left, right) => right.total - left.total);
}

export async function getMakingHistory(dateFrom?: string, dateTo?: string) {
  await ensurePartyCreditSchema();
  return SaleItem.findAll({
    include: [{
      model: Sale,
      as: "sale",
      where: postedWithinDates(dateFrom, dateTo),
      attributes: ["invoiceNumber", "date", "buyerName"],
    }],
    order: [[{ model: Sale, as: "sale" }, "date", "DESC"]],
  });
}
