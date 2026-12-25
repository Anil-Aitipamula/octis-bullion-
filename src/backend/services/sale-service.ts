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
 * Line total = (weight × rate) + making + other − discount (+ tax when added).
 */

import Decimal from "decimal.js";
import { Op, type Transaction } from "sequelize";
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
import { syncSavedItemNames } from "./item-name-service";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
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
import { ensureOperationalSchema } from "@/backend/db/ensure-operational";
import { reverseOrderFulfilmentsForSale } from "./order-fulfilment";
import { assertMetalActive, assertPurityActive } from "./master-service";
import { assertDenominationAvailable } from "./denomination-service";
import { resolveBookedForTracking } from "./counterparty-service";
import {
  assertSufficientStock,
  UnauthorizedError,
} from "./stock-service";
import {
  cancelPostedPaymentsInTransaction,
  createPaymentInTransaction,
  refreshInvoicePaymentDoneFlag,
  sumLinkedPayments,
} from "./payment-service";
import type { Role, PaymentMode, TransactionStatus } from "@/backend/db/types";
import { resolveVoucherNumber } from "@/shared/voucher/generate-voucher-number";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";
import {
  paymentStatusFromAmounts,
  type InvoicePaymentStatus,
} from "@/shared/utils/invoice-settlement";
import { validateCashBankSettlement } from "@/shared/utils/cash-bank-settlement";
import { calculateSaleLineBilling, gstOverrideForEdit } from "@/shared/utils/sale-billing";
import type { PostedPaymentVoucher } from "@/shared/types/payment-voucher";
import { DRAFT_DELETION_PREFIX, TRADE_DELETION_PREFIX, isDeletedTrade } from "@/shared/utils/draft-deletion";
import { clearRecordedTradeSettlement, reconcileTradePriceCorrection } from "./trade-settlement-correction";
import { syncLinkedPaymentDates } from "./voucher-date-sync";
import type { SaleItemPriceInput } from "@/backend/validations/sale";
// ---------------------------------------------------------------------------
// Input Types
// ---------------------------------------------------------------------------

export interface SaleItemInput {
  itemCode?: string;
  itemName?: string;
  denominationId?: string;
  metalId: string;
  purityId: string;
  weightGrams: string;
  ratePerGram?: string;
  makingCharge?: string;
  wastage?: string;
  bookingRatePerGram?: string;
  origin?: string;
  discountAmount?: string;
  otherCharges?: string;
  gstPct?: string;
  gstAmount?: string;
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
  bookedForCounterpartyId?: string;
  bookedForName?: string;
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
  deliveryDone?: boolean;
  pendingInvoice?: boolean;
  paymentStatus?: InvoicePaymentStatus;
  cashAmount?: string;
  bankAmount?: string;
  creditUsed?: string;
  creditBook?: PartyCreditBook;
  writeOffAmount?: string;
  waiveExcess?: boolean;
  bankAccountId?: string;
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
  denominationId: string | null;
  metalId: string;
  purityId: string;
  weight: Decimal;
  rate: Decimal;
  total: Decimal;
  making: Decimal | null;
  wastage: Decimal | null;
  bookingRate: Decimal | null;
  origin: string | null;
  discountAmount: Decimal | null;
  otherCharges: Decimal | null;
  gstPct: Decimal | null;
  gstAmount: Decimal | null;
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
    const wastage = optionalStoredAmount(line.wastage, "Wastage");
    const charges = optionalStoredAmount(line.otherCharges, "Other charges");
    const gstPct = optionalStoredAmount(line.gstPct, "GST %");
    const gstAmountExplicit =
      line.gstAmount != null && String(line.gstAmount).trim() !== ""
        ? optionalStoredAmount(line.gstAmount, "GST amount")
        : undefined;
    const billing = calculateSaleLineBilling({
      weightGrams: weight,
      ratePerGram: rate,
      makingCharge: making,
      wastage,
      otherCharges: charges,
      discountAmount: discount,
      gstPct,
      gstAmount: gstAmountExplicit === undefined ? undefined : gstAmountExplicit,
    });
    return {
      itemCode: line.itemCode?.trim() || null,
      itemName: line.itemName?.trim() || null,
      denominationId: line.denominationId?.trim() || null,
      metalId: line.metalId,
      purityId: line.purityId,
      weight,
      rate,
      total: billing.lineTotal,
      making,
      wastage,
      bookingRate: booking,
      origin: line.origin?.trim() || null,
      discountAmount: discount,
      otherCharges: charges,
      gstPct: billing.gstPct.gt(0) ? billing.gstPct : null,
      gstAmount: billing.gstAmount.gt(0) ? billing.gstAmount : null,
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

function toSalePostedVoucher(
  payment: Awaited<ReturnType<typeof createPaymentInTransaction>>,
  linkedInvoiceNumber: string | null,
): PostedPaymentVoucher {
  const plain = payment.get({ plain: true }) as {
    id: string;
    paymentNumber: string;
    type: "PAYMENT_MADE" | "PAYMENT_RECEIVED";
    partyName: string;
    date: Date;
    amount: string;
    paymentMode: string;
    referenceNumber: string | null;
    notes: string | null;
    status: "POSTED" | "CANCELLED";
    linkedPurchaseId: string | null;
    linkedSaleId: string | null;
  };
  return {
    id: plain.id,
    paymentNumber: plain.paymentNumber,
    type: plain.type,
    partyName: plain.partyName,
    date: plain.date,
    amount: String(plain.amount),
    paymentMode: plain.paymentMode,
    referenceNumber: plain.referenceNumber,
    notes: plain.notes,
    status: plain.status,
    linkedPurchaseId: plain.linkedPurchaseId,
    linkedSaleId: plain.linkedSaleId,
    linkedInvoiceNumber,
  };
}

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

  const created = await runTransaction(async (t) => {
    for (const line of lines) {
      await assertMetalActive(t, line.metalId);
      await assertPurityActive(t, line.purityId, line.metalId);
      await assertDenominationAvailable(t, line.denominationId, line.metalId, line.purityId);
    }

    const invoiceNumber = await resolveVoucherNumber(
      VOUCHER_PREFIX.SALE,
      input.invoiceNumber,
      input.date,
      { transaction: t },
    );
    const bookedFor = await resolveBookedForTracking(
      t,
      input.bookedForCounterpartyId,
      input.bookedForName,
    );

    const sale = await Sale.create(
      {
        invoiceNumber,
        date: input.date,
        buyerName: input.buyerName,
        buyerContact: input.buyerContact || null,
        counterpartyId: input.counterpartyId || null,
        bookedForCounterpartyId: bookedFor.bookedForCounterpartyId,
        bookedForName: bookedFor.bookedForName,
        metalId: header.metalId,
        purityId: header.purityId,
        weightGrams: header.weightGrams,
        ratePerGram: header.ratePerGram,
        totalAmount: header.totalAmount,
        paymentMode: input.paymentMode,
        pendingInvoice: input.pendingInvoice ?? false,
        paymentDone: false,
        deliveryDone: Boolean(input.deliveryDone),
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
        denominationId: line.denominationId,
        metalId: line.metalId,
        purityId: line.purityId,
        weightGrams: line.weight.toFixed(4),
        ratePerGram: line.rate.toFixed(4),
        totalAmount: line.total.toFixed(2),
        makingCharge: line.making ? line.making.toFixed(2) : null,
        wastage: line.wastage ? line.wastage.toFixed(2) : null,
        bookingRatePerGram: line.bookingRate ? line.bookingRate.toFixed(4) : null,
        origin: line.origin,
        discountAmount: line.discountAmount ? line.discountAmount.toFixed(2) : null,
        otherCharges: line.otherCharges ? line.otherCharges.toFixed(2) : null,
        gstPct: line.gstPct ? line.gstPct.toFixed(2) : null,
        gstAmount: line.gstAmount ? line.gstAmount.toFixed(2) : null,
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
      nextState: { status: "DRAFT", invoiceNumber: sale.invoiceNumber, pendingInvoice: sale.pendingInvoice },
      description: `Sale draft created: ${sale.invoiceNumber}`,
    });

    return sale.get({ plain: true });
  });
  await syncSavedItemNames(lines.map((l) => l.itemName), actorId);
  return created;
}

/**
 * Create + post + optional cash/bank REC vouchers in one transaction (mirrors createAndPostPurchase).
 */
export async function createAndPostSale(
  actorId: string,
  _actorRole: Role,
  input: CreateSaleInput,
) {
  await ensureSaleItemSchema();
  await ensureSaleSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();
  const isUnfixed = input.rateType === "UNFIXED";
  const lines = prepareLines(input, isUnfixed);
  const header = headerFromLines(lines);
  const deliveryDone = Boolean(input.deliveryDone);
  const derivedMode = validateCashBankSettlement({
    invoiceTotal: header.totalAmount,
    cashAmount: input.cashAmount,
    bankAmount: input.bankAmount,
    creditUsed: input.creditUsed,
    writeOffAmount: input.writeOffAmount,
    waiveExcess: input.waiveExcess,
  }).paymentMode;

  const result = await runTransaction(async (t) => {
    for (const line of lines) {
      await assertMetalActive(t, line.metalId);
      await assertPurityActive(t, line.purityId, line.metalId);
      await assertDenominationAvailable(t, line.denominationId, line.metalId, line.purityId);
    }

    const invoiceNumber = await resolveVoucherNumber(
      VOUCHER_PREFIX.SALE,
      input.invoiceNumber,
      input.date,
      { transaction: t },
    );
    const bookedFor = await resolveBookedForTracking(
      t,
      input.bookedForCounterpartyId,
      input.bookedForName,
    );

    const sale = await Sale.create(
      {
        invoiceNumber,
        date: input.date,
        buyerName: input.buyerName,
        buyerContact: input.buyerContact || null,
        counterpartyId: input.counterpartyId || null,
        bookedForCounterpartyId: bookedFor.bookedForCounterpartyId,
        bookedForName: bookedFor.bookedForName,
        metalId: header.metalId,
        purityId: header.purityId,
        weightGrams: header.weightGrams,
        ratePerGram: header.ratePerGram,
        totalAmount: header.totalAmount,
        paymentMode: derivedMode,
        pendingInvoice: input.pendingInvoice ?? false,
        paymentDone: false,
        deliveryDone,
        makingCharge: header.makingCharge,
        notes: input.notes || null,
        status: "POSTED",
        rateType: isUnfixed ? "UNFIXED" : "FIXED",
        rateStatus: isUnfixed ? "UNFIXED" : "FIXED",
        provisionalRate: isUnfixed && lines[0].rate.greaterThan(0) ? lines[0].rate.toString() : null,
        createdById: actorId,
      },
      { transaction: t },
    );

    await SaleItem.bulkCreate(
      lines.map((line, index) => ({
        saleId: sale.id,
        lineNumber: index + 1,
        itemCode: line.itemCode,
        itemName: line.itemName,
        denominationId: line.denominationId,
        metalId: line.metalId,
        purityId: line.purityId,
        weightGrams: line.weight.toFixed(4),
        ratePerGram: line.rate.toFixed(4),
        totalAmount: line.total.toFixed(2),
        makingCharge: line.making ? line.making.toFixed(2) : null,
        wastage: line.wastage ? line.wastage.toFixed(2) : null,
        bookingRatePerGram: line.bookingRate ? line.bookingRate.toFixed(4) : null,
        origin: line.origin,
        discountAmount: line.discountAmount ? line.discountAmount.toFixed(2) : null,
        otherCharges: line.otherCharges ? line.otherCharges.toFixed(2) : null,
        gstPct: line.gstPct ? line.gstPct.toFixed(2) : null,
        gstAmount: line.gstAmount ? line.gstAmount.toFixed(2) : null,
        quantity: line.quantity ? line.quantity.toFixed(4) : null,
        unit: line.unit,
        calculatedWeight: line.calculatedWeight ? line.calculatedWeight.toFixed(4) : null,
        tdsAmount: line.tdsAmount ? line.tdsAmount.toFixed(2) : null,
      })),
      { transaction: t },
    );

    if (deliveryDone) {
      await postSaleStockOut(t, sale, actorId);
    }

    const { paymentStatus, vouchers } = await postSaleReceiptLegsInTransaction(t, {
      actorId,
      sale,
      cashAmount: input.cashAmount,
      bankAmount: input.bankAmount,
      creditUsed: input.creditUsed,
      creditBook: input.creditBook,
      writeOffAmount: input.writeOffAmount,
      waiveExcess: input.waiveExcess,
      bankAccountId: input.bankAccountId,
    });

    await writeAudit(t, {
      action: "POST",
      entityType: "Sale",
      entityId: sale.id,
      actorId,
      saleId: sale.id,
      metalId: sale.metalId,
      purityId: sale.purityId,
      nextState: {
        status: "POSTED",
        deliveryDone,
        paymentStatus,
        invoiceNumber: sale.invoiceNumber,
        pendingInvoice: sale.pendingInvoice,
      },
      description: `Sale recorded: ${sale.invoiceNumber}`,
    });

    const reloaded = await Sale.findByPk(sale.id, {
      include: [
        { model: Metal, as: "metal" },
        { model: Purity, as: "purity" },
        { model: Counterparty, as: "counterparty" },
        { model: Counterparty, as: "bookedForCounterparty", attributes: ["id", "name", "phone", "type"] },
      ],
      transaction: t,
    });

    return {
      sale: reloaded!.get({ plain: true }),
      paymentVouchers: vouchers,
      paymentStatus,
    };
  });
  await syncSavedItemNames(lines.map((l) => l.itemName), actorId);
  return result;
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

    // Post invoice. Stock out only when delivery is done.
    sale.status = "POSTED";
    const existingWriteOff = new Decimal(sale.writeOffAmount || 0);
    if (existingWriteOff.gt(0)) {
      const rawLinked = await sumLinkedPayments({ saleId: sale.id }, t);
      const waivedOnDoc = await sumDocWaivedExcess({ saleId: sale.id, book: "PAYABLE" }, t);
      const appliedCashBank = Decimal.max(
        0,
        rawLinked.minus(sale.excessCredit || 0).minus(waivedOnDoc),
      );
      const maxWriteOff = Decimal.max(
        0,
        new Decimal(sale.totalAmount || 0)
          .minus(appliedCashBank)
          .minus(sale.creditUsed || 0),
      );
      if (existingWriteOff.gt(maxWriteOff)) {
        sale.writeOffAmount = maxWriteOff.toFixed(2);
      }
    }

    await sale.save({ transaction: t });

    if (!sale.deliveryDone) {
      await writeAudit(t, {
        action: "POST",
        entityType: "Sale",
        entityId: saleId,
        actorId,
        saleId,
        metalId: sale.metalId,
        purityId: sale.purityId,
        prevState: { status: "DRAFT" },
        nextState: { status: "POSTED", deliveryDone: false, stockPosted: false },
        description: `Sale posted: ${sale.invoiceNumber} (delivery pending — no stock out yet)`,
      });
      const reloadedPending = await Sale.findByPk(saleId, {
        include: [
          { model: Metal, as: "metal" },
          { model: Purity, as: "purity" },
          { model: SaleItem, as: "items" },
        ],
        transaction: t,
      });
      return reloadedPending!.get({ plain: true });
    }

    for (const bucket of buckets.values()) {
      await assertSufficientStock(t, bucket.metalId, bucket.purityId, bucket.weight);
    }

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
  reason: string,
  deleting = false,
) {
  return cancelSaleInStatus(actorId, actorRole, saleId, reason, "POSTED", deleting);
}

export async function deleteSaleDraft(actorId: string, actorRole: Role, saleId: string, reason: string) {
  return cancelSaleInStatus(actorId, actorRole, saleId, reason, "DRAFT");
}

async function cancelSaleInStatus(
  actorId: string,
  actorRole: Role,
  saleId: string,
  reason: string,
  expectedStatus: "DRAFT" | "POSTED",
  deleting = false,
) {
  const deletingDraft = expectedStatus === "DRAFT";
  if (!deletingDraft && actorRole !== "ADMIN") {
    throw new UnauthorizedError("cancel sale");
  }
  if (!reason?.trim()) {
    throw new Error(deletingDraft ? "Deletion reason is required." : "Cancellation reason is required.");
  }
  const prefix = deletingDraft ? DRAFT_DELETION_PREFIX : deleting ? TRADE_DELETION_PREFIX : "";
  const cancelReason = prefix + reason.trim();
  await ensureSaleItemSchema();
  await ensureSaleSchema();
  await ensureOperationalSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();

  return runTransaction(async (t) => {
    const sale = await Sale.findByPk(saleId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!sale) {
      throw new Error(`Sale ${saleId} not found.`);
    }

    if (deleting && sale.status === "CANCELLED") {
      if (!isDeletedTrade(sale)) {
        const previousReason = sale.cancelReason;
        await sale.update({ cancelReason: TRADE_DELETION_PREFIX + reason.trim() }, { transaction: t });
        await writeAudit(t, {
          action: "UPDATE", entityType: "Sale", entityId: saleId, actorId,
          prevState: { cancelReason: previousReason },
          nextState: { cancelReason: sale.cancelReason },
          description: `Sale deleted: ${sale.invoiceNumber}`,
        });
      }
      return sale.get({ plain: true });
    }
    if (sale.status !== expectedStatus) {
      throw new Error(
        deletingDraft
          ? "Only draft sales can be deleted."
          : `Only POSTED sales can be cancelled. Current status: ${sale.status}`,
      );
    }

    if (deletingDraft && await saleHasStockOut(t, sale.id)) {
      throw new Error("This draft has stock movements and cannot be deleted.");
    }
    if (deletingDraft && actorRole !== "ADMIN") {
      const hasCredit = new Decimal(sale.creditUsed || 0).gt(0) || new Decimal(sale.excessCredit || 0).gt(0);
      if (hasCredit || (await sumLinkedPayments({ saleId: sale.id }, t)).gt(0)) {
        throw new UnauthorizedError("delete a sale draft with payments or credit");
      }
    }

    await reverseCreditForWhereInTransaction(t, {
      where: { saleId: sale.id },
      actorId,
      saleId: sale.id,
      reference: sale.invoiceNumber,
      reason: cancelReason,
    });
    await reverseWriteOffsForWhereInTransaction(t, { saleId: sale.id }, actorId, cancelReason);

    // 1. Mark CANCELLED
    sale.status = "CANCELLED";
    sale.pendingInvoice = false;
    sale.paymentDone = false;
    sale.cancelReason = cancelReason;
    sale.cancelledAt = new Date();
    if (deletingDraft) sale.deliveryDone = false;
    const existingWriteOff = new Decimal(sale.writeOffAmount || 0);
    if (existingWriteOff.gt(0)) {
      const rawLinked = await sumLinkedPayments({ saleId: sale.id }, t);
      const waivedOnDoc = await sumDocWaivedExcess({ saleId: sale.id, book: "PAYABLE" }, t);
      const appliedCashBank = Decimal.max(
        0,
        rawLinked.minus(sale.excessCredit || 0).minus(waivedOnDoc),
      );
      const maxWriteOff = Decimal.max(
        0,
        new Decimal(sale.totalAmount || 0)
          .minus(appliedCashBank)
          .minus(sale.creditUsed || 0),
      );
      if (existingWriteOff.gt(maxWriteOff)) {
        sale.writeOffAmount = maxWriteOff.toFixed(2);
      }
    }

    await sale.save({ transaction: t });

    await cancelPostedPaymentsInTransaction(t, actorId, cancelReason, {
      linkedSaleId: sale.id,
    });

    if (!deletingDraft) {
      const reversed = await reverseSaleStockOut(t, sale, actorId, `Cancel of sale ${sale.invoiceNumber}: ${reason}`);
      if (!reversed && sale.deliveryDone) {
        throw new Error(`Sale ${sale.invoiceNumber} has no stock movement to reverse.`);
      }
    }
    const fulfillments = await RateBlockFulfillment.findAll({
      where: { saleId: sale.id, status: "ACTIVE" },
      order: [["rateBlockId", "ASC"]],
      transaction: t,
    });
    for (const fulfillment of fulfillments) {
      const block = await RateBlock.findByPk(fulfillment.rateBlockId, { transaction: t, lock: t.LOCK.UPDATE });
      if (!block) continue;
      block.fulfilledWeightGrams = Decimal.max(0, new Decimal(block.fulfilledWeightGrams).minus(fulfillment.fulfilledWeightGrams)).toFixed(4);
      if (block.status === "FULFILLED") block.status = "ACTIVE";
      await fulfillment.update({ status: "REVERSED", reversedAt: new Date() }, { transaction: t });
      if (block.fulfilledSaleId === sale.id) {
        const latest = await RateBlockFulfillment.findOne({
          where: { rateBlockId: block.id, status: "ACTIVE" },
          order: [["createdAt", "DESC"], ["id", "DESC"]],
          transaction: t,
          lock: t.LOCK.UPDATE,
        });
        block.fulfilledSaleId = latest?.saleId ?? null;
      }
      await block.save({ transaction: t });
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
      prevState: { status: expectedStatus },
      nextState: { status: "CANCELLED", cancelReason },
      description: `${deletingDraft ? "Sale draft deleted" : deleting ? "Sale deleted" : "Sale cancelled"}: ${sale.invoiceNumber}. Reason: ${reason.trim()}`,
    });

    return sale.get({ plain: true });
  });
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function getSale(id: string) {
  await ensureSaleItemSchema();
  await ensureSaleSchema();
  await ensurePartyCreditSchema();
  const sale = await Sale.findByPk(id, {
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: Counterparty, as: "counterparty" },
      { model: Counterparty, as: "bookedForCounterparty", attributes: ["id", "name", "phone", "type"] },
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
  await ensureSaleSchema();
  await ensurePartyCreditSchema();
  const where: any = {};
  if (opts?.status) where.status = opts.status;

  const sales = await Sale.findAll({
    where,
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: Counterparty, as: "counterparty" },
      { model: Counterparty, as: "bookedForCounterparty", attributes: ["id", "name", "phone", "type"] },
      { model: User, as: "createdBy", attributes: ["id", "name", "email"] },
      { model: User, as: "fixedBy", attributes: ["id", "name", "email"] },
      { model: SaleItem, as: "items", include: itemInclude },
    ],
    order: [["date", "DESC"]],
  });

  return sales
    .filter((sale) => !isDeletedTrade(sale))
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
    const lineItem = items[0];
    const newTotal = calculateSaleLineBilling({
      weightGrams: weight,
      ratePerGram: rate,
      makingCharge: lineItem?.makingCharge ?? sale.makingCharge,
      wastage: lineItem?.wastage,
      otherCharges: lineItem?.otherCharges,
      discountAmount: lineItem?.discountAmount,
      gstPct: lineItem?.gstPct,
      gstAmount: lineItem?.gstAmount,
    }).lineTotal;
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
    const existingWriteOff = new Decimal(sale.writeOffAmount || 0);
    if (existingWriteOff.gt(0)) {
      const rawLinked = await sumLinkedPayments({ saleId: sale.id }, t);
      const waivedOnDoc = await sumDocWaivedExcess({ saleId: sale.id, book: "PAYABLE" }, t);
      const appliedCashBank = Decimal.max(
        0,
        rawLinked.minus(sale.excessCredit || 0).minus(waivedOnDoc),
      );
      const maxWriteOff = Decimal.max(
        0,
        new Decimal(sale.totalAmount || 0)
          .minus(appliedCashBank)
          .minus(sale.creditUsed || 0),
      );
      if (existingWriteOff.gt(maxWriteOff)) {
        sale.writeOffAmount = maxWriteOff.toFixed(2);
      }
    }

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
    const previous = sale.pendingInvoice;
    sale.pendingInvoice = pendingInvoice;
    const existingWriteOff = new Decimal(sale.writeOffAmount || 0);
    if (existingWriteOff.gt(0)) {
      const rawLinked = await sumLinkedPayments({ saleId: sale.id }, t);
      const waivedOnDoc = await sumDocWaivedExcess({ saleId: sale.id, book: "PAYABLE" }, t);
      const appliedCashBank = Decimal.max(
        0,
        rawLinked.minus(sale.excessCredit || 0).minus(waivedOnDoc),
      );
      const maxWriteOff = Decimal.max(
        0,
        new Decimal(sale.totalAmount || 0)
          .minus(appliedCashBank)
          .minus(sale.creditUsed || 0),
      );
      if (existingWriteOff.gt(maxWriteOff)) {
        sale.writeOffAmount = maxWriteOff.toFixed(2);
      }
    }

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

export interface UpdateSaleServiceInput {
  settlementRevision?: string;
  itemPrices?: SaleItemPriceInput[];
  invoiceNumber?: string;
  date?: Date;
  buyerName?: string;
  buyerContact?: string | null;
  counterpartyId?: string | null;
  bookedForCounterpartyId?: string | null;
  bookedForName?: string | null;
  metalId?: string;
  purityId?: string;
  itemName?: string | null;
  weightGrams?: string;
  ratePerGram?: string;
  makingCharge?: string | null;
  wastage?: string | null;
  otherCharges?: string | null;
  discountAmount?: string | null;
  gstPct?: string | null;
  gstAmount?: string | null;
  rateType?: "FIXED" | "UNFIXED";
  paymentMode?: PaymentMode;
  notes?: string | null;
  paymentDone?: boolean;
  deliveryDone?: boolean;
  pendingInvoice?: boolean;
  paymentStatus?: InvoicePaymentStatus;
  cashAmount?: string;
  bankAmount?: string;
  creditUsed?: string;
  creditBook?: PartyCreditBook;
  writeOffAmount?: string;
  waiveExcess?: boolean;
  bankAccountId?: string;
}

/** Net grams for a sale: SALE is negative, SALE_CANCEL is positive. Net &lt; 0 ⇒ still delivered. */
async function saleNetDeliveredGrams(t: Transaction, saleId: string): Promise<Decimal> {
  const rows = await StockMovement.findAll({
    where: { saleId, movementType: { [Op.in]: ["SALE", "SALE_CANCEL"] } },
    transaction: t,
  });
  return rows.reduce((sum, row) => sum.plus(row.weightGrams || 0), new Decimal(0));
}

async function saleHasStockOut(t: Transaction, saleId: string): Promise<boolean> {
  return (await saleNetDeliveredGrams(t, saleId)).lt(0);
}

/** Reverse outstanding SALE stock without flipping invoice status (for purity/metal corrections). */
async function reverseSaleStockOut(
  t: Transaction,
  sale: Sale,
  actorId: string,
  reference: string,
): Promise<boolean> {
  const rows = await StockMovement.findAll({
    where: { saleId: sale.id, movementType: { [Op.in]: ["SALE", "SALE_CANCEL"] } },
    transaction: t,
  });
  const buckets = new Map<string, { metalId: string; purityId: string; net: Decimal }>();
  for (const row of rows) {
    const key = `${row.metalId}|${row.purityId}`;
    const cur = buckets.get(key) || {
      metalId: row.metalId,
      purityId: row.purityId,
      net: new Decimal(0),
    };
    cur.net = cur.net.plus(row.weightGrams || 0);
    buckets.set(key, cur);
  }
  let reversed = false;
  for (const bucket of buckets.values()) {
    if (bucket.net.gte(0)) continue;
    await StockMovement.create(
      {
        metalId: bucket.metalId,
        purityId: bucket.purityId,
        movementType: "SALE_CANCEL",
        weightGrams: bucket.net.abs().toFixed(4),
        saleId: sale.id,
        createdById: actorId,
        reference,
      },
      { transaction: t },
    );
    reversed = true;
  }
  return reversed;
}

async function postSaleStockOut(t: Transaction, sale: Sale, actorId: string) {
  if (await saleHasStockOut(t, sale.id)) return;

  const storedItems = await SaleItem.findAll({
    where: { saleId: sale.id },
    transaction: t,
    order: [["lineNumber", "ASC"]],
  });
  const lines =
    storedItems.length > 0
      ? storedItems.map((item) => ({
          lineNumber: item.lineNumber,
          metalId: item.metalId,
          purityId: item.purityId,
          weight: new Decimal(item.weightGrams),
        }))
      : [
          {
            lineNumber: 1,
            metalId: sale.metalId,
            purityId: sale.purityId,
            weight: new Decimal(sale.weightGrams),
          },
        ];
  const buckets = new Map<string, { metalId: string; purityId: string; weight: Decimal }>();
  for (const line of lines) {
    const key = `${line.metalId}|${line.purityId}`;
    const current = buckets.get(key) || {
      metalId: line.metalId,
      purityId: line.purityId,
      weight: new Decimal(0),
    };
    current.weight = current.weight.plus(line.weight);
    buckets.set(key, current);
  }
  for (const bucket of buckets.values()) {
    await assertSufficientStock(t, bucket.metalId, bucket.purityId, bucket.weight);
  }
  for (const line of lines) {
    await StockMovement.create(
      {
        metalId: line.metalId,
        purityId: line.purityId,
        movementType: "SALE",
        weightGrams: line.weight.negated().toFixed(4),
        saleId: sale.id,
        createdById: actorId,
        reference: `Sale ${sale.invoiceNumber} line ${line.lineNumber} (delivery)`,
      },
      { transaction: t },
    );
  }
}

async function postSaleReceiptLegsInTransaction(
  t: Transaction,
  opts: {
    actorId: string;
    sale: Sale;
    cashAmount?: string;
    bankAmount?: string;
    creditUsed?: string;
    creditBook?: PartyCreditBook;
    writeOffAmount?: string;
    waiveExcess?: boolean;
    bankAccountId?: string;
  },
): Promise<{ paymentStatus: InvoicePaymentStatus; vouchers: PostedPaymentVoucher[] }> {
  const total = new Decimal(opts.sale.totalAmount || 0);
  const rawLinked = await sumLinkedPayments({ saleId: opts.sale.id }, t);
  const priorWaived = await sumDocWaivedExcess({ saleId: opts.sale.id, book: "PAYABLE" }, t);
  const priorAppliedCashBank = Decimal.max(
    0,
    rawLinked.minus(opts.sale.excessCredit || 0).minus(priorWaived),
  );
  const prevCreditUsed = new Decimal(opts.sale.creditUsed || 0);
  const prevWriteOff = new Decimal(opts.sale.writeOffAmount || 0);
  const alreadyPaid = priorAppliedCashBank.plus(prevCreditUsed).plus(prevWriteOff);
  const settlement = validateCashBankSettlement({
    invoiceTotal: total,
    cashAmount: opts.cashAmount || "0",
    bankAmount: opts.bankAmount || "0",
    creditUsed: opts.creditUsed || "0",
    writeOffAmount: opts.writeOffAmount || "0",
    waiveExcess: opts.waiveExcess,
    alreadyPaid,
  });
  const { cash, bank, creditUsed, writeOff, excessCredit, excessWaived, paymentStatus, paymentMode } =
    settlement;
  const vouchers: PostedPaymentVoucher[] = [];
  const invoiceNo = opts.sale.invoiceNumber;

  if (cash.lte(0) && bank.lte(0) && creditUsed.lte(0) && writeOff.lte(0) && excessWaived.lte(0)) {
    opts.sale.paymentMode = paymentMode;
    await opts.sale.save({ transaction: t });
    return { paymentStatus, vouchers };
  }

  if (!opts.sale.counterpartyId && (cash.gt(0) || bank.gt(0) || creditUsed.gt(0) || excessWaived.gt(0))) {
    throw new Error("Select a customer/party before recording cash, bank, or store credit.");
  }
  if (bank.gt(0) && !opts.bankAccountId) {
    throw new Error("Select a bank account for the bank receipt leg.");
  }

  const partyRow = opts.sale.counterpartyId
    ? await Counterparty.findByPk(opts.sale.counterpartyId, {
        attributes: ["id", "type"],
        transaction: t,
      })
    : null;
  const creditBook = resolvePartyCreditBook({
    partyType: partyRow?.type,
    requestedBook: opts.creditBook,
    fallbackBook: "CUSTOMER",
  });
  const creditLabel = creditBook === "CUSTOMER" ? "Store credit" : "Vendor credit";

  if (creditUsed.gt(0) && opts.sale.counterpartyId) {
    await applyPartyCreditInTransaction(t, {
      counterpartyId: opts.sale.counterpartyId,
      creditBook,
      amount: creditUsed,
      actorId: opts.actorId,
      saleId: opts.sale.id,
      reference: invoiceNo,
      description: `${creditLabel} applied — ${invoiceNo}`,
    });
    opts.sale.creditUsed = prevCreditUsed.plus(creditUsed).toFixed(2);
  }

  if (writeOff.gt(0)) {
    opts.sale.writeOffAmount = prevWriteOff.plus(writeOff).toFixed(2);
  }

  const noteBase = `Against sale ${invoiceNo}`;
  let lastPaymentId: string | null = null;
  if (cash.gt(0) && opts.sale.counterpartyId) {
    const cashPay = await createPaymentInTransaction(t, {
      type: "PAYMENT_RECEIVED",
      counterpartyId: opts.sale.counterpartyId,
      amount: cash.toFixed(2),
      paymentMode: "CASH",
      date: opts.sale.date,
      linkedSaleId: opts.sale.id,
      notes: `${noteBase} · Cash`,
      createdById: opts.actorId,
      skipCreditTracking: true,
    });
    lastPaymentId = cashPay.id;
    vouchers.push(toSalePostedVoucher(cashPay, invoiceNo));
  }
  if (bank.gt(0) && opts.sale.counterpartyId) {
    const bankPay = await createPaymentInTransaction(t, {
      type: "PAYMENT_RECEIVED",
      counterpartyId: opts.sale.counterpartyId,
      amount: bank.toFixed(2),
      paymentMode: "BANK_TRANSFER",
      bankAccountId: opts.bankAccountId,
      date: opts.sale.date,
      linkedSaleId: opts.sale.id,
      notes: `${noteBase} · Bank`,
      createdById: opts.actorId,
      skipCreditTracking: true,
    });
    lastPaymentId = bankPay.id;
    vouchers.push(toSalePostedVoucher(bankPay, invoiceNo));
  }

  if (excessCredit.gt(0) && opts.sale.counterpartyId) {
    await addOverpaymentCreditInTransaction(t, {
      counterpartyId: opts.sale.counterpartyId,
      creditBook,
      amount: excessCredit,
      actorId: opts.actorId,
      saleId: opts.sale.id,
      paymentId: lastPaymentId,
      reference: invoiceNo,
      description: `Overpayment ${creditLabel.toLowerCase()} — ${invoiceNo}`,
    });
    opts.sale.excessCredit = new Decimal(opts.sale.excessCredit || 0).plus(excessCredit).toFixed(2);
  }

  if (excessWaived.gt(0) && opts.sale.counterpartyId) {
    if (lastPaymentId) {
      await Payment.update(
        { excessWriteOffAmount: excessWaived.toFixed(2) },
        { where: { id: lastPaymentId }, transaction: t },
      );
    }
    await createPartyWriteOffInTransaction(t, {
      counterpartyId: opts.sale.counterpartyId,
      book: "PAYABLE",
      amount: excessWaived,
      actorId: opts.actorId,
      date: opts.sale.date,
      saleId: opts.sale.id,
      paymentId: lastPaymentId,
      reference: invoiceNo,
      reason: `Overpayment excess waived on ${invoiceNo}`,
    });
  }

  opts.sale.paymentMode = paymentMode;
  await opts.sale.save({ transaction: t });
  await refreshInvoicePaymentDoneFlag(t, null, opts.sale.id);
  return { paymentStatus, vouchers };
}

/** Full edit (mirrors updatePurchase) — party, metal lines, delivery, cash/bank receipts. */
export async function updateSale(
  actorId: string,
  actorRole: Role,
  saleId: string,
  input: UpdateSaleServiceInput,
) {
  await ensureSaleItemSchema();
  await ensureSaleSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();
  const result = await runTransaction(async (t) => {
    const sale = await Sale.findByPk(saleId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!sale) throw new Error(`Sale ${saleId} not found.`);
    if (sale.status === "CANCELLED") {
      throw new Error("Cannot edit a cancelled sale.");
    }

    const prev = { ...sale.get({ plain: true }) };
    const isDraft = sale.status === "DRAFT";
    if (input.settlementRevision !== undefined) {
      await clearRecordedTradeSettlement(t, {
        trade: "sale", document: sale, book: "PAYABLE", actorId,
        role: actorRole, reference: sale.invoiceNumber, revision: input.settlementRevision,
      });
    }
    const rateLocked = sale.rateStatus === "FIXED";
    const items = await SaleItem.findAll({
      where: { saleId: sale.id },
      transaction: t,
      order: [["lineNumber", "ASC"]],
    });
    const multiItem = items.length > 1;
    const previousItemPrices = input.itemPrices?.length ? items.map((item) => ({ ...item.get({ plain: true }) })) : undefined;
    if (items.length !== 1 && (input.otherCharges !== undefined || input.discountAmount !== undefined)) {
      throw new Error("Discount and other charge corrections require a single-item sale.");
    }
    const wantsMetalEdit =
      input.metalId != null || input.purityId != null || input.weightGrams != null;

    if (input.invoiceNumber != null && input.invoiceNumber.trim() !== sale.invoiceNumber) {
      sale.invoiceNumber = await resolveVoucherNumber(
        VOUCHER_PREFIX.SALE,
        input.invoiceNumber,
        input.date ?? sale.date,
        { transaction: t, exclude: { table: "sale", id: sale.id } },
      );
    }
    if (input.date != null) sale.date = input.date;
    if (input.buyerName != null) sale.buyerName = input.buyerName.trim();
    if (input.buyerContact !== undefined) {
      sale.buyerContact = input.buyerContact?.trim() || null;
    }
    if (input.counterpartyId !== undefined) {
      sale.counterpartyId = input.counterpartyId || null;
    }
    if (input.bookedForCounterpartyId !== undefined || input.bookedForName !== undefined) {
      const bookedFor = await resolveBookedForTracking(
        t,
        input.bookedForCounterpartyId !== undefined
          ? input.bookedForCounterpartyId
          : sale.bookedForCounterpartyId,
        input.bookedForCounterpartyId !== undefined && input.bookedForName === undefined
          ? undefined
          : input.bookedForName,
      );
      sale.bookedForCounterpartyId = bookedFor.bookedForCounterpartyId;
      sale.bookedForName = bookedFor.bookedForName;
    }
    if (input.paymentMode != null) sale.paymentMode = input.paymentMode;
    if (input.notes !== undefined) sale.notes = input.notes?.trim() || null;
    if (input.pendingInvoice != null) sale.pendingInvoice = input.pendingInvoice;

    if (input.paymentDone != null) {
      const rawPaid = await sumLinkedPayments({ saleId: sale.id }, t);
      const waivedOnDoc = await sumDocWaivedExcess({ saleId: sale.id, book: "PAYABLE" }, t);
      const paid = Decimal.max(0, rawPaid.minus(sale.excessCredit || 0).minus(waivedOnDoc))
        .plus(sale.creditUsed || 0)
        .plus(sale.writeOffAmount || 0);
      const total = new Decimal(sale.totalAmount || 0);
      if (input.paymentDone) {
        if (total.gt(0) && paid.plus(0.009).lt(total)) {
          throw new Error(
            "Mark fully paid only when linked receipt vouchers cover the invoice total.",
          );
        }
        if (paid.lte(0) && total.gt(0)) {
          throw new Error("Record cash/bank receipt vouchers before marking fully paid.");
        }
      } else if (paid.plus(0.009).gte(total) && total.gt(0)) {
        throw new Error(
          "Linked vouchers already cover this invoice — reverse receipts to mark pending/partial.",
        );
      }
      sale.paymentDone = input.paymentDone;
    }

    const hadStock = !isDraft && await saleHasStockOut(t, sale.id);
    if (hadStock && input.deliveryDone === false) {
      throw new Error("Metal already delivered from stock. Cancel the sale to reverse stock.");
    }
    sale.deliveryDone = hadStock || (input.deliveryDone ?? sale.deliveryDone);

    if (wantsMetalEdit && multiItem) {
      throw new Error(
        "Multi-item sales cannot change metal/weight here. Cancel and recreate if needed.",
      );
    }

    let stockReposted = false;
    if (wantsMetalEdit && !multiItem) {
      if (!isDraft && actorRole !== "ADMIN") {
        throw new UnauthorizedError("change metal, purity, or weight on a posted sale");
      }
      const nextMetalId = input.metalId || sale.metalId;
      const nextPurityId = input.purityId || sale.purityId;
      const nextWeight =
        input.weightGrams != null
          ? new Decimal(input.weightGrams)
          : new Decimal(sale.weightGrams);
      if (nextWeight.lessThanOrEqualTo(0)) throw new Error("Weight must be positive.");
      await assertMetalActive(t, nextMetalId);
      await assertPurityActive(t, nextPurityId, nextMetalId);

      const metalChanged =
        nextMetalId !== sale.metalId ||
        nextPurityId !== sale.purityId ||
        !nextWeight.equals(new Decimal(sale.weightGrams));

      if (metalChanged && hadStock) {
        stockReposted = await reverseSaleStockOut(
          t,
          sale,
          actorId,
          `Edit reverse sale ${sale.invoiceNumber}: metal/purity/weight correction`,
        );
      }

      sale.metalId = nextMetalId;
      sale.purityId = nextPurityId;
      sale.weightGrams = nextWeight.toString();

      if (isDraft) {
        if (input.rateType === "UNFIXED" && rateLocked) {
          throw new Error("Rate is already fixed and cannot be changed.");
        }
        if (input.rateType === "UNFIXED" && !rateLocked) {
          sale.rateType = "UNFIXED";
          sale.rateStatus = "UNFIXED";
        }
        if (input.rateType === "FIXED" && !rateLocked) {
          sale.rateType = "FIXED";
          sale.rateStatus = "FIXED";
        }
      }
    } else if (isDraft && !multiItem) {
      if (input.rateType === "UNFIXED" && rateLocked) {
        throw new Error("Rate is already fixed and cannot be changed.");
      }
      if (input.rateType === "UNFIXED" && !rateLocked) {
        sale.rateType = "UNFIXED";
        sale.rateStatus = "UNFIXED";
      }
      if (input.rateType === "FIXED" && !rateLocked) {
        sale.rateType = "FIXED";
        sale.rateStatus = "FIXED";
      }
    }

    if (input.ratePerGram != null && !multiItem) {
      const rate = new Decimal(input.ratePerGram || 0);
      if (!rate.isFinite() || rate.lt(0)) throw new Error("Rate must be a non-negative number.");
      if (sale.rateStatus === "FIXED" && rate.lte(0)) throw new Error("Rate must be positive.");
      sale.ratePerGram = rate.toFixed(4);
      if (sale.rateStatus === "UNFIXED") {
        sale.provisionalRate = rate.gt(0) ? rate.toFixed(4) : null;
      }
    }

    if (input.makingCharge !== undefined && !multiItem) {
      const making = input.makingCharge ? new Decimal(input.makingCharge) : new Decimal(0);
      if (making.lt(0)) throw new Error("Making charge cannot be negative.");
      sale.makingCharge = making.gt(0) ? making.toFixed(2) : null;
    }
    if (input.wastage !== undefined && !multiItem) {
      const wastage = input.wastage ? new Decimal(input.wastage) : new Decimal(0);
      if (wastage.lt(0)) throw new Error("Wastage cannot be negative.");
    }

    // Sync single sale_item + bill total
    if (!multiItem) {
      const line = items[0];
      if (line) {
        if (input.gstPct !== undefined) {
          const pct = input.gstPct ? new Decimal(input.gstPct) : new Decimal(0);
          if (pct.lt(0) || pct.gt(100)) throw new Error("GST % must be between 0 and 100.");
          line.gstPct = pct.gt(0) ? pct.toFixed(2) : null;
        }
        if (input.gstAmount !== undefined) {
          const gst = input.gstAmount ? new Decimal(input.gstAmount) : new Decimal(0);
          if (gst.lt(0)) throw new Error("GST amount cannot be negative.");
          line.gstAmount = gst.gt(0) ? gst.toFixed(2) : null;
        }
      }
      const weight = new Decimal(sale.weightGrams);
      const rate = new Decimal(sale.ratePerGram || 0);
      const making = sale.makingCharge;
      const billing = calculateSaleLineBilling({
        weightGrams: weight,
        ratePerGram: rate,
        makingCharge: making,
        wastage: input.wastage !== undefined ? input.wastage : line?.wastage,
        otherCharges: input.otherCharges !== undefined ? input.otherCharges : line?.otherCharges,
        discountAmount: input.discountAmount !== undefined ? input.discountAmount : line?.discountAmount,
        gstPct: line?.gstPct,
        gstAmount:
          input.gstAmount !== undefined
            ? line?.gstAmount
            : input.gstPct !== undefined
              ? undefined
              : line && gstOverrideForEdit(line),
      });
      sale.totalAmount = billing.lineTotal.toFixed(2);
      if (line) {
        if (input.itemName !== undefined) {
          line.itemName = input.itemName?.trim() || null;
        }
        line.metalId = sale.metalId;
        line.purityId = sale.purityId;
        line.weightGrams = sale.weightGrams;
        line.ratePerGram = sale.ratePerGram;
        line.makingCharge = sale.makingCharge;
        line.wastage = billing.wastage.gt(0) ? billing.wastage.toFixed(2) : null;
        line.otherCharges = billing.otherCharges.gt(0) ? billing.otherCharges.toFixed(2) : null;
        line.discountAmount = billing.discountAmount.gt(0) ? billing.discountAmount.toFixed(2) : null;
        line.gstPct = billing.gstPct.gt(0) ? billing.gstPct.toFixed(2) : null;
        line.gstAmount = billing.gstAmount.gt(0) ? billing.gstAmount.toFixed(2) : null;
        line.totalAmount = billing.lineTotal.toFixed(2);
        await line.save({ transaction: t });
      }
    } else if (input.itemPrices?.length) {
      const byId = new Map(items.map((item) => [item.id, item]));
      const edited = new Set<string>();
      for (const price of input.itemPrices) {
        const item = byId.get(price.id);
        if (!item || edited.has(price.id)) throw new Error("Reopen the sale to load the current item lines.");
        edited.add(price.id);
        const rate = optionalStoredAmount(price.ratePerGram, "Rate", 4);
        if (!rate?.gt(0)) throw new Error("Rate must be positive for each sale item.");
        const making = optionalStoredAmount(price.makingCharge, "Making charge");
        const wastage = optionalStoredAmount(price.wastage, "Wastage");
        const otherCharges = optionalStoredAmount(price.otherCharges, "Other charges");
        const discountAmount = optionalStoredAmount(price.discountAmount, "Discount");
        const gstPct = optionalStoredAmount(price.gstPct, "GST %");
        if (gstPct?.gt(100)) throw new Error("GST % must be between 0 and 100.");
        const gstAmount = optionalStoredAmount(price.gstAmount, "GST amount");
        const billing = calculateSaleLineBilling({
          weightGrams: item.weightGrams, ratePerGram: rate, makingCharge: making,
          wastage, otherCharges, discountAmount, gstPct, gstAmount,
        });
        await item.update({
          ratePerGram: rate.toFixed(4),
          makingCharge: making?.toFixed(2) ?? null,
          wastage: wastage?.toFixed(2) ?? null,
          otherCharges: otherCharges?.toFixed(2) ?? null,
          discountAmount: discountAmount?.toFixed(2) ?? null,
          gstPct: gstPct?.toFixed(2) ?? null,
          gstAmount: billing.gstAmount.gt(0) ? billing.gstAmount.toFixed(2) : null,
          totalAmount: billing.lineTotal.toFixed(2),
        }, { transaction: t });
      }
      sale.ratePerGram = items[0].ratePerGram;
      sale.totalAmount = items.reduce((sum, line) => sum.plus(line.totalAmount), new Decimal(0)).toFixed(2);
      const making = items.reduce((sum, line) => sum.plus(line.makingCharge || 0), new Decimal(0));
      sale.makingCharge = making.gt(0) ? making.toFixed(2) : null;
    }

    if (input.settlementRevision === undefined && (
      !new Decimal(prev.totalAmount).eq(sale.totalAmount) || prev.counterpartyId !== sale.counterpartyId
    )) {
      const corrected = await reconcileTradePriceCorrection(t, {
        trade: "sale", document: prev, book: "PAYABLE", nextBook: "PAYABLE",
        nextPartyId: sale.counterpartyId, total: sale.totalAmount,
        actorId, reference: sale.invoiceNumber, date: sale.date,
      });
      if (corrected) sale.set(corrected);
    }

    await sale.save({ transaction: t });
    if (!isDraft) await syncLinkedPaymentDates(t, { saleId: sale.id }, sale.date);

    if (!isDraft && sale.deliveryDone &&
        (stockReposted || (!hadStock && (input.deliveryDone || wantsMetalEdit)))) {
      await postSaleStockOut(t, sale, actorId);
    }

    let paymentVouchers: PostedPaymentVoucher[] = [];
    const hasSettlement =
      new Decimal(input.cashAmount || 0).gt(0) ||
      new Decimal(input.bankAmount || 0).gt(0) ||
      new Decimal(input.creditUsed || 0).gt(0) ||
      new Decimal(input.writeOffAmount || 0).gt(0) ||
      Boolean(input.waiveExcess);
    if (hasSettlement) {
      const legs = await postSaleReceiptLegsInTransaction(t, {
        actorId,
        sale,
        cashAmount: input.cashAmount,
        bankAmount: input.bankAmount,
        creditUsed: input.creditUsed,
        creditBook: input.creditBook,
        writeOffAmount: input.writeOffAmount,
        waiveExcess: input.waiveExcess,
        bankAccountId: input.bankAccountId,
      });
      paymentVouchers = legs.vouchers;
    } else {
      await refreshInvoicePaymentDoneFlag(t, null, sale.id);
    }

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Sale",
      entityId: sale.id,
      actorId,
      saleId: sale.id,
      metalId: sale.metalId,
      purityId: sale.purityId,
      prevState: {
        invoiceNumber: prev.invoiceNumber,
        paymentDone: prev.paymentDone,
        deliveryDone: prev.deliveryDone,
        pendingInvoice: prev.pendingInvoice,
        ratePerGram: prev.ratePerGram,
        totalAmount: prev.totalAmount,
        itemPrices: previousItemPrices,
        metalId: prev.metalId,
        purityId: prev.purityId,
        weightGrams: prev.weightGrams,
      },
      nextState: {
        invoiceNumber: sale.invoiceNumber,
        paymentDone: sale.paymentDone,
        deliveryDone: sale.deliveryDone,
        pendingInvoice: sale.pendingInvoice,
        ratePerGram: sale.ratePerGram,
        totalAmount: sale.totalAmount,
        makingCharge: sale.makingCharge,
        metalId: sale.metalId,
        purityId: sale.purityId,
        weightGrams: sale.weightGrams,
        stockReposted,
        itemPrices: input.itemPrices,
        settlementCorrected: input.settlementRevision !== undefined,
      },
      description: `Sale updated: ${sale.invoiceNumber}`,
    });

    const reloaded = await Sale.findByPk(sale.id, {
      include: [
        { model: Metal, as: "metal" },
        { model: Purity, as: "purity" },
        { model: Counterparty, as: "counterparty" },
        { model: Counterparty, as: "bookedForCounterparty", attributes: ["id", "name", "phone", "type"] },
        { model: User, as: "createdBy", attributes: ["id", "name", "email"] },
        { model: User, as: "fixedBy", attributes: ["id", "name", "email"] },
        { model: SaleItem, as: "items", include: itemInclude },
      ],
      transaction: t,
    });
    return {
      sale: reloaded!.get({ plain: true }),
      paymentVouchers,
    };
  });
  if (input.itemName !== undefined) {
    await syncSavedItemNames([input.itemName], actorId);
  }
  const [summarized] = await attachSalePaymentSummaries([result.sale]);
  return {
    sale: summarized,
    paymentVouchers: result.paymentVouchers,
  };
}

/** Update payment × delivery fulfillment flags (independent of ledger status). */
export async function updateSaleFulfillment(
  actorId: string,
  actorRole: Role,
  saleId: string,
  paymentDone: boolean,
  deliveryDone: boolean,
) {
  const result = await updateSale(actorId, actorRole, saleId, {
    paymentDone,
    deliveryDone,
  });
  return result.sale;
}

/** Record cash/bank receipt legs against a sale (each leg = printable REC voucher). */
export async function postSaleReceiptLegs(
  actorId: string,
  saleId: string,
  opts: {
    cashAmount?: string;
    bankAmount?: string;
    bankAccountId?: string;
  },
) {
  await ensureSaleItemSchema();
  await ensureSaleSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();
  return runTransaction(async (t) => {
    const sale = await Sale.findByPk(saleId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!sale) throw new Error(`Sale ${saleId} not found.`);
    const { vouchers } = await postSaleReceiptLegsInTransaction(t, {
      actorId,
      sale,
      cashAmount: opts.cashAmount,
      bankAmount: opts.bankAmount,
      bankAccountId: opts.bankAccountId,
    });
    return { sale: sale.get({ plain: true }), paymentVouchers: vouchers };
  });
}

export async function attachSalePaymentSummaries<
  T extends {
    id: string;
    totalAmount: string | number;
    paymentDone?: boolean;
    creditUsed?: string | number | null;
    excessCredit?: string | number | null;
    writeOffAmount?: string | number | null;
  },
>(rows: T[]): Promise<
  Array<
    T & {
      amountPaid: string;
      cashAmount: string;
      bankAmount: string;
      paymentStatus: InvoicePaymentStatus;
      creditUsed: string;
      excessCredit: string;
      excessWaived: string;
      writeOffAmount: string;
    }
  >
> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [payments, waivedMap] = await Promise.all([
    Payment.findAll({
      where: { linkedSaleId: { [Op.in]: ids }, status: "POSTED" },
      attributes: ["linkedSaleId", "amount", "paymentMode"],
    }),
    sumDocWaivedExcessMap("saleId", ids, "PAYABLE"),
  ]);
  const paidMap = new Map<string, Decimal>();
  const cashMap = new Map<string, Decimal>();
  const bankMap = new Map<string, Decimal>();
  for (const p of payments) {
    const id = p.linkedSaleId!;
    const amount = new Decimal(p.amount || 0);
    paidMap.set(id, (paidMap.get(id) || new Decimal(0)).plus(amount));
    if (p.paymentMode === "CASH") cashMap.set(id, (cashMap.get(id) || new Decimal(0)).plus(amount));
    else bankMap.set(id, (bankMap.get(id) || new Decimal(0)).plus(amount));
  }
  return rows.map((row) => {
    const rawPaid = paidMap.get(row.id) || new Decimal(0);
    const creditUsedDec = new Decimal(row.creditUsed || 0);
    const excessCreditDec = new Decimal(row.excessCredit || 0);
    const excessWaivedDec = waivedMap.get(row.id) || new Decimal(0);
    const writeOffDec = new Decimal(row.writeOffAmount || 0);
    const appliedCashBank = Decimal.max(
      0,
      rawPaid.minus(excessCreditDec).minus(excessWaivedDec),
    );
    const amountPaid = appliedCashBank.plus(creditUsedDec).plus(writeOffDec).toFixed(2);
    return {
      ...row,
      amountPaid,
      cashAmount: (cashMap.get(row.id) || new Decimal(0)).toFixed(2),
      bankAmount: (bankMap.get(row.id) || new Decimal(0)).toFixed(2),
      paymentStatus: paymentStatusFromAmounts(row.totalAmount, amountPaid),
      creditUsed: creditUsedDec.toFixed(2),
      excessCredit: excessCreditDec.toFixed(2),
      excessWaived: excessWaivedDec.toFixed(2),
      writeOffAmount: writeOffDec.toFixed(2),
    };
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
    status: "POSTED",
  };

  if (filters?.dateFrom || filters?.dateTo) {
    where.date = {};
    if (filters.dateFrom) where.date[Op.gte] = shopDayStart(filters.dateFrom);
    if (filters.dateTo) where.date[Op.lte] = shopDayEnd(filters.dateTo);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { invoiceNumber: { [Op.like]: q } },
      { buyerName: { [Op.like]: q } },
    ];
  }

  await ensureSaleItemSchema();
  await ensureSaleSchema();
  await ensurePartyCreditSchema();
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

