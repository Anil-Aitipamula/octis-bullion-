/**
 * Refine Master — lot-based unrefined Exchange pool + Draft / Save & Post.
 *
 * Out Fine = Σ(gross × Touch ÷ 100). A.Fine = Σ fineWeight (assay / lot fine).
 * Touch / A.Touch are weighted: (Σ fine / Σ gross) × 100.
 * Post: REFINE_OUT deducts only **stock-backed** fine by source purity;
 * REFINE_IN adds In Fine only. Equal same-purity EXCHANGE receipts are not
 * vault-backed (issue already netted them), so they do not require REFINE_OUT.
 * Profit grams are report-only and are never posted to stock.
 */

import Decimal from "decimal.js";
import { Op, Transaction, type WhereOptions } from "sequelize";
import {
  RefineEntry,
  RefinePLTransfer,
  RefineSource,
  Metal,
  Purity,
  Counterparty,
  ExchangeEntry,
  ExchangeItem,
  StockMovement,
  runTransaction,
} from "@/backend/db";
import { ensureRefineSchema } from "@/backend/db/ensure-refine";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { writeAudit } from "./audit-service";
import { syncSavedItemNames } from "./item-name-service";
import { assertMetalActive, assertPurityActive } from "./master-service";
import { assertSufficientStock, UnauthorizedError } from "./stock-service";
import { lineMetrics, poolTotalsFromItems } from "@/shared/assay/line-metrics";
import { shopDayEnd, shopDayStart } from "@/shared/utils/dates";
import { findPurityRow, type PurityRow } from "@/shared/purity/match";
import type { Role } from "@/backend/db/types";

export interface SaveRefineInput {
  id?: string;
  voucherNumber: string;
  date: Date;
  metalId: string;
  inputMetalId?: string;
  outputMetalId?: string;
  inputPurityId?: string;
  outputPurityId?: string;
  counterpartyId?: string;
  partyName: string;
  contactNumber?: string;
  itemCode?: string;
  itemName?: string;
  outWeight: string;
  outFine: string;
  touch: string;
  inFine: string;
  actualTouch?: string;
  actualFine?: string;
  loss?: string;
  inputWeight?: string;
  refiningCharge?: string;
  reference?: string;
  notes?: string;
  /** Posted exchange_item ids to consume (available unrefined lot). */
  sourceExchangeItemIds?: string[];
}

export interface CreateRefinePLTransferInput {
  refineId: string;
  transferDate: Date;
  amount: string;
  destinationAccount: string;
  reference?: string;
  notes?: string;
}

export type UnrefinedPoolResult = {
  metalId: string;
  metalCode: string;
  metalName: string;
  itemCode: string;
  itemName: string;
  outWeight: string;
  outFine: string;
  actualFine: string;
  touch: string;
  actualTouch: string;
  sourceExchangeItemIds: string[];
  sources: Array<{
    exchangeItemId: string;
    exchangeId: string;
    voucherNumber: string;
    metalId: string;
    purityId: string;
    grossWeight: string;
    outFine: string;
    actualFine: string;
    touch: string;
    actualTouch: string;
  }>;
};

function requiredDecimal(value: string, scale: number, label: string) {
  const parsed = new Decimal(value);
  if (parsed.isNegative()) throw new Error(`${label} cannot be negative.`);
  return parsed.toDecimalPlaces(scale).toFixed(scale);
}

function optionalDecimal(value: string | undefined, scale: number, label: string) {
  if (value == null || value.trim() === "") return null;
  return requiredDecimal(value, scale, label);
}

const include = [
  { model: Metal, as: "metal", attributes: ["id", "name", "code"] },
  { model: Counterparty, as: "counterparty", attributes: ["id", "name", "phone"] },
  { model: RefinePLTransfer, as: "plTransfers" },
  { model: RefineSource, as: "sources" },
];

async function reload(id: string, t?: Transaction) {
  const row = await RefineEntry.findByPk(id, { include, transaction: t });
  return row!.get({ plain: true });
}

async function consumedExchangeItemIds(excludeRefineId?: string, t?: Transaction) {
  await ensureRefineSchema();
  const sources = await RefineSource.findAll({
    attributes: ["exchangeItemId", "refineId"],
    include: [
      {
        model: RefineEntry,
        as: "refine",
        attributes: ["id", "status"],
        where: { status: { [Op.in]: ["DRAFT", "POSTED"] } },
        required: true,
      },
    ],
    transaction: t,
  });
  const ids = new Set<string>();
  for (const source of sources) {
    if (excludeRefineId && source.refineId === excludeRefineId) continue;
    ids.add(source.exchangeItemId);
  }
  return ids;
}

function defaultRefinedPurityId(purities: PurityRow[], metalCode?: string | null) {
  const want = String(metalCode || "").toUpperCase() === "SILVER" ? "999" : "24K";
  return findPurityRow(purities, want, metalCode)?.id || purities.find((row) => row.isActive !== false)?.id || "";
}

export async function getAvailableUnrefinedStock(
  metalId: string,
  options?: { excludeRefineId?: string; transaction?: Transaction },
): Promise<UnrefinedPoolResult> {
  await ensureExchangeSchema();
  await ensureRefineSchema();
  await ensurePartyCreditSchema();

  const metal = await Metal.findByPk(metalId, {
    include: [{ model: Purity, as: "purities" }],
    transaction: options?.transaction,
  });
  if (!metal) throw new Error("Metal not found.");
  const plainMetal = metal.get({ plain: true }) as {
    id: string;
    code: string;
    name: string;
    purities?: Array<{ id: string; label: string }>;
  };

  const consumed = await consumedExchangeItemIds(options?.excludeRefineId, options?.transaction);

  const entries = await ExchangeEntry.findAll({
    where: {
      status: "POSTED",
      [Op.or]: [{ deliveryDone: true }, { deliveryDone: null }],
      metalId,
      mode: { [Op.in]: ["PURCHASE", "EXCHANGE"] },
    },
    include: [{ model: ExchangeItem, as: "items" }],
    order: [["date", "ASC"], ["createdAt", "ASC"]],
    transaction: options?.transaction,
  });

  const sources: UnrefinedPoolResult["sources"] = [];
  for (const entry of entries) {
    const e = entry.get({ plain: true }) as {
      id: string;
      voucherNumber: string;
      metalId: string;
      purityId?: string | null;
      items?: Array<{
        id: string;
        metalId?: string | null;
        purityId?: string | null;
        grossWeight: string | number;
        touch?: string | number | null;
        actualTouch?: string | number | null;
        fineWeight?: string | number | null;
      }>;
    };
    for (const item of e.items || []) {
      if (consumed.has(item.id)) continue;
      const itemMetalId = item.metalId || e.metalId;
      if (itemMetalId !== metalId) continue;
      const purityId = item.purityId || e.purityId;
      if (!purityId) continue;
      const m = lineMetrics(item);
      if (m.gross.lte(0) && m.actualFine.lte(0)) continue;
      sources.push({
        exchangeItemId: item.id,
        exchangeId: e.id,
        voucherNumber: e.voucherNumber,
        metalId: itemMetalId,
        purityId,
        grossWeight: m.gross.toFixed(4),
        outFine: m.fineByPurity.toFixed(4),
        actualFine: m.actualFine.toFixed(4),
        touch: m.purity ? m.purity.toFixed(4) : "",
        actualTouch: m.actualPurity ? m.actualPurity.toFixed(4) : "",
      });
    }
  }

  const totals = poolTotalsFromItems(
    sources.map((s) => ({
      grossWeight: s.grossWeight,
      touch: s.touch,
      actualTouch: s.actualTouch,
      fineWeight: s.actualFine,
    })),
  );

  const code = plainMetal.code?.toUpperCase() === "SILVER" ? "RAW-SILVER" : "RAW-GOLD";
  const name =
    plainMetal.code?.toUpperCase() === "SILVER" ? "Unrefined silver" : "Unrefined gold";

  return {
    metalId: plainMetal.id,
    metalCode: plainMetal.code,
    metalName: plainMetal.name,
    itemCode: code,
    itemName: name,
    outWeight: totals.outWeight.toFixed(4),
    outFine: totals.outFine.toFixed(4),
    actualFine: totals.actualFine.toFixed(4),
    touch: totals.touch.toFixed(4),
    actualTouch: totals.actualTouch.toFixed(4),
    sourceExchangeItemIds: sources.map((s) => s.exchangeItemId),
    sources,
  };
}

export async function listRefines(filters?: { dateFrom?: string; dateTo?: string; search?: string }) {
  await ensureRefineSchema();
  const and: WhereOptions[] = [];
  if (filters?.dateFrom || filters?.dateTo) {
    and.push({
      date: {
        ...(filters.dateFrom ? { [Op.gte]: shopDayStart(filters.dateFrom) } : {}),
        ...(filters.dateTo ? { [Op.lte]: shopDayEnd(filters.dateTo) } : {}),
      },
    });
  }
  const query = filters?.search?.trim();
  if (query) {
    const like = `%${query}%`;
    and.push({
      [Op.or]: [
        { voucherNumber: { [Op.like]: like } },
        { partyName: { [Op.like]: like } },
        { contactNumber: { [Op.like]: like } },
        { itemCode: { [Op.like]: like } },
        { itemName: { [Op.like]: like } },
      ],
    });
  }
  const rows = await RefineEntry.findAll({
    where: and.length > 0 ? { [Op.and]: and } : undefined,
    include,
    order: [["date", "DESC"], ["createdAt", "DESC"]],
  });
  return rows.map((row) => row.get({ plain: true }));
}

async function resolveSources(
  t: Transaction,
  metalId: string,
  sourceExchangeItemIds: string[] | undefined,
  excludeRefineId?: string,
) {
  const pool = await getAvailableUnrefinedStock(metalId, { excludeRefineId, transaction: t });
  const wanted = new Set(
    (sourceExchangeItemIds && sourceExchangeItemIds.length > 0
      ? sourceExchangeItemIds
      : pool.sourceExchangeItemIds),
  );
  const selected = pool.sources.filter((s) => wanted.has(s.exchangeItemId));
  if (selected.length === 0) {
    throw new Error("No available unrefined Exchange stock for this metal.");
  }
  if (selected.length !== wanted.size) {
    throw new Error("Some selected Exchange lots are no longer available.");
  }
  const exchangeIds = [...new Set(selected.map((source) => source.exchangeId))];
  const exchanges = await ExchangeEntry.findAll({
    where: { id: exchangeIds },
    order: [["id", "ASC"]],
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  const itemCount = await ExchangeItem.count({
    where: { id: selected.map((source) => source.exchangeItemId) },
    transaction: t,
  });
  if (exchanges.length !== exchangeIds.length ||
      exchanges.some((exchange) => exchange.status !== "POSTED" || exchange.deliveryDone === false) ||
      itemCount !== selected.length) {
    throw new Error("Some selected Exchange lots have changed. Reload the available lots.");
  }
  // Re-check not consumed by another draft/posted refine
  const consumed = await consumedExchangeItemIds(excludeRefineId, t);
  for (const s of selected) {
    if (consumed.has(s.exchangeItemId)) {
      throw new Error(`Exchange item already reserved or refined: ${s.voucherNumber}`);
    }
  }
  return selected;
}

async function replaceSources(
  t: Transaction,
  refineId: string,
  sources: Awaited<ReturnType<typeof resolveSources>>,
) {
  await RefineSource.destroy({ where: { refineId }, transaction: t });
  await RefineSource.bulkCreate(
    sources.map((s) => ({
      refineId,
      exchangeItemId: s.exchangeItemId,
      exchangeId: s.exchangeId,
      metalId: s.metalId,
      purityId: s.purityId,
      grossWeight: s.grossWeight,
      outFine: s.outFine,
      actualFine: s.actualFine,
      touch: s.touch || null,
      actualTouch: s.actualTouch || null,
    })),
    { transaction: t },
  );
}

function entryValues(input: SaveRefineInput) {
  return {
    voucherNumber: input.voucherNumber.trim(),
    date: input.date,
    metalId: input.metalId,
    inputMetalId: input.inputMetalId || null,
    outputMetalId: input.outputMetalId || null,
    inputPurityId: input.inputPurityId || null,
    outputPurityId: input.outputPurityId || null,
    counterpartyId: input.counterpartyId || null,
    partyName: input.partyName.trim(),
    contactNumber: input.contactNumber?.trim() || null,
    itemCode: input.itemCode?.trim() || null,
    itemName: input.itemName?.trim() || null,
    outWeight: requiredDecimal(input.outWeight, 4, "Out weight"),
    outFine: requiredDecimal(input.outFine, 4, "Out fine"),
    touch: requiredDecimal(input.touch, 4, "Touch"),
    inFine: requiredDecimal(input.inFine, 4, "In fine"),
    actualTouch: optionalDecimal(input.actualTouch, 4, "Actual touch"),
    actualFine: optionalDecimal(input.actualFine, 4, "Actual fine"),
    loss: optionalDecimal(input.loss, 4, "Loss"),
    inputWeight: optionalDecimal(input.inputWeight, 4, "Input weight"),
    refiningCharge: optionalDecimal(input.refiningCharge, 2, "Refining charge"),
    reference: input.reference?.trim() || null,
    notes: input.notes?.trim() || null,
  };
}

/** Save a draft or atomically correct a posted refine. */
export async function saveRefine(actorId: string, actorRole: Role, input: SaveRefineInput) {
  await ensureRefineSchema();
  await ensureExchangeSchema();
  await ensurePartyCreditSchema();
  const saved = await runTransaction(async (t) => {
    const entry = await saveRefineInTransaction(t, actorId, actorRole, input);
    return reload(entry.id, t);
  }, Transaction.ISOLATION_LEVELS.READ_COMMITTED);
  await syncSavedItemNames([input.itemName], actorId);
  return saved;
}

async function saveRefineInTransaction(
  t: Transaction,
  actorId: string,
  actorRole: Role,
  input: SaveRefineInput,
  postDraft = false,
) {
  const existing = input.id ? await lockRefine(t, input.id) : null;
  if (existing?.status === "CANCELLED") throw new Error("Cannot edit a cancelled refine.");
  const wasPosted = existing?.status === "POSTED";
  if (wasPosted && actorRole !== "ADMIN") throw new UnauthorizedError("edit a posted refine");

  await assertMetalActive(t, input.metalId);
  if (input.inputMetalId) await assertMetalActive(t, input.inputMetalId);
  if (input.outputMetalId) await assertMetalActive(t, input.outputMetalId);
  if (input.inputPurityId) {
    await assertPurityActive(t, input.inputPurityId, input.inputMetalId || input.metalId);
  }
  if (input.outputPurityId) {
    await assertPurityActive(t, input.outputPurityId, input.outputMetalId || input.metalId);
  }

  const sources = await resolveSources(
    t,
    input.metalId,
    input.sourceExchangeItemIds,
    input.id,
  );
  const values = entryValues(input);

  const before = existing ? { ...existing.get({ plain: true }) } : undefined;
  let stockReposted = false;
  if (existing && wasPosted) {
    const oldSources = await RefineSource.findAll({
      where: { refineId: existing.id },
      attributes: ["exchangeItemId"],
      transaction: t,
    });
    const nextSourceIds = new Set(sources.map((source) => source.exchangeItemId));
    stockReposted = oldSources.length !== nextSourceIds.size ||
      oldSources.some((source) => !nextSourceIds.has(source.exchangeItemId)) ||
      (existing.outputMetalId || existing.metalId) !== (values.outputMetalId || values.metalId) ||
      existing.outputPurityId !== values.outputPurityId ||
      !new Decimal(existing.inFine).eq(values.inFine);
    if (stockReposted) await reverseRefineStock(t, existing, actorId, "Edit");
  }
  const entry = existing
    ? await existing.update(values, { transaction: t })
    : await RefineEntry.create(
        { ...values, status: "DRAFT", createdById: actorId },
        { transaction: t },
      );
  await replaceSources(t, entry.id, sources);
  await writeAudit(t, {
    action: existing ? "UPDATE" : "CREATE",
    entityType: "Refine",
    entityId: entry.id,
    actorId,
    metalId: entry.metalId,
    prevState: before,
    nextState: { ...entry.get({ plain: true }), stockReposted },
    description: `Refine ${entry.voucherNumber} ${existing ? "updated" : "saved"}`,
  });
  if (stockReposted || (postDraft && !wasPosted)) await writeRefineStock(t, entry, actorId);
  return entry;
}

/**
 * How much of each source lot still sits in the vault.
 * PURCHASE lines are fully backed. EXCHANGE lines are backed only by net
 * receipt remaining after that voucher's issue in the same purity.
 */
async function stockBackedFineByExchangeItemId(
  sources: Array<{
    exchangeId: string;
    exchangeItemId: string;
    actualFine: string | number;
  }>,
  t: Transaction,
): Promise<Map<string, Decimal>> {
  const result = new Map<string, Decimal>();
  const byExchange = new Map<string, typeof sources>();
  for (const source of sources) {
    result.set(source.exchangeItemId, new Decimal(0));
    const list = byExchange.get(source.exchangeId) || [];
    list.push(source);
    byExchange.set(source.exchangeId, list);
  }

  for (const [exchangeId, exchangeSources] of byExchange) {
    const entry = await ExchangeEntry.findByPk(exchangeId, {
      include: [{ model: ExchangeItem, as: "items" }],
      transaction: t,
    });
    if (!entry) continue;

    const plain = entry.get({ plain: true }) as {
      mode: string;
      purityId?: string | null;
      targetFineWeight?: string | number | null;
      items?: Array<{
        id: string;
        lineNumber?: number;
        metalId?: string | null;
        purityId?: string | null;
        fineWeight?: string | number | null;
      }>;
    };

    if (plain.mode === "PURCHASE") {
      for (const source of exchangeSources) {
        result.set(source.exchangeItemId, new Decimal(source.actualFine.toString()));
      }
      continue;
    }

    if (plain.mode !== "EXCHANGE") {
      continue;
    }

    const items = [...(plain.items || [])].sort(
      (a, b) => (a.lineNumber || 0) - (b.lineNumber || 0),
    );
    const receiptByPurity = new Map<string, Decimal>();
    for (const item of items) {
      const purityId = item.purityId || plain.purityId;
      if (!purityId || item.fineWeight == null || String(item.fineWeight).trim() === "") continue;
      const fine = new Decimal(item.fineWeight.toString());
      receiptByPurity.set(purityId, (receiptByPurity.get(purityId) || new Decimal(0)).plus(fine));
    }

    let issueFine = new Decimal(0);
    if (plain.targetFineWeight != null && String(plain.targetFineWeight).trim() !== "") {
      issueFine = new Decimal(plain.targetFineWeight.toString());
    } else {
      for (const weight of receiptByPurity.values()) issueFine = issueFine.plus(weight);
    }

    const capacity = new Map<string, Decimal>();
    for (const [purityId, receipt] of receiptByPurity) {
      const samePurityIssue =
        plain.purityId && purityId === plain.purityId ? issueFine : new Decimal(0);
      capacity.set(purityId, Decimal.max(receipt.minus(samePurityIssue), new Decimal(0)));
    }

    const remaining = new Map(capacity);
    const itemBacked = new Map<string, Decimal>();
    for (const item of items) {
      const purityId = item.purityId || plain.purityId;
      if (!purityId || item.fineWeight == null || String(item.fineWeight).trim() === "") {
        itemBacked.set(item.id, new Decimal(0));
        continue;
      }
      const fine = new Decimal(item.fineWeight.toString());
      const cap = remaining.get(purityId) || new Decimal(0);
      const take = Decimal.min(fine, cap);
      itemBacked.set(item.id, take);
      remaining.set(purityId, cap.minus(take));
    }

    for (const source of exchangeSources) {
      result.set(source.exchangeItemId, itemBacked.get(source.exchangeItemId) || new Decimal(0));
    }
  }

  return result;
}

/** Save draft then post, or post an existing draft. Moves vault stock. */
export async function saveAndPostRefine(
  actorId: string,
  actorRole: Role,
  input: SaveRefineInput,
) {
  await ensureRefineSchema();
  await ensureExchangeSchema();
  await ensurePartyCreditSchema();
  const saved = await runTransaction(async (t) => {
    const entry = await saveRefineInTransaction(t, actorId, actorRole, input, true);
    return reload(entry.id, t);
  }, Transaction.ISOLATION_LEVELS.READ_COMMITTED);
  await syncSavedItemNames([input.itemName], actorId);
  return saved;
}

async function lockRefine(t: Transaction, refineId: string) {
  const entry = await RefineEntry.findByPk(refineId, { transaction: t, lock: t.LOCK.UPDATE });
  if (!entry) throw new Error("Refine not found.");
  return entry;
}

export async function postRefine(actorId: string, _actorRole: Role, refineId: string) {
  await ensureRefineSchema();
  await ensureExchangeSchema();
  return runTransaction(async (t) => {
    const entry = await lockRefine(t, refineId);
    if (entry.status !== "DRAFT") throw new Error(`Refine is ${entry.status} and cannot be posted.`);
    await writeRefineStock(t, entry, actorId);
    return reload(entry.id, t);
  }, Transaction.ISOLATION_LEVELS.READ_COMMITTED);
}

async function writeRefineStock(t: Transaction, entry: RefineEntry, actorId: string) {
  const wasDraft = entry.status === "DRAFT";
  const sources = await RefineSource.findAll({ where: { refineId: entry.id }, transaction: t });
  if (sources.length === 0) throw new Error("Refine has no source lots to consume.");

  const backedByItem = await stockBackedFineByExchangeItemId(sources, t);
  const outBuckets = new Map<string, Decimal>();
  for (const source of sources) {
    const fine = backedByItem.get(source.exchangeItemId) || new Decimal(0);
    if (fine.lte(0)) continue;
    const key = `${source.metalId}:${source.purityId}`;
    outBuckets.set(key, (outBuckets.get(key) || new Decimal(0)).plus(fine));
  }

  for (const [key, required] of outBuckets) {
    const [metalId, purityId] = key.split(":");
    await assertSufficientStock(t, metalId, purityId, required);
  }

  const metal = await Metal.findByPk(entry.metalId, {
    include: [{ model: Purity, as: "purities" }],
    transaction: t,
  });
  if (!metal) throw new Error("Metal not found.");
  const metalPlain = metal.get({ plain: true }) as {
    id: string;
    code: string;
    purities?: PurityRow[];
  };
  const outMetalId = entry.outputMetalId || entry.metalId;
  let outPurityId = entry.outputPurityId || "";
  if (!outPurityId) {
    outPurityId = defaultRefinedPurityId(metalPlain.purities || [], metalPlain.code);
  }
  if (!outPurityId) throw new Error("Select output purity for refined bullion stock.");
  await assertPurityActive(t, outPurityId, outMetalId);

  const inFine = new Decimal(entry.inFine.toString());
  if (inFine.lte(0)) throw new Error("In Fine must be positive to post.");

  for (const [key, weight] of outBuckets) {
    const [metalId, purityId] = key.split(":");
    await StockMovement.create(
      {
        metalId,
        purityId,
        movementType: "REFINE_OUT",
        weightGrams: weight.negated().toFixed(4),
        refineId: entry.id,
        createdById: actorId,
        reference: `Refine ${entry.voucherNumber} raw out`,
      },
      { transaction: t },
    );
  }

  await StockMovement.create(
    {
      metalId: outMetalId,
      purityId: outPurityId,
      movementType: "REFINE_IN",
      weightGrams: inFine.toFixed(4),
      refineId: entry.id,
      createdById: actorId,
      reference: `Refine ${entry.voucherNumber} recovered in`,
    },
    { transaction: t },
  );

  if (!entry.outputPurityId) {
    entry.outputPurityId = outPurityId;
  }
  if (!entry.outputMetalId) {
    entry.outputMetalId = outMetalId;
  }
  entry.status = "POSTED";
  await entry.save({ transaction: t });

  if (wasDraft) await writeAudit(t, {
    action: "POST",
    entityType: "Refine",
    entityId: entry.id,
    actorId,
    metalId: entry.metalId,
    purityId: outPurityId,
    prevState: { status: "DRAFT" },
    nextState: {
      status: "POSTED",
      inFine: inFine.toFixed(4),
      outFine: String(entry.outFine),
      actualFine: entry.actualFine != null ? String(entry.actualFine) : null,
    },
    description: `Refine posted: ${entry.voucherNumber}`,
  });
}

async function reverseRefineStock(
  t: Transaction,
  entry: RefineEntry,
  actorId: string,
  action: "Edit" | "Delete",
) {
  const rows = await StockMovement.findAll({
    where: { refineId: entry.id, movementType: ["REFINE_OUT", "REFINE_IN", "REFINE_OUT_CANCEL", "REFINE_IN_CANCEL"] },
    transaction: t,
  });
  const balances = new Map<string, {
    metalId: string;
    purityId: string;
    net: Decimal;
    movementType: "REFINE_OUT_CANCEL" | "REFINE_IN_CANCEL";
  }>();
  for (const row of rows) {
    const movementType = row.movementType.startsWith("REFINE_OUT") ? "REFINE_OUT_CANCEL" : "REFINE_IN_CANCEL";
    const key = [row.metalId, row.purityId, movementType].join("|");
    balances.set(key, {
      metalId: row.metalId,
      purityId: row.purityId,
      movementType,
      net: (balances.get(key)?.net || new Decimal(0)).plus(row.weightGrams),
    });
  }
  // Return raw stock first because both legs can use the same bucket.
  for (const direction of ["REFINE_OUT_CANCEL", "REFINE_IN_CANCEL"] as const) {
    for (const { metalId, purityId, net, movementType } of balances.values()) {
      if (direction !== movementType || net.isZero()) continue;
      if (net.gt(0)) await assertSufficientStock(t, metalId, purityId, net);
      await StockMovement.create({
        metalId,
        purityId,
        movementType,
        weightGrams: net.negated().toFixed(4),
        refineId: entry.id,
        createdById: actorId,
        reference: `${action} reverse refine ${entry.voucherNumber}`,
      }, { transaction: t });
    }
  }
}

export async function cancelRefine(
  actorId: string,
  actorRole: Role,
  refineId: string,
  reason: string,
) {
  if (!reason?.trim()) throw new Error("Cancellation reason is required.");
  await ensureRefineSchema();
  return runTransaction(async (t) => {
    const entry = await RefineEntry.findByPk(refineId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!entry) throw new Error("Refine not found.");
    if (entry.status === "CANCELLED") throw new Error("Refine is already cancelled.");
    if (entry.status === "POSTED" && actorRole !== "ADMIN") {
      throw new UnauthorizedError("cancel a posted refine");
    }
    if (entry.status === "POSTED") await reverseRefineStock(t, entry, actorId, "Delete");

    await RefineSource.destroy({ where: { refineId: entry.id }, transaction: t });
    entry.status = "CANCELLED";
    entry.cancelReason = reason.trim();
    entry.cancelledAt = new Date();
    await entry.save({ transaction: t });

    await writeAudit(t, {
      action: "CANCEL",
      entityType: "Refine",
      entityId: entry.id,
      actorId,
      metalId: entry.metalId,
      nextState: { status: "CANCELLED", reason: reason.trim() },
      description: `Refine cancelled: ${entry.voucherNumber}`,
    });
    return reload(entry.id, t);
  }, Transaction.ISOLATION_LEVELS.READ_COMMITTED);
}

/** Records a non-posting, manually approved P/L transfer instruction only. */
export async function createRefinePLTransfer(
  actorId: string,
  _actorRole: Role,
  input: CreateRefinePLTransferInput,
) {
  await ensureRefineSchema();
  const amount = requiredDecimal(input.amount, 2, "Approved P/L amount");
  if (new Decimal(amount).lte(0)) throw new Error("Approved P/L amount must be greater than zero.");
  if (!input.destinationAccount.trim()) throw new Error("Destination account is required.");
  return runTransaction(async (t) => {
    const refine = await RefineEntry.findByPk(input.refineId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!refine) throw new Error("Refine entry not found.");
    const active = await RefinePLTransfer.findOne({
      where: { refineId: refine.id, status: "PENDING_APPROVAL" },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (active) throw new Error("An active P/L transfer request already exists for this refine entry.");
    const transfer = await RefinePLTransfer.create(
      {
        refineId: refine.id,
        transferDate: input.transferDate,
        amount,
        destinationAccount: input.destinationAccount.trim(),
        status: "PENDING_APPROVAL",
        reference: input.reference?.trim() || null,
        notes: input.notes?.trim() || null,
        createdById: actorId,
      },
      { transaction: t },
    );
    await writeAudit(t, {
      action: "CREATE",
      entityType: "RefinePLTransfer",
      entityId: transfer.id,
      actorId,
      metalId: refine.metalId,
      nextState: {
        refineId: refine.id,
        amount,
        destinationAccount: transfer.destinationAccount,
        status: transfer.status,
      },
      description: `Non-posting P/L transfer request for refine ${refine.voucherNumber}`,
    });
    return transfer.get({ plain: true });
  });
}

export async function cancelRefinePLTransfer(
  actorId: string,
  actorRole: Role,
  transferId: string,
  reason: string,
) {
  if (actorRole !== "ADMIN") throw new UnauthorizedError("cancel refine P/L transfer");
  if (!reason?.trim()) throw new Error("Cancellation reason is required.");
  await ensureRefineSchema();
  return runTransaction(async (t) => {
    const transfer = await RefinePLTransfer.findByPk(transferId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!transfer) throw new Error("P/L transfer request not found.");
    if (transfer.status !== "PENDING_APPROVAL") {
      throw new Error("Only a pending P/L transfer request can be cancelled.");
    }
    transfer.status = "CANCELLED";
    transfer.cancelReason = reason.trim();
    transfer.cancelledAt = new Date();
    await transfer.save({ transaction: t });
    await writeAudit(t, {
      action: "CANCEL",
      entityType: "RefinePLTransfer",
      entityId: transfer.id,
      actorId,
      nextState: { status: "CANCELLED", reason: reason.trim() },
      description: `Cancelled refine P/L transfer request`,
    });
    return transfer.get({ plain: true });
  });
}
