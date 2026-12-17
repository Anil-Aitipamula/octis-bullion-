/**
 * Exchange Report — legacy Gold Shop “EXCHANGE REPORT” layout with OCTIS fields.
 *
 * Legacy → OCTIS:
 *   Weight → Gross wt.
 *   Tounch → Purity %
 *   Fine Wt. → Fine wt. (gross × purity ÷ 100)
 *   AT → Actual purity %
 *   Fine Wt. (2nd) → Actual fine wt. (stored fine, else gross × actual ÷ 100)
 *
 * One row per posted exchange item. Opening = prior-period item totals.
 */

import Decimal from "decimal.js";
import { Op } from "sequelize";
import { ExchangeEntry, ExchangeItem, Metal } from "@/backend/db";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { lineMetrics } from "@/shared/assay/line-metrics";
import { shopCalendarDay, shopDayEnd, shopDayStart } from "@/shared/utils/dates";

export type ExchangeReportLine = {
  id: string;
  kind: "opening" | "line";
  sr: number | null;
  date: string;
  partyName: string;
  voucherNumber: string;
  exchangeId: string;
  itemName: string;
  mode: string;
  grossWeight: string;
  purity: string;
  fineByPurity: string;
  actualPurity: string;
  actualFine: string;
  href: string;
};

export type ExchangeReportTotals = {
  grossWeight: string;
  fineByPurity: string;
  actualFine: string;
  lineCount: number;
};

export type ExchangeReportResult = {
  dateFrom: string | null;
  dateTo: string | null;
  metalId: string | null;
  metalName: string | null;
  metals: Array<{ id: string; name: string; code: string }>;
  opening: ExchangeReportLine;
  rows: ExchangeReportLine[];
  totals: ExchangeReportTotals;
};

function dayStart(iso: string) {
  return shopDayStart(iso);
}

function dayEnd(iso: string) {
  return shopDayEnd(iso);
}

function isoDate(value: Date | string) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return shopCalendarDay(parsed);
}

type ItemPlain = {
  id: string;
  itemName?: string | null;
  metalId?: string | null;
  grossWeight: string | number;
  touch?: string | number | null;
  actualTouch?: string | number | null;
  fineWeight?: string | number | null;
};

type EntryPlain = {
  id: string;
  date: Date | string;
  voucherNumber: string;
  partyName: string;
  mode: string;
  metalId: string;
  status: string;
  metal?: { id: string; name: string; code: string } | null;
  items?: ItemPlain[];
};

export async function getExchangeReport(filters: {
  dateFrom?: string | null;
  dateTo?: string | null;
  metalId?: string | null;
  search?: string | null;
}): Promise<ExchangeReportResult> {
  await Promise.all([ensureExchangeSchema(), ensurePartyCreditSchema()]);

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

  const metalId = filters.metalId?.trim() || null;
  const metalName = metalId
    ? metals.find((m) => m.id === metalId)?.name || null
    : null;

  const where: Record<string, unknown> = { status: "POSTED" };
  if (metalId) where.metalId = metalId;

  const dateWhere: Record<symbol, unknown> = {};
  if (filters.dateFrom) dateWhere[Op.gte] = dayStart(filters.dateFrom);
  if (filters.dateTo) dateWhere[Op.lte] = dayEnd(filters.dateTo);
  if (filters.dateFrom || filters.dateTo) where.date = dateWhere;

  const entries = (await ExchangeEntry.findAll({
    where,
    include: [
      { model: Metal, as: "metal", attributes: ["id", "name", "code"] },
      { model: ExchangeItem, as: "items" },
    ],
    order: [
      ["date", "ASC"],
      ["createdAt", "ASC"],
      ["voucherNumber", "ASC"],
    ],
  })).map((row) => row.get({ plain: true }) as EntryPlain);

  const query = filters.search?.trim().toLowerCase() || "";

  let openingGross = new Decimal(0);
  let openingFineByPurity = new Decimal(0);
  let openingActualFine = new Decimal(0);

  if (filters.dateFrom) {
    const priorWhere: Record<string, unknown> = {
      status: "POSTED",
      date: { [Op.lt]: dayStart(filters.dateFrom) },
    };
    if (metalId) priorWhere.metalId = metalId;
    const prior = (await ExchangeEntry.findAll({
      where: priorWhere,
      include: [{ model: ExchangeItem, as: "items" }],
    })).map((row) => row.get({ plain: true }) as EntryPlain);

    for (const entry of prior) {
      for (const item of entry.items || []) {
        if (metalId && item.metalId && item.metalId !== metalId && entry.metalId !== metalId) {
          continue;
        }
        const m = lineMetrics(item);
        openingGross = openingGross.plus(m.gross);
        openingFineByPurity = openingFineByPurity.plus(m.fineByPurity);
        openingActualFine = openingActualFine.plus(m.actualFine);
      }
    }
  }

  const opening: ExchangeReportLine = {
    id: "opening",
    kind: "opening",
    sr: null,
    date: filters.dateFrom || "",
    partyName: "OPENING BALANCE",
    voucherNumber: "",
    exchangeId: "",
    itemName: "",
    mode: "",
    grossWeight: openingGross.toFixed(4),
    purity: "",
    fineByPurity: openingFineByPurity.toFixed(4),
    actualPurity: "",
    actualFine: openingActualFine.toFixed(4),
    href: "/exchanges",
  };

  const rows: ExchangeReportLine[] = [];
  let totalGross = new Decimal(0);
  let totalFineByPurity = new Decimal(0);
  let totalActualFine = new Decimal(0);
  let sr = 0;

  for (const entry of entries) {
    const party = entry.partyName || "—";
    if (
      query &&
      !party.toLowerCase().includes(query) &&
      !entry.voucherNumber.toLowerCase().includes(query)
    ) {
      continue;
    }

    const items = (entry.items || [])
      .slice()
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));

    if (items.length === 0) continue;

    for (const item of items) {
      if (metalId) {
        const itemMetal = item.metalId || entry.metalId;
        if (itemMetal !== metalId) continue;
      }
      const m = lineMetrics(item);
      sr += 1;
      totalGross = totalGross.plus(m.gross);
      totalFineByPurity = totalFineByPurity.plus(m.fineByPurity);
      totalActualFine = totalActualFine.plus(m.actualFine);
      rows.push({
        id: item.id,
        kind: "line",
        sr,
        date: isoDate(entry.date),
        partyName: party,
        voucherNumber: entry.voucherNumber,
        exchangeId: entry.id,
        itemName: item.itemName || "",
        mode: entry.mode,
        grossWeight: m.gross.toFixed(4),
        purity: m.purity ? m.purity.toFixed(2) : "",
        fineByPurity: m.fineByPurity.toFixed(4),
        actualPurity: m.actualPurity ? m.actualPurity.toFixed(2) : "",
        actualFine: m.actualFine.toFixed(4),
        href: "/exchanges",
      });
    }
  }

  return {
    dateFrom: filters.dateFrom || null,
    dateTo: filters.dateTo || null,
    metalId,
    metalName,
    metals,
    opening,
    rows,
    totals: {
      grossWeight: totalGross.toFixed(4),
      fineByPurity: totalFineByPurity.toFixed(4),
      actualFine: totalActualFine.toFixed(4),
      lineCount: rows.length,
    },
  };
}
