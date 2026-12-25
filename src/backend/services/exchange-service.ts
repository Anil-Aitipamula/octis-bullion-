/**
 * Exchange vouchers are stored separately from purchase and sale invoices.
 *
 * Fine weight may be typed or derived in the UI as gross × purity / 100.
 * Actual purity is entered; purity = actual purity + point.
 * EXCHANGE mode uses targetFineWeight (Ex. Fine Weight):
 *   items fine < target → shortfall → Sell cash leg
 *   items fine > target → excess → Purchase cash leg
 *   equal → metal swap only
 * Stock: EXCHANGE receives item fines and issues target fine; PURCHASE receives;
 * SELL issues. Cash legs post as Payment rows.
 */

import Decimal from "decimal.js";
import { Op, type Transaction, type WhereOptions } from "sequelize";
import {
  AuditLog,
  ExchangeEntry,
  ExchangeItem,
  Metal,
  Purity,
  Counterparty,
  StockMovement,
  Payment,
  RefineSource,
  runTransaction,
} from "@/backend/db";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensureRefineSchema } from "@/backend/db/ensure-refine";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { syncSavedItemNames } from "./item-name-service";
import {
  addOverpaymentCreditInTransaction,
  applyPartyCreditInTransaction,
  reverseCreditForWhereInTransaction,
} from "./party-credit-service";
import {
  createPartyWriteOffInTransaction,
  reverseWriteOffsForWhereInTransaction,
} from "./party-writeoff-service";
import { sumDocWaivedExcess, sumDocWaivedExcessMap } from "./writeoff-helpers";
import { resolvePartyCreditBook, type PartyCreditBook } from "@/shared/utils/party-credit-book";
import { shopDayEnd, shopDayStart } from "@/shared/utils/dates";
import { writeAudit } from "./audit-service";
import { assertMetalActive, assertPurityActive } from "./master-service";
import { assertSufficientStock, UnauthorizedError } from "./stock-service";
import {
  cancelPostedPaymentsInTransaction,
  createPaymentInTransaction,
} from "./payment-service";
import type { Role } from "@/backend/db/types";
import { resolveVoucherNumber } from "@/shared/voucher/generate-voucher-number";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";
import type { ExchangeMode, ExchangeEntryAttributes } from "@/backend/db/models/ExchangeEntry";
import { DRAFT_DELETION_PREFIX, TRADE_DELETION_PREFIX, isDeletedTrade } from "@/shared/utils/draft-deletion";
import { clearRecordedTradeSettlement, readRecordedTradeSettlement, reconcileTradePriceCorrection } from "./trade-settlement-correction";
import { syncLinkedPaymentDates } from "./voucher-date-sync";
import { validateCashBankSettlement } from "@/shared/utils/cash-bank-settlement";
import {
  paymentStatusFromAmounts,
  type InvoicePaymentStatus,
} from "@/shared/utils/invoice-settlement";

type SettlementPaymentMode = "CASH" | "BANK_TRANSFER" | "OTHER" | "UPI" | "RTGS_NEFT";

export type ExchangeCashBankInput = {
  cashAmount?: string;
  bankAmount?: string;
  creditUsed?: string;
  creditBook?: PartyCreditBook;
  writeOffAmount?: string;
  waiveExcess?: boolean;
  bankAccountId?: string | null;
};

export interface ExchangeLineInput {
  itemCode?: string;
  itemName?: string;
  itemCount?: string;
  metalId?: string;
  purityId?: string;
  grossWeight: string;
  touch?: string;
  point?: string;
  actualTouch?: string;
  fineWeight?: string;
  applicableRate?: string;
  metalValue?: string;
  makingCharges?: string;
  wastage?: string;
  additionalCharges?: string;
}

export interface SaveExchangeInput extends ExchangeCashBankInput {
  id?: string;
  voucherNumber: string;
  date: Date;
  metalId: string;
  purityId?: string;
  counterpartyId?: string;
  partyName: string;
  contactNumber?: string;
  ledgerAction?: string;
  mode: ExchangeMode;
  makingType?: string;
  makingAmount?: string;
  targetFineWeight?: string;
  purchaseRate?: string;
  purchaseDiscount?: string;
  purchaseReceipt?: string;
  sellRate?: string;
  sellDiscount?: string;
  sellCharges?: string;
  sellReceipt?: string;
  gstPct?: string;
  gstAmount?: string;
  paymentMode?: SettlementPaymentMode;
  bankAccountId?: string;
  pendingInvoice?: boolean;
  deliveryDone?: boolean;
  settlementRevision?: string;
  items: ExchangeLineInput[];
}

function exchangePaymentRef(exchangeId: string) {
  return `EX-${exchangeId}`;
}

async function sumExchangePayments(exchangeId: string, t?: Transaction) {
  const rows = await Payment.findAll({
    where: { referenceNumber: exchangePaymentRef(exchangeId), status: "POSTED" },
    transaction: t,
  });
  return rows.reduce((sum, row) => sum.plus(row.amount || 0), new Decimal(0));
}

function moneyFromFine(
  fineGrams: Decimal,
  rate?: string | number | null,
  discount?: string | number | null,
  charges?: string | number | null,
) {
  const r = new Decimal(rate || 0);
  if (fineGrams.lte(0) || r.lte(0)) return new Decimal(0);
  return fineGrams.times(r).minus(discount || 0).plus(charges || 0).toDecimalPlaces(2);
}

function computedExchangeDue(entry: {
  mode?: ExchangeMode;
  fineWeight?: string | number | null;
  targetFineWeight?: string | number | null;
  purchaseRate?: string | number | null;
  purchaseDiscount?: string | number | null;
  sellRate?: string | number | null;
  sellDiscount?: string | number | null;
  sellCharges?: string | number | null;
  makingAmount?: string | number | null;
  gstAmount?: string | number | null;
}) {
  const charges = new Decimal(entry.makingAmount || 0);
  const gst = new Decimal(entry.gstAmount || 0);
  const fine = new Decimal(entry.fineWeight || 0);
  if (entry.mode === "PURCHASE") {
    const metal = moneyFromFine(fine, entry.purchaseRate, entry.purchaseDiscount);
    const net = Decimal.max(metal.minus(charges), 0);
    return { amount: net.plus(gst).toDecimalPlaces(2), type: "PAYMENT_MADE" as const };
  }
  if (entry.mode === "SELL") {
    const metal = moneyFromFine(fine, entry.sellRate, entry.sellDiscount, entry.sellCharges);
    return { amount: metal.plus(charges).plus(gst).toDecimalPlaces(2), type: "PAYMENT_RECEIVED" as const };
  }
  if (entry.mode === "EXCHANGE" && entry.targetFineWeight != null) {
    const gap = fine.minus(entry.targetFineWeight);
    if (gap.gt(0)) {
      const metal = moneyFromFine(gap, entry.purchaseRate, entry.purchaseDiscount);
      const net = Decimal.max(metal.minus(charges), 0);
      return { amount: net.plus(gst).toDecimalPlaces(2), type: "PAYMENT_MADE" as const };
    }
    if (gap.lt(0)) {
      const metal = moneyFromFine(gap.abs(), entry.sellRate, entry.sellDiscount, entry.sellCharges);
      return { amount: metal.plus(charges).plus(gst).toDecimalPlaces(2), type: "PAYMENT_RECEIVED" as const };
    }
    if (charges.gt(0) || gst.gt(0)) {
      return { amount: charges.plus(gst).toDecimalPlaces(2), type: "PAYMENT_RECEIVED" as const };
    }
  }
  return null;
}

export function settlementDue(entry: {
  sellReceipt?: string | number | null;
  purchaseReceipt?: string | number | null;
  mode?: ExchangeMode;
  fineWeight?: string | number | null;
  targetFineWeight?: string | number | null;
  purchaseRate?: string | number | null;
  purchaseDiscount?: string | number | null;
  sellRate?: string | number | null;
  sellDiscount?: string | number | null;
  sellCharges?: string | number | null;
  makingAmount?: string | number | null;
  gstAmount?: string | number | null;
}) {
  const sell = new Decimal(entry.sellReceipt || 0);
  const purchase = new Decimal(entry.purchaseReceipt || 0);
  if (sell.gt(0) && purchase.gt(0)) {
    // Prefer net: one direction only for cash/bank installment UI.
    const net = sell.minus(purchase);
    if (net.gt(0)) return { amount: net, type: "PAYMENT_RECEIVED" as const };
    if (net.lt(0)) return { amount: net.abs(), type: "PAYMENT_MADE" as const };
    return { amount: new Decimal(0), type: "PAYMENT_RECEIVED" as const };
  }
  if (sell.gt(0)) return { amount: sell, type: "PAYMENT_RECEIVED" as const };
  if (purchase.gt(0)) return { amount: purchase, type: "PAYMENT_MADE" as const };
  const computed = computedExchangeDue(entry);
  if (computed) return computed;
  const paysVendor = entry.mode === "PURCHASE" || (
    entry.mode === "EXCHANGE" && entry.targetFineWeight != null &&
    new Decimal(entry.fineWeight || 0).gt(entry.targetFineWeight)
  );
  return { amount: new Decimal(0), type: paysVendor ? "PAYMENT_MADE" as const : "PAYMENT_RECEIVED" as const };
}

export async function getRecordedExchangeSettlement(id: string) {
  await ensureExchangeSchema();
  const entry = await ExchangeEntry.findByPk(id);
  if (!entry || entry.status === "CANCELLED") throw new Error("Exchange is no longer available for editing.");
  return readRecordedTradeSettlement({
    trade: "exchange", document: entry,
    book: settlementDue(entry).type === "PAYMENT_MADE" ? "RECEIVABLE" : "PAYABLE",
  });
}

interface PreparedLine {
  itemCode: string | null;
  itemName: string | null;
  itemCount: number | null;
  gross: Decimal;
  touch: Decimal | null;
  point: Decimal | null;
  actualTouch: Decimal | null;
  fine: Decimal | null;
  metalId: string | null;
  purityId: string | null;
  applicableRate: Decimal | null;
  metalValue: Decimal | null;
  makingCharges: Decimal | null;
  wastage: Decimal | null;
  additionalCharges: Decimal | null;
}

function optionalDecimal(
  value: string | undefined,
  scale: number,
  label: string,
  { allowNegative = false }: { allowNegative?: boolean } = {},
) {
  if (value == null || value.trim() === "") return null;
  const parsed = new Decimal(value);
  if (!allowNegative && parsed.isNegative()) throw new Error(`${label} cannot be negative.`);
  return parsed.toDecimalPlaces(scale);
}

function optionalItemCount(value: string | undefined) {
  if (value == null || value.trim() === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error("Item count must be a positive whole number.");
  }
  return parsed;
}

function prepareLines(items: ExchangeLineInput[]): PreparedLine[] {
  if (items.length === 0) throw new Error("Add at least one item.");
  return items.map((item, index) => {
    const gross = new Decimal(item.grossWeight);
    if (gross.lessThanOrEqualTo(0)) throw new Error(`Item ${index + 1} gross weight must be positive.`);
    return {
      itemCode: item.itemCode?.trim() || null,
      itemName: item.itemName?.trim() || null,
      itemCount: optionalItemCount(item.itemCount),
      gross,
      touch: optionalDecimal(item.touch, 4, "Touch"),
      point: optionalDecimal(item.point, 4, "Point", { allowNegative: true }),
      actualTouch: optionalDecimal(item.actualTouch, 4, "Actual touch"),
      fine: optionalDecimal(item.fineWeight, 4, "Fine weight"),
      metalId: item.metalId?.trim() || null,
      purityId: item.purityId?.trim() || null,
      applicableRate: optionalDecimal(item.applicableRate, 4, "Applicable rate"),
      metalValue: optionalDecimal(item.metalValue, 2, "Metal value"),
      makingCharges: optionalDecimal(item.makingCharges, 2, "Making charges"),
      wastage: optionalDecimal(item.wastage, 4, "Wastage"),
      additionalCharges: optionalDecimal(item.additionalCharges, 2, "Additional charges"),
    };
  });
}

function totals(lines: PreparedLine[]) {
  const gross = lines.reduce((sum, line) => sum.plus(line.gross), new Decimal(0));
  const fines = lines.filter((line) => line.fine != null);
  const fine = fines.length > 0
    ? fines.reduce((sum, line) => sum.plus(line.fine || 0), new Decimal(0))
    : null;
  return {
    grossWeight: gross.toFixed(4),
    fineWeight: fine ? fine.toFixed(4) : null,
  };
}

function moneyFields(input: SaveExchangeInput) {
  const purchaseReceipt = optionalDecimal(input.purchaseReceipt, 2, "Purchase receipt");
  const sellReceipt = optionalDecimal(input.sellReceipt, 2, "Sell receipt");
  const paid = purchaseReceipt || new Decimal(0);
  const received = sellReceipt || new Decimal(0);
  const hasMoney = paid.greaterThan(0) || received.greaterThan(0);
  if (hasMoney && !input.counterpartyId?.trim()) {
    throw new Error("Select a customer/vendor when Exchange has cash or bank settlement.");
  }
  const paymentMode: SettlementPaymentMode = input.paymentMode || "CASH";
  return {
    makingAmount: optionalDecimal(input.makingAmount, 2, "Making amount")?.toFixed(2) ?? null,
    purchaseRate: optionalDecimal(input.purchaseRate, 4, "Purchase rate")?.toFixed(4) ?? null,
    purchaseDiscount: optionalDecimal(input.purchaseDiscount, 2, "Purchase discount")?.toFixed(2) ?? null,
    purchaseReceipt: purchaseReceipt?.toFixed(2) ?? null,
    sellRate: optionalDecimal(input.sellRate, 4, "Sell rate")?.toFixed(4) ?? null,
    sellDiscount: optionalDecimal(input.sellDiscount, 2, "Sell discount")?.toFixed(2) ?? null,
    sellCharges: optionalDecimal(input.sellCharges, 2, "Sell charges")?.toFixed(2) ?? null,
    sellReceipt: sellReceipt?.toFixed(2) ?? null,
    gstPct: optionalDecimal(input.gstPct, 2, "GST %")?.toFixed(2) ?? null,
    gstAmount: optionalDecimal(input.gstAmount, 2, "GST amount")?.toFixed(2) ?? null,
    paymentMode,
    bankAccountId: input.bankAccountId?.trim() || null,
  };
}

const include = [
  { model: Metal, as: "metal", attributes: ["id", "name", "code"] },
  { model: Purity, as: "purity", attributes: ["id", "label", "fineness"] },
  { model: Counterparty, as: "counterparty", attributes: ["id", "name", "phone"] },
  { model: ExchangeItem, as: "items" },
];

async function reload(id: string, t?: import("sequelize").Transaction) {
  const row = await ExchangeEntry.findByPk(id, { include, transaction: t });
  const plain = row!.get({ plain: true }) as ExchangeEntryAttributes;
  plain.items = (plain.items || []).slice().sort((a, b) => a.lineNumber - b.lineNumber);
  return plain;
}

export async function listExchanges() {
  await ensureExchangeSchema();
  await ensurePartyCreditSchema();
  const rows = await ExchangeEntry.findAll({
    include,
    order: [["date", "DESC"], ["createdAt", "DESC"]],
  });
  const visibleRows = rows.filter((row) => !isDeletedTrade(row));
  const cancelledIds = visibleRows.filter((row) => row.status === "CANCELLED").map((row) => row.id);
  const legacyDeletes = cancelledIds.length ? await AuditLog.findAll({
    attributes: ["entityId"],
    where: { entityType: "Exchange", entityId: cancelledIds, action: "CANCEL", description: { [Op.like]: "Exchange draft deleted:%" } },
  }) : [];
  const deletedIds = new Set(legacyDeletes.map((log) => log.entityId));
  const plains = visibleRows.filter((row) => !deletedIds.has(row.id)).map((row) => {
    const plain = row.get({ plain: true }) as ExchangeEntryAttributes;
    plain.items = (plain.items || []).slice().sort((a, b) => a.lineNumber - b.lineNumber);
    return plain;
  });
  return withExchangePaymentStatus(plains);
}

export async function listPendingInvoiceExchanges(filters?: {
  dateFrom?: string;
  dateTo?: string;
  metalId?: string;
  purityId?: string;
  search?: string;
}) {
  await ensureExchangeSchema();
  await ensurePartyCreditSchema();
  const search = filters?.search?.trim();
  const where: WhereOptions<ExchangeEntryAttributes> = {
    pendingInvoice: true,
    status: "POSTED",
    ...(filters?.metalId && { metalId: filters.metalId }),
    ...(filters?.purityId && { purityId: filters.purityId }),
    ...((filters?.dateFrom || filters?.dateTo) && {
      date: {
        ...(filters.dateFrom && { [Op.gte]: shopDayStart(filters.dateFrom) }),
        ...(filters.dateTo && { [Op.lte]: shopDayEnd(filters.dateTo) }),
      },
    }),
    ...(search && {
      [Op.or]: [
        { voucherNumber: { [Op.like]: `%${search}%` } },
        { partyName: { [Op.like]: `%${search}%` } },
      ],
    }),
  };
  const entries = await ExchangeEntry.findAll({
    where,
    include: [
      { model: Metal, as: "metal", attributes: ["id", "name", "code"] },
      { model: Purity, as: "purity", attributes: ["id", "label", "fineness"] },
    ],
  });
  return entries.map((entry) => {
    const due = settlementDue(entry);
    const isPurchase = entry.mode === "PURCHASE" ||
      (entry.mode === "EXCHANGE" && due.type === "PAYMENT_MADE");
    return {
      ...entry.get({ plain: true }),
      totalAmount: due.amount.toFixed(2),
      ratePerGram: String((isPurchase ? entry.purchaseRate : entry.sellRate) ?? 0),
    };
  });
}

export async function withExchangePaymentStatus<
  T extends {
    id: string;
    sellReceipt?: string | number | null;
    purchaseReceipt?: string | number | null;
    mode: ExchangeMode;
    creditUsed?: string | number | null;
    excessCredit?: string | number | null;
    writeOffAmount?: string | number | null;
  },
>(
  rows: T[],
): Promise<
  Array<
    T & {
      amountPaid: string;
      paymentStatus: InvoicePaymentStatus;
      settlementDue: string;
      creditUsed: string;
      excessCredit: string;
      excessWaived: string;
      writeOffAmount: string;
    }
  >
> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const refs = rows.map((row) => exchangePaymentRef(row.id));
  const [payments, waivedReceivableMap, waivedPayableMap] = await Promise.all([
    Payment.findAll({
      where: { referenceNumber: refs, status: "POSTED" },
      attributes: ["referenceNumber", "amount"],
    }),
    sumDocWaivedExcessMap("exchangeId", ids, "RECEIVABLE"),
    sumDocWaivedExcessMap("exchangeId", ids, "PAYABLE"),
  ]);
  const paidMap = new Map<string, Decimal>();
  for (const payment of payments) {
    const ref = String(payment.referenceNumber || "");
    const id = ref.startsWith("EX-") ? ref.slice(3) : "";
    if (!id) continue;
    paidMap.set(id, (paidMap.get(id) || new Decimal(0)).plus(payment.amount || 0));
  }
  return rows.map((row) => {
    const due = settlementDue(row).amount;
    const rawPaid = paidMap.get(row.id) || new Decimal(0);
    const creditUsedDec = new Decimal(row.creditUsed || 0);
    const excessCreditDec = new Decimal(row.excessCredit || 0);
    const excessWaivedDec = (waivedReceivableMap.get(row.id) || new Decimal(0)).plus(
      waivedPayableMap.get(row.id) || 0,
    );
    const writeOffDec = new Decimal(row.writeOffAmount || 0);
    const appliedCashBank = Decimal.max(
      0,
      rawPaid.minus(excessCreditDec).minus(excessWaivedDec),
    );
    const amountPaid = appliedCashBank.plus(creditUsedDec).plus(writeOffDec).toFixed(2);
    return {
      ...row,
      amountPaid,
      settlementDue: due.toFixed(2),
      paymentStatus: paymentStatusFromAmounts(due, amountPaid),
      creditUsed: creditUsedDec.toFixed(2),
      excessCredit: excessCreditDec.toFixed(2),
      excessWaived: excessWaivedDec.toFixed(2),
      writeOffAmount: writeOffDec.toFixed(2),
    };
  });
}

/** Reverse outstanding exchange stock without flipping status (for metal/purity corrections). */
async function reverseExchangeStock(
  t: Transaction,
  entry: ExchangeEntry,
  actorId: string,
  reference: string,
): Promise<void> {
  const rows = await StockMovement.findAll({
    where: {
      exchangeId: entry.id,
      movementType: {
        [Op.in]: [
          "EXCHANGE_RECEIPT",
          "EXCHANGE_RECEIPT_CANCEL",
          "EXCHANGE_ISSUE",
          "EXCHANGE_ISSUE_CANCEL",
        ],
      },
    },
    transaction: t,
  });
  const receiptNet = new Map<string, { metalId: string; purityId: string; net: Decimal }>();
  const issueNet = new Map<string, { metalId: string; purityId: string; net: Decimal }>();
  for (const row of rows) {
    const key = `${row.metalId}|${row.purityId}`;
    const isReceipt =
      row.movementType === "EXCHANGE_RECEIPT" || row.movementType === "EXCHANGE_RECEIPT_CANCEL";
    const map = isReceipt ? receiptNet : issueNet;
    const cur = map.get(key) || {
      metalId: row.metalId,
      purityId: row.purityId,
      net: new Decimal(0),
    };
    cur.net = cur.net.plus(row.weightGrams || 0);
    map.set(key, cur);
  }
  // Return the outgoing metal first so it can cover the incoming reversal in the same bucket.
  for (const bucket of issueNet.values()) {
    if (bucket.net.gte(0)) continue;
    await StockMovement.create(
      {
        metalId: bucket.metalId,
        purityId: bucket.purityId,
        movementType: "EXCHANGE_ISSUE_CANCEL",
        weightGrams: bucket.net.abs().toFixed(4),
        exchangeId: entry.id,
        createdById: actorId,
        reference,
      },
      { transaction: t },
    );
  }
  for (const bucket of receiptNet.values()) {
    if (bucket.net.lte(0)) continue;
    await assertSufficientStock(t, bucket.metalId, bucket.purityId, bucket.net);
    await StockMovement.create(
      {
        metalId: bucket.metalId,
        purityId: bucket.purityId,
        movementType: "EXCHANGE_RECEIPT_CANCEL",
        weightGrams: bucket.net.negated().toFixed(4),
        exchangeId: entry.id,
        createdById: actorId,
        reference,
      },
      { transaction: t },
    );
  }
}

async function exchangeHasUnreversedStock(t: Transaction, exchangeId: string): Promise<boolean> {
  const rows = await StockMovement.findAll({
    where: {
      exchangeId,
      movementType: {
        [Op.in]: [
          "EXCHANGE_RECEIPT",
          "EXCHANGE_RECEIPT_CANCEL",
          "EXCHANGE_ISSUE",
          "EXCHANGE_ISSUE_CANCEL",
        ],
      },
    },
    transaction: t,
  });
  let receipt = new Decimal(0);
  let issue = new Decimal(0);
  for (const row of rows) {
    if (row.movementType === "EXCHANGE_RECEIPT" || row.movementType === "EXCHANGE_RECEIPT_CANCEL") {
      receipt = receipt.plus(row.weightGrams || 0);
    } else {
      issue = issue.plus(row.weightGrams || 0);
    }
  }
  return receipt.gt(0) || issue.lt(0);
}

/** Write EXCHANGE_RECEIPT / EXCHANGE_ISSUE for current entry + items (no-op if net stock already out). */
async function writeExchangeStockMovements(
  t: Transaction,
  entry: ExchangeEntry,
  items: ExchangeItem[],
  actorId: string,
) {
  if (await exchangeHasUnreversedStock(t, entry.id)) return;

  const issueBuckets = new Map<string, Decimal>();
  const receiptBuckets = new Map<string, Decimal>();
  for (const item of items) {
    const fine = postedFineWeight(item);
    // Exchange Ex.fine is issued from the header stock purity. Incoming assay lines
    // always cover that same vault bucket (touch % is assay only, not a stock bucket).
    const metalId =
      entry.mode === "EXCHANGE" ? entry.metalId : item.metalId || entry.metalId;
    const purityId =
      entry.mode === "EXCHANGE"
        ? entry.purityId
        : item.purityId || entry.purityId;
    if (!purityId) {
      throw new Error(
        "Select a purity for every item before posting. Stock is kept by metal and purity.",
      );
    }
    await assertMetalActive(t, metalId);
    await assertPurityActive(t, purityId, metalId);
    const key = `${metalId}:${purityId}`;
    if (entry.mode === "SELL") {
      issueBuckets.set(key, (issueBuckets.get(key) || new Decimal(0)).plus(fine));
    }
    if (entry.mode === "PURCHASE" || entry.mode === "EXCHANGE") {
      receiptBuckets.set(key, (receiptBuckets.get(key) || new Decimal(0)).plus(fine));
    }
  }

  let targetFine = new Decimal(0);
  if (entry.mode === "EXCHANGE") {
    if (!entry.purityId) {
      throw new Error("Select a purity for stock posting before posting an exchange.");
    }
    await assertPurityActive(t, entry.purityId, entry.metalId);
    const itemsFine = items.reduce(
      (sum, item) => sum.plus(postedFineWeight(item)),
      new Decimal(0),
    );
    targetFine =
      entry.targetFineWeight != null && String(entry.targetFineWeight).trim() !== ""
        ? new Decimal(entry.targetFineWeight.toString())
        : itemsFine;
    if (targetFine.lte(0)) throw new Error("Ex. fine weight must be positive for exchange.");
    const key = `${entry.metalId}:${entry.purityId}`;
    issueBuckets.set(key, (issueBuckets.get(key) || new Decimal(0)).plus(targetFine));
  }

  // Vault only needs the shortfall: Ex.fine issued − incoming item fine (same stock bucket).
  for (const [key, required] of issueBuckets) {
    const [metalId, purityId] = key.split(":");
    const incoming = receiptBuckets.get(key) || new Decimal(0);
    const netOut = required.minus(incoming);
    if (netOut.gt(0)) {
      await assertSufficientStock(t, metalId, purityId, netOut);
    }
  }

  if (entry.mode === "PURCHASE" || entry.mode === "EXCHANGE") {
    for (const item of items) {
      const fine = postedFineWeight(item);
      const metalId =
        entry.mode === "EXCHANGE" ? entry.metalId : item.metalId || entry.metalId;
      const purityId =
        entry.mode === "EXCHANGE"
          ? entry.purityId!
          : item.purityId || entry.purityId!;
      await StockMovement.create(
        {
          metalId,
          purityId,
          movementType: "EXCHANGE_RECEIPT",
          weightGrams: fine.toFixed(4),
          exchangeId: entry.id,
          createdById: actorId,
          reference: `Exchange ${entry.voucherNumber} line ${item.lineNumber} fine in`,
        },
        { transaction: t },
      );
    }
  }

  if (entry.mode === "SELL") {
    for (const item of items) {
      const fine = postedFineWeight(item);
      const metalId = item.metalId || entry.metalId;
      const purityId = item.purityId || entry.purityId!;
      await StockMovement.create(
        {
          metalId,
          purityId,
          movementType: "EXCHANGE_ISSUE",
          weightGrams: fine.negated().toFixed(4),
          exchangeId: entry.id,
          createdById: actorId,
          reference: `Exchange ${entry.voucherNumber} line ${item.lineNumber} fine out`,
        },
        { transaction: t },
      );
    }
  } else if (entry.mode === "EXCHANGE" && targetFine.gt(0)) {
    await StockMovement.create(
      {
        metalId: entry.metalId,
        purityId: entry.purityId!,
        movementType: "EXCHANGE_ISSUE",
        weightGrams: targetFine.negated().toFixed(4),
        exchangeId: entry.id,
        createdById: actorId,
        reference: `Exchange ${entry.voucherNumber} target fine out`,
      },
      { transaction: t },
    );
  }
}

export async function saveExchange(actorId: string, actorRole: Role, input: SaveExchangeInput) {
  await ensureExchangeSchema();
  await ensurePartyCreditSchema();
  if (input.id) {
    await ensureRefineSchema();
    await ensurePaymentSchema();
  }
  const lines = prepareLines(input.items);
  const header = totals(lines);
  const amounts = moneyFields(input);
  const itemValues = lines.map((line, index) => ({
    lineNumber: index + 1,
    itemCode: line.itemCode,
    itemName: line.itemName,
    itemCount: line.itemCount,
    metalId: line.metalId,
    purityId: line.purityId,
    grossWeight: line.gross.toFixed(4),
    touch: line.touch?.toFixed(4) ?? null,
    point: line.point?.toFixed(4) ?? null,
    actualTouch: line.actualTouch?.toFixed(4) ?? null,
    fineWeight: line.fine?.toFixed(4) ?? null,
    applicableRate: line.applicableRate?.toFixed(4) ?? null,
    metalValue: line.metalValue?.toFixed(2) ?? null,
    makingCharges: line.makingCharges?.toFixed(2) ?? null,
    wastage: line.wastage?.toFixed(4) ?? null,
    additionalCharges: line.additionalCharges?.toFixed(2) ?? null,
  }));

  const saved = await runTransaction(async (t) => {
    const voucherNumber = await resolveVoucherNumber(
      VOUCHER_PREFIX.EXCHANGE,
      input.voucherNumber,
      input.date,
      {
        transaction: t,
        exclude: input.id ? { table: "exchange", id: input.id } : undefined,
      },
    );

    const values = {
      voucherNumber,
      date: input.date,
      metalId: input.metalId,
      purityId: input.purityId || null,
      counterpartyId: input.counterpartyId || null,
      partyName: input.partyName.trim(),
      contactNumber: input.contactNumber?.trim() || null,
      ledgerAction: input.ledgerAction?.trim() || null,
      mode: input.mode,
      makingType: input.makingType?.trim() || null,
      ...amounts,
      grossWeight: header.grossWeight,
      fineWeight: header.fineWeight,
      ...(input.pendingInvoice !== undefined && { pendingInvoice: input.pendingInvoice }),
      targetFineWeight:
        optionalDecimal(input.targetFineWeight, 4, "Ex. fine weight")?.toFixed(4) ?? null,
    };

    let entry: ExchangeEntry;
    let previous: ExchangeEntryAttributes | undefined;
    let existingItems: ExchangeItem[] = [];
    let postStock = false;
    let replaceItems = true;
    if (input.id) {
      const existing = await ExchangeEntry.findByPk(input.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!existing) throw new Error("Exchange not found.");
      if (existing.status === "CANCELLED") {
        throw new Error("Cannot edit a cancelled exchange.");
      }
      previous = { ...existing.get({ plain: true }) };
      if (existing.status === "POSTED") {
        if (actorRole !== "ADMIN") {
          throw new UnauthorizedError("edit metal or items on a posted exchange");
        }
        const oldDue = settlementDue(existing);
        const newDue = settlementDue(values);
        const book = oldDue.type === "PAYMENT_MADE" ? "RECEIVABLE" : "PAYABLE";
        values.paymentMode = existing.paymentMode || "CASH";
        values.bankAccountId = existing.bankAccountId || null;
        if (input.settlementRevision !== undefined) {
          await clearRecordedTradeSettlement(t, {
            trade: "exchange", document: existing, book, actorId, role: actorRole,
            reference: existing.voucherNumber, revision: input.settlementRevision,
          });
          values.paymentMode = "CASH";
          values.bankAccountId = null;
        } else if (!oldDue.amount.eq(newDue.amount) || oldDue.type !== newDue.type || existing.counterpartyId !== values.counterpartyId) {
          const corrected = await reconcileTradePriceCorrection(t, {
            trade: "exchange", document: previous, book, actorId,
            nextBook: newDue.type === "PAYMENT_MADE" ? "RECEIVABLE" : "PAYABLE",
            total: newDue.amount, nextPartyId: values.counterpartyId, reference: voucherNumber, date: input.date,
          });
          if (corrected) existing.set(corrected);
        }

        existingItems = await ExchangeItem.findAll({
          where: { exchangeId: existing.id }, order: [["lineNumber", "ASC"]], transaction: t,
        });
        const weightsEqual = (a: string | number | null | undefined, b: string | null) =>
          new Decimal(a || 0).eq(b || 0);
        replaceItems = existing.metalId !== values.metalId || existing.purityId !== values.purityId ||
          existing.mode !== values.mode || !weightsEqual(existing.targetFineWeight, values.targetFineWeight) ||
          existingItems.length !== itemValues.length || existingItems.some((item, i) => {
            const line = itemValues[i];
            return (item.metalId || existing.metalId) !== (line.metalId || values.metalId) ||
              (item.purityId || existing.purityId) !== (line.purityId || values.purityId) ||
              !weightsEqual(item.grossWeight, line.grossWeight) || !weightsEqual(item.fineWeight, line.fineWeight) ||
              !weightsEqual(item.touch, line.touch) || !weightsEqual(item.point, line.point) ||
              !weightsEqual(item.actualTouch, line.actualTouch) ||
              (item.itemCount ?? null) !== (line.itemCount ?? null);
          });
        const hadStock = await exchangeHasUnreversedStock(t, existing.id);
        const delivered = input.deliveryDone ?? (existing.deliveryDone !== false);
        if (replaceItems || (hadStock && !delivered)) await assertExchangeLotsAreFree(t, existing.id);
        if (hadStock && (replaceItems || !delivered)) {
          await reverseExchangeStock(t, existing, actorId, `Delivery or item correction on ${existing.voucherNumber}`);
        }
        postStock = delivered && (replaceItems || !hadStock);
        existing.deliveryDone = delivered;
      } else if (existing.status !== "DRAFT") {
        throw new Error("Only a draft exchange can be edited.");
      } else if (input.deliveryDone !== undefined) {
        existing.deliveryDone = input.deliveryDone;
      }
      existing.set(values);
      await existing.save({ transaction: t });
      if (existing.status === "POSTED") {
        await syncLinkedPaymentDates(t, { exchangeId: existing.id }, existing.date);
      }
      entry = existing;
    } else {
      entry = await ExchangeEntry.create(
        { ...values, deliveryDone: input.deliveryDone, status: "DRAFT", createdById: actorId },
        { transaction: t }
      );
    }

    if (replaceItems) {
      await assertMetalActive(t, input.metalId);
      if (input.purityId) await assertPurityActive(t, input.purityId, input.metalId);
      for (const line of lines) {
        if (line.metalId) await assertMetalActive(t, line.metalId);
        if (line.purityId) await assertPurityActive(t, line.purityId, line.metalId || input.metalId);
      }
      if (previous) await ExchangeItem.destroy({ where: { exchangeId: entry.id }, transaction: t });
      existingItems = await ExchangeItem.bulkCreate(
        itemValues.map((line) => ({ ...line, exchangeId: entry.id })),
        { transaction: t },
      );
    } else {
      for (const [index, item] of existingItems.entries()) {
        await item.update(itemValues[index], { transaction: t });
      }
    }
    if (postStock) await writeExchangeStockMovements(t, entry, existingItems, actorId);
    if (entry.status === "POSTED") {
      await postExchangeCashLegs(t, entry, actorId, input);
    }

    await writeAudit(t, {
      action: input.id ? "UPDATE" : "CREATE",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      metalId: input.metalId,
      purityId: input.purityId,
      prevState: previous && {
        purchaseRate: previous.purchaseRate, sellRate: previous.sellRate,
        purchaseReceipt: previous.purchaseReceipt, sellReceipt: previous.sellReceipt,
        deliveryDone: previous.deliveryDone, pendingInvoice: previous.pendingInvoice,
      },
      nextState: {
        status: entry.status,
        voucherNumber: entry.voucherNumber,
        mode: input.mode,
        pendingInvoice: entry.pendingInvoice,
        deliveryDone: entry.deliveryDone,
        purchaseRate: entry.purchaseRate, sellRate: entry.sellRate,
        purchaseReceipt: entry.purchaseReceipt, sellReceipt: entry.sellReceipt,
        stockReposted: postStock,
        settlementCorrected: input.settlementRevision !== undefined,
      },
      description: entry.status === "POSTED"
        ? `Posted exchange updated: ${entry.voucherNumber}`
        : `Exchange draft ${input.id ? "updated" : "created"}: ${entry.voucherNumber}`,
    });

    return reload(entry.id, t);
  });
  await syncSavedItemNames(lines.map((l) => l.itemName), actorId);
  return saved;
}

function postedFineWeight(item: ExchangeItem) {
  if (item.fineWeight == null || String(item.fineWeight).trim() === "") {
    throw new Error(`Line ${item.lineNumber} needs a fine weight before posting. Actual touch is stored as entered and is not calculated.`);
  }
  const fine = new Decimal(item.fineWeight.toString());
  if (fine.lessThanOrEqualTo(0)) throw new Error(`Line ${item.lineNumber} fine weight must be positive.`);
  return fine;
}

async function postExchangeCashLegs(
  t: Transaction,
  entry: ExchangeEntry,
  actorId: string,
  input: ExchangeCashBankInput = {},
) {
  await ensurePartyCreditSchema();
  const due = settlementDue(entry);

  const cash = new Decimal(input.cashAmount || 0);
  const bank = new Decimal(input.bankAmount || 0);
  const credit = new Decimal(input.creditUsed || 0);
  const writeOffReq = new Decimal(input.writeOffAmount || 0);
  if (cash.lte(0) && bank.lte(0) && credit.lte(0) && writeOffReq.lte(0) && !input.waiveExcess) {
    // Pending / partial later — metal posts without money legs.
    return;
  }

  if (!entry.counterpartyId && (cash.gt(0) || bank.gt(0) || credit.gt(0) || writeOffReq.gt(0) || input.waiveExcess)) {
    throw new Error("Select a customer/vendor when Exchange has cash, bank, or credit settlement.");
  }

  const waiveBook = due.type === "PAYMENT_MADE" ? "RECEIVABLE" : "PAYABLE";
  const [rawPaid, priorWaived] = await Promise.all([
    sumExchangePayments(entry.id, t),
    sumDocWaivedExcess({ exchangeId: entry.id, book: waiveBook }, t),
  ]);
  const priorApplied = Decimal.max(0, rawPaid.minus(entry.excessCredit || 0).minus(priorWaived));
  const prevCreditUsed = new Decimal(entry.creditUsed || 0);
  const prevWriteOff = new Decimal(entry.writeOffAmount || 0);
  const alreadyPaid = priorApplied.plus(prevCreditUsed).plus(prevWriteOff);
  const settlement = validateCashBankSettlement({
    invoiceTotal: due.amount,
    cashAmount: input.cashAmount || "0",
    bankAmount: input.bankAmount || "0",
    creditUsed: input.creditUsed || "0",
    writeOffAmount: input.writeOffAmount || "0",
    waiveExcess: input.waiveExcess,
    alreadyPaid,
  });

  const bankAccountId =
    settlement.bank.gt(0)
      ? (input.bankAccountId || entry.bankAccountId || "").trim() || null
      : null;
  if (settlement.bank.gt(0) && !bankAccountId) {
    throw new Error("Select a bank account for the bank settlement leg.");
  }

  const partyRow = entry.counterpartyId
    ? await Counterparty.findByPk(entry.counterpartyId, {
        attributes: ["id", "type"],
        transaction: t,
      })
    : null;
  const creditBook = resolvePartyCreditBook({
    partyType: partyRow?.type,
    requestedBook: input.creditBook,
    fallbackBook: due.type === "PAYMENT_MADE" ? "VENDOR" : "CUSTOMER",
  });
  const creditLabel = creditBook === "CUSTOMER" ? "Store credit" : "Vendor credit";

  if (settlement.creditUsed.gt(0) && entry.counterpartyId) {
    await applyPartyCreditInTransaction(t, {
      counterpartyId: entry.counterpartyId,
      creditBook,
      amount: settlement.creditUsed,
      actorId,
      exchangeId: entry.id,
      reference: entry.voucherNumber,
      description: `${creditLabel} applied — ${entry.voucherNumber}`,
    });
    entry.creditUsed = prevCreditUsed.plus(settlement.creditUsed).toFixed(2);
  }

  if (settlement.writeOff.gt(0)) {
    entry.writeOffAmount = prevWriteOff.plus(settlement.writeOff).toFixed(2);
  }

  const noteBase = `Against exchange ${entry.voucherNumber}`;
  let lastPaymentId: string | null = null;
  if (settlement.cash.gt(0) && entry.counterpartyId) {
    const cashPay = await createPaymentInTransaction(t, {
      type: due.type,
      counterpartyId: entry.counterpartyId,
      amount: settlement.cash.toFixed(2),
      paymentMode: "CASH",
      date: entry.date,
      referenceNumber: exchangePaymentRef(entry.id),
      notes: `${noteBase} · Cash`,
      createdById: actorId,
      skipCreditTracking: true,
    });
    lastPaymentId = cashPay.id;
  }
  if (settlement.bank.gt(0) && entry.counterpartyId) {
    const bankPay = await createPaymentInTransaction(t, {
      type: due.type,
      counterpartyId: entry.counterpartyId,
      amount: settlement.bank.toFixed(2),
      paymentMode: "BANK_TRANSFER",
      bankAccountId: bankAccountId!,
      date: entry.date,
      referenceNumber: exchangePaymentRef(entry.id),
      notes: `${noteBase} · Bank`,
      createdById: actorId,
      skipCreditTracking: true,
    });
    lastPaymentId = bankPay.id;
  }

  if (settlement.excessCredit.gt(0) && entry.counterpartyId) {
    await addOverpaymentCreditInTransaction(t, {
      counterpartyId: entry.counterpartyId,
      creditBook,
      amount: settlement.excessCredit,
      actorId,
      exchangeId: entry.id,
      paymentId: lastPaymentId,
      reference: entry.voucherNumber,
      description: `Overpayment ${creditLabel.toLowerCase()} — ${entry.voucherNumber}`,
    });
    entry.excessCredit = new Decimal(entry.excessCredit || 0).plus(settlement.excessCredit).toFixed(2);
  }

  if (settlement.excessWaived.gt(0) && entry.counterpartyId) {
    if (lastPaymentId) {
      await Payment.update(
        { excessWriteOffAmount: settlement.excessWaived.toFixed(2) },
        { where: { id: lastPaymentId }, transaction: t },
      );
    }
    await createPartyWriteOffInTransaction(t, {
      counterpartyId: entry.counterpartyId,
      book: waiveBook,
      amount: settlement.excessWaived,
      actorId,
      date: entry.date,
      exchangeId: entry.id,
      paymentId: lastPaymentId,
      reference: entry.voucherNumber,
      reason: `Overpayment excess waived on ${entry.voucherNumber}`,
    });
  }

  if (settlement.amountPaid.gt(0)) {
    entry.paymentMode = settlement.paymentMode;
    entry.bankAccountId = bankAccountId;
  }
  await entry.save({ transaction: t });
}

export async function postExchange(
  actorId: string,
  _actorRole: Role,
  exchangeId: string,
  cashBank: ExchangeCashBankInput = {},
) {
  await ensureExchangeSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();
  return runTransaction(async (t) => {
    const entry = await ExchangeEntry.findByPk(exchangeId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!entry) throw new Error("Exchange not found.");
    if (entry.status !== "DRAFT") throw new Error(`Exchange is ${entry.status} and cannot be posted.`);

    const items = await ExchangeItem.findAll({
      where: { exchangeId: entry.id },
      order: [["lineNumber", "ASC"]],
      transaction: t,
    });
    if (items.length === 0) throw new Error("Exchange has no items.");

    if (await exchangeHasUnreversedStock(t, entry.id)) {
      throw new Error("This exchange already has stock movements.");
    }

    const delivered = entry.deliveryDone !== false;
    if (delivered) await writeExchangeStockMovements(t, entry, items, actorId);

    await postExchangeCashLegs(t, entry, actorId, cashBank);

    entry.status = "POSTED";
    entry.deliveryDone = delivered;
    await entry.save({ transaction: t });
    await writeAudit(t, {
      action: "POST",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      metalId: entry.metalId,
      purityId: entry.purityId || undefined,
      prevState: { status: "DRAFT" },
      nextState: { status: "POSTED", mode: entry.mode, deliveryDone: delivered },
      description: `Exchange posted: ${entry.voucherNumber} (${entry.mode})`,
    });
    return reload(entry.id, t);
  });
}

/** Add a cash/bank installment on a posted exchange (Sale/Purchase-style partial pay). */
export async function recordExchangePayment(
  actorId: string,
  _actorRole: Role,
  exchangeId: string,
  cashBank: ExchangeCashBankInput,
) {
  await ensureExchangeSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();
  return runTransaction(async (t) => {
    const entry = await ExchangeEntry.findByPk(exchangeId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!entry) throw new Error("Exchange not found.");
    if (entry.status !== "POSTED") {
      throw new Error("Only a posted exchange can take a follow-up payment.");
    }
    await postExchangeCashLegs(t, entry, actorId, cashBank);
    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      metalId: entry.metalId,
      purityId: entry.purityId || undefined,
      nextState: {
        cashAmount: cashBank.cashAmount || "0",
        bankAmount: cashBank.bankAmount || "0",
      },
      description: `Exchange payment recorded: ${entry.voucherNumber}`,
    });
    return reload(entry.id, t);
  });
}

export async function setExchangePendingInvoice(actorId: string, exchangeId: string, pendingInvoice: boolean) {
  await ensureExchangeSchema();
  await ensurePartyCreditSchema();
  return runTransaction(async (t) => {
    const entry = await ExchangeEntry.findByPk(exchangeId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!entry) throw new Error("Exchange not found.");
    if (entry.status === "CANCELLED") throw new Error("Cannot update the bill on a cancelled exchange.");

    const previous = entry.pendingInvoice;
    if (previous === pendingInvoice) return;
    await entry.update({ pendingInvoice }, { transaction: t });
    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      prevState: { pendingInvoice: previous },
      nextState: { pendingInvoice },
      description: `Bill status updated for exchange ${entry.voucherNumber}`,
    });
  });
}

export async function setExchangeDelivery(actorId: string, actorRole: Role, exchangeId: string, deliveryDone: boolean) {
  await ensureExchangeSchema();
  await ensureRefineSchema();
  await ensurePartyCreditSchema();
  return runTransaction(async (t) => {
    const entry = await ExchangeEntry.findByPk(exchangeId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!entry) throw new Error("Exchange not found.");
    if (entry.status === "CANCELLED") throw new Error("Cannot update delivery on a cancelled exchange.");
    const previous = entry.deliveryDone;
    if (previous === deliveryDone) return;
    if (entry.status === "POSTED") {
      if (deliveryDone) {
        const items = await ExchangeItem.findAll({
          where: { exchangeId }, order: [["lineNumber", "ASC"]], transaction: t,
        });
        if (items.length === 0) throw new Error("Exchange has no items.");
        await writeExchangeStockMovements(t, entry, items, actorId);
      } else {
        if (actorRole !== "ADMIN") throw new UnauthorizedError("reverse exchange delivery");
        await assertExchangeLotsAreFree(t, exchangeId);
        await reverseExchangeStock(t, entry, actorId, `Delivery corrected on ${entry.voucherNumber}`);
      }
    }
    await entry.update({ deliveryDone }, { transaction: t });
    await writeAudit(t, {
      action: "UPDATE", entityType: "Exchange", entityId: entry.id, actorId,
      prevState: { deliveryDone: previous }, nextState: { deliveryDone },
      description: `Delivery status updated for exchange ${entry.voucherNumber}`,
    });
  });
}

async function assertExchangeLotsAreFree(t: Transaction, exchangeId: string) {
  const source = await RefineSource.findOne({ where: { exchangeId }, transaction: t, lock: t.LOCK.UPDATE });
  if (source) throw new Error("This exchange has lots reserved or consumed by a refine. Delete and reverse that refine first.");
}

export async function deleteExchangeDraft(actorId: string, _actorRole: Role, exchangeId: string, reason?: string) {
  await ensureExchangeSchema();
  return runTransaction(async (t) => {
    const entry = await ExchangeEntry.findByPk(exchangeId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!entry) throw new Error("Exchange not found.");
    if (entry.status !== "DRAFT") throw new Error("Only a draft can be deleted. Posted exchanges are cancelled.");
    entry.status = "CANCELLED";
    entry.pendingInvoice = false;
    entry.cancelReason = DRAFT_DELETION_PREFIX + (reason?.trim() || "Deleted draft");
    entry.cancelledAt = new Date();
    await entry.save({ transaction: t });
    await writeAudit(t, {
      action: "CANCEL",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      nextState: { status: "CANCELLED", reason: entry.cancelReason },
      description: `Exchange draft deleted: ${entry.voucherNumber}`,
    });
    return entry.get({ plain: true });
  });
}

export async function cancelExchange(actorId: string, actorRole: Role, exchangeId: string, reason: string, deleting = false) {
  if (actorRole !== "ADMIN") throw new UnauthorizedError("cancel exchange");
  if (!reason?.trim()) throw new Error("Cancellation reason is required.");
  await ensureExchangeSchema();
  await ensureRefineSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();

  return runTransaction(async (t) => {
    const entry = await ExchangeEntry.findByPk(exchangeId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!entry) throw new Error("Exchange not found.");
    if (deleting && entry.status === "CANCELLED") {
      if (!isDeletedTrade(entry)) {
        const previousReason = entry.cancelReason;
        await entry.update({ cancelReason: TRADE_DELETION_PREFIX + reason.trim() }, { transaction: t });
        await writeAudit(t, {
          action: "UPDATE", entityType: "Exchange", entityId: exchangeId, actorId,
          prevState: { cancelReason: previousReason },
          nextState: { cancelReason: entry.cancelReason },
          description: `Exchange deleted: ${entry.voucherNumber}`,
        });
      }
      return entry.get({ plain: true });
    }
    if (entry.status !== "POSTED") throw new Error("Only a posted exchange can be cancelled.");
    await assertExchangeLotsAreFree(t, entry.id);

    await reverseCreditForWhereInTransaction(t, {
      where: { exchangeId: entry.id },
      actorId,
      exchangeId: entry.id,
      reference: entry.voucherNumber,
      reason,
    });
    await reverseWriteOffsForWhereInTransaction(t, { exchangeId: entry.id }, actorId, reason);

    entry.status = "CANCELLED";
    entry.pendingInvoice = false;
    entry.cancelReason = (deleting ? TRADE_DELETION_PREFIX : "") + reason.trim();
    entry.cancelledAt = new Date();
    await entry.save({ transaction: t });

    await cancelPostedPaymentsInTransaction(t, actorId, reason.trim(), {
      referenceNumber: `EX-${entry.id}`,
    });

    await reverseExchangeStock(t, entry, actorId, `Cancel of exchange ${entry.voucherNumber}: ${reason.trim()}`);

    await writeAudit(t, {
      action: "CANCEL",
      entityType: "Exchange",
      entityId: entry.id,
      actorId,
      metalId: entry.metalId,
      purityId: entry.purityId || undefined,
      prevState: { status: "POSTED" },
      nextState: { status: "CANCELLED", reason: entry.cancelReason },
      description: `Exchange ${deleting ? "deleted" : "cancelled"}: ${entry.voucherNumber}`,
    });
    return reload(entry.id, t);
  });
}
