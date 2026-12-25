/**
 * PurchaseService — B1
 *
 * Handles DRAFT → POSTED lifecycle for purchases.
 * Posting is atomic: Purchase row + StockMovement row in one transaction.
 * Cancellation is atomic: status CANCELLED + reversing StockMovement.
 *
 * Stock effect of POST:  +weightGrams  (PURCHASE movement, positive)
 * Stock effect of CANCEL: -weightGrams (PURCHASE_CANCEL movement, negative)
 *
 * Financial precision: all weight, rate, and amount fields use Decimal.
 * The totalAmount is server-derived: metal + making − discount + GST.
 */

import Decimal from "decimal.js";
import { Op } from "sequelize";
import {
  Purchase,
  StockMovement,
  Metal,
  Purity,
  Counterparty,
  User,
  Payment,
  runTransaction,
} from "@/backend/db";
import { writeAudit } from "./audit-service";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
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
import { assertMetalActive, assertPurityActive } from "./master-service";
import { assertDenominationAvailable } from "./denomination-service";
import { resolveBookedForTracking } from "./counterparty-service";
import { assertSufficientStock, UnauthorizedError } from "./stock-service";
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
import type { PostedPaymentVoucher } from "@/shared/types/payment-voucher";
import type { Transaction } from "sequelize";
import { DRAFT_DELETION_PREFIX, TRADE_DELETION_PREFIX, isDeletedTrade } from "@/shared/utils/draft-deletion";
import { clearRecordedTradeSettlement, reconcileTradePriceCorrection } from "./trade-settlement-correction";
import { syncLinkedPaymentDates } from "./voucher-date-sync";
import {
  calculatePurchaseBilling,
  gstOverrideForEdit,
  optionalStoredMoney,
} from "@/shared/utils/sale-billing";

export type { PostedPaymentVoucher };

// ---------------------------------------------------------------------------
// Input Types
// ---------------------------------------------------------------------------

export interface CreatePurchaseInput {
  invoiceNumber: string;
  date: Date;
  supplierName: string;
  supplierContact?: string;
  counterpartyId?: string;
  bookedForCounterpartyId?: string;
  bookedForName?: string;
  metalId: string;
  purityId: string;
  itemCode?: string;
  itemName?: string;
  denominationId?: string;
  /** Passed as string to preserve Decimal precision */
  weightGrams: string;
  /** Passed as string to preserve Decimal precision */
  ratePerGram: string;
  /** Making charge ₹ (optional) */
  makingCharge?: string;
  /** Wastage ₹ (optional) */
  wastage?: string;
  /** Discount ₹ (optional) */
  discountAmount?: string;
  /** GST percent (optional) */
  gstPct?: string;
  /** GST ₹ — blank = compute from gstPct; explicit value = override */
  gstAmount?: string;
  paymentMode: PaymentMode;
  notes?: string;
  rateType?: "FIXED" | "UNFIXED";
  provisionalRate?: string;
  /** Metal received now? Stock posts only when true on POST. */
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

function purchaseBillFields(input: {
  weightGrams: string | number | Decimal;
  ratePerGram: string | number | Decimal;
  makingCharge?: string | number | Decimal | null;
  wastage?: string | number | Decimal | null;
  discountAmount?: string | number | Decimal | null;
  gstPct?: string | number | Decimal | null;
  gstAmount?: string | number | Decimal | null;
}) {
  const billing = calculatePurchaseBilling(input);
  return {
    billing,
    makingCharge: optionalStoredMoney(billing.makingCharge),
    wastage: optionalStoredMoney(billing.wastage),
    discountAmount: optionalStoredMoney(billing.discountAmount),
    gstPct: billing.gstPct.gt(0) ? billing.gstPct.toFixed(2) : null,
    gstAmount: optionalStoredMoney(billing.gstAmount),
    totalAmount: billing.lineTotal.toFixed(2),
  };
}

/** Net grams: PURCHASE positive, PURCHASE_CANCEL negative. Net &gt; 0 ⇒ still in vault. */
async function purchaseNetReceivedGrams(
  t: Transaction,
  purchaseId: string,
): Promise<Decimal> {
  const rows = await StockMovement.findAll({
    where: { purchaseId, movementType: { [Op.in]: ["PURCHASE", "PURCHASE_CANCEL"] } },
    transaction: t,
  });
  return rows.reduce((sum, row) => sum.plus(row.weightGrams || 0), new Decimal(0));
}

async function purchaseHasStockIn(t: Transaction, purchaseId: string): Promise<boolean> {
  return (await purchaseNetReceivedGrams(t, purchaseId)).gt(0);
}

/** Reverse outstanding PURCHASE stock without flipping invoice status. */
async function reversePurchaseStockIn(
  t: Transaction,
  purchase: Purchase,
  actorId: string,
  reason: string,
): Promise<boolean> {
  const net = await purchaseNetReceivedGrams(t, purchase.id);
  if (net.lte(0)) return false;
  await assertSufficientStock(t, purchase.metalId, purchase.purityId, net);
  await StockMovement.create(
    {
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      movementType: "PURCHASE_CANCEL",
      weightGrams: net.negated().toFixed(4),
      purchaseId: purchase.id,
      createdById: actorId,
      reference: `Edit reverse purchase ${purchase.invoiceNumber}: ${reason}`,
    },
    { transaction: t },
  );
  return true;
}

async function postPurchaseStockIn(
  t: Transaction,
  purchase: Purchase,
  actorId: string,
): Promise<void> {
  if (await purchaseHasStockIn(t, purchase.id)) return;
  await StockMovement.create(
    {
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      movementType: "PURCHASE",
      weightGrams: purchase.weightGrams,
      purchaseId: purchase.id,
      createdById: actorId,
      reference: `Purchase ${purchase.invoiceNumber}`,
    },
    { transaction: t },
  );
}

function toPostedVoucher(
  payment: Payment,
  linkedInvoiceNumber: string | null,
): PostedPaymentVoucher {
  const plain = payment.get({ plain: true }) as Payment & {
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

async function postPurchasePaymentLegs(
  t: Transaction,
  opts: {
    actorId: string;
    purchase: Purchase;
    cashAmount?: string;
    bankAmount?: string;
    creditUsed?: string;
    creditBook?: PartyCreditBook;
    writeOffAmount?: string;
    waiveExcess?: boolean;
    bankAccountId?: string;
  },
): Promise<{ paymentStatus: InvoicePaymentStatus; vouchers: PostedPaymentVoucher[] }> {
  const total = new Decimal(opts.purchase.totalAmount || 0);
  const rawLinked = await sumLinkedPayments({ purchaseId: opts.purchase.id }, t);
  const priorWaived = await sumDocWaivedExcess(
    { purchaseId: opts.purchase.id, book: "RECEIVABLE" },
    t,
  );
  const priorAppliedCashBank = Decimal.max(
    0,
    rawLinked.minus(opts.purchase.excessCredit || 0).minus(priorWaived),
  );
  const prevCreditUsed = new Decimal(opts.purchase.creditUsed || 0);
  const prevWriteOff = new Decimal(opts.purchase.writeOffAmount || 0);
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
  const invoiceNo = opts.purchase.invoiceNumber;

  if (cash.lte(0) && bank.lte(0) && creditUsed.lte(0) && writeOff.lte(0) && excessWaived.lte(0)) {
    opts.purchase.paymentDone = false;
    opts.purchase.paymentMode = paymentMode;
    await opts.purchase.save({ transaction: t });
    return { paymentStatus, vouchers };
  }

  if (!opts.purchase.counterpartyId && (cash.gt(0) || bank.gt(0) || creditUsed.gt(0) || excessWaived.gt(0))) {
    throw new Error("Select a vendor/party before recording cash, bank, or vendor credit.");
  }

  if (bank.gt(0) && !opts.bankAccountId) {
    throw new Error("Select a bank account for the bank payment leg.");
  }

  const partyRow = opts.purchase.counterpartyId
    ? await Counterparty.findByPk(opts.purchase.counterpartyId, {
        attributes: ["id", "type"],
        transaction: t,
      })
    : null;
  const creditBook = resolvePartyCreditBook({
    partyType: partyRow?.type,
    requestedBook: opts.creditBook,
    fallbackBook: "VENDOR",
  });
  const creditLabel = creditBook === "CUSTOMER" ? "Store credit" : "Vendor credit";

  if (creditUsed.gt(0) && opts.purchase.counterpartyId) {
    await applyPartyCreditInTransaction(t, {
      counterpartyId: opts.purchase.counterpartyId,
      creditBook,
      amount: creditUsed,
      actorId: opts.actorId,
      purchaseId: opts.purchase.id,
      reference: invoiceNo,
      description: `${creditLabel} applied — ${invoiceNo}`,
    });
    opts.purchase.creditUsed = prevCreditUsed.plus(creditUsed).toFixed(2);
  }

  if (writeOff.gt(0)) {
    opts.purchase.writeOffAmount = prevWriteOff.plus(writeOff).toFixed(2);
  }

  const noteBase = `Against purchase ${invoiceNo}`;
  let lastPaymentId: string | null = null;
  if (cash.gt(0) && opts.purchase.counterpartyId) {
    const cashPay = await createPaymentInTransaction(t, {
      type: "PAYMENT_MADE",
      counterpartyId: opts.purchase.counterpartyId,
      amount: cash.toFixed(2),
      paymentMode: "CASH",
      date: opts.purchase.date,
      linkedPurchaseId: opts.purchase.id,
      notes: `${noteBase} · Cash`,
      createdById: opts.actorId,
      skipCreditTracking: true,
    });
    lastPaymentId = cashPay.id;
    vouchers.push(toPostedVoucher(cashPay, invoiceNo));
  }
  if (bank.gt(0) && opts.purchase.counterpartyId) {
    const bankPay = await createPaymentInTransaction(t, {
      type: "PAYMENT_MADE",
      counterpartyId: opts.purchase.counterpartyId,
      amount: bank.toFixed(2),
      paymentMode: "BANK_TRANSFER",
      bankAccountId: opts.bankAccountId,
      date: opts.purchase.date,
      linkedPurchaseId: opts.purchase.id,
      notes: `${noteBase} · Bank`,
      createdById: opts.actorId,
      skipCreditTracking: true,
    });
    lastPaymentId = bankPay.id;
    vouchers.push(toPostedVoucher(bankPay, invoiceNo));
  }

  if (excessCredit.gt(0) && opts.purchase.counterpartyId) {
    await addOverpaymentCreditInTransaction(t, {
      counterpartyId: opts.purchase.counterpartyId,
      creditBook,
      amount: excessCredit,
      actorId: opts.actorId,
      purchaseId: opts.purchase.id,
      paymentId: lastPaymentId,
      reference: invoiceNo,
      description: `Overpayment ${creditLabel.toLowerCase()} — ${invoiceNo}`,
    });
    opts.purchase.excessCredit = new Decimal(opts.purchase.excessCredit || 0).plus(excessCredit).toFixed(2);
  }

  if (excessWaived.gt(0) && opts.purchase.counterpartyId) {
    if (lastPaymentId) {
      await Payment.update(
        { excessWriteOffAmount: excessWaived.toFixed(2) },
        { where: { id: lastPaymentId }, transaction: t },
      );
    }
    await createPartyWriteOffInTransaction(t, {
      counterpartyId: opts.purchase.counterpartyId,
      book: "RECEIVABLE",
      amount: excessWaived,
      actorId: opts.actorId,
      date: opts.purchase.date,
      purchaseId: opts.purchase.id,
      paymentId: lastPaymentId,
      reference: invoiceNo,
      reason: `Overpayment excess waived on ${invoiceNo}`,
    });
  }

  opts.purchase.paymentMode = paymentMode;
  await opts.purchase.save({ transaction: t });
  await refreshInvoicePaymentDoneFlag(t, opts.purchase.id, null);
  return { paymentStatus, vouchers };
}

// ---------------------------------------------------------------------------
// Create Purchase (DRAFT)
// ---------------------------------------------------------------------------

export async function createPurchase(
  actorId: string,
  _actorRole: Role,
  input: CreatePurchaseInput
) {
  await ensurePurchaseSchema();
  const isUnfixed = input.rateType === "UNFIXED";
  const weight = new Decimal(input.weightGrams);
  const rate = input.ratePerGram ? new Decimal(input.ratePerGram) : new Decimal(0);

  if (weight.lessThanOrEqualTo(0)) throw new Error("Weight must be positive.");
  if (!isUnfixed && rate.lessThanOrEqualTo(0)) throw new Error("Rate must be positive.");

  const bill = purchaseBillFields({
    weightGrams: weight,
    ratePerGram: rate,
    makingCharge: input.makingCharge,
    wastage: input.wastage,
    discountAmount: input.discountAmount,
    gstPct: input.gstPct,
    gstAmount: input.gstAmount,
  });
  const deliveryDone = Boolean(input.deliveryDone);
  const paymentStatus: InvoicePaymentStatus = input.paymentStatus || "PENDING";

  const created = await runTransaction(async (t) => {
    // Validate metal/purity are active (must hold for new transactions)
    await assertMetalActive(t, input.metalId);
    await assertPurityActive(t, input.purityId, input.metalId);
    await assertDenominationAvailable(t, input.denominationId?.trim(), input.metalId, input.purityId);

    const invoiceNumber = await resolveVoucherNumber(
      VOUCHER_PREFIX.PURCHASE,
      input.invoiceNumber,
      input.date,
      { transaction: t },
    );
    const bookedFor = await resolveBookedForTracking(
      t,
      input.bookedForCounterpartyId,
      input.bookedForName,
    );

    const purchase = await Purchase.create(
      {
        invoiceNumber,
        date: input.date,
        supplierName: input.supplierName,
        supplierContact: input.supplierContact || null,
        counterpartyId: input.counterpartyId || null,
        bookedForCounterpartyId: bookedFor.bookedForCounterpartyId,
        bookedForName: bookedFor.bookedForName,
        metalId: input.metalId,
        purityId: input.purityId,
        itemCode: input.itemCode?.trim() || null,
        itemName: input.itemName?.trim() || null,
        denominationId: input.denominationId?.trim() || null,
        weightGrams: weight.toString(),
        ratePerGram: rate.toString(),
        makingCharge: bill.makingCharge,
        wastage: bill.wastage,
        discountAmount: bill.discountAmount,
        gstPct: bill.gstPct,
        gstAmount: bill.gstAmount,
        totalAmount: bill.totalAmount,
        paymentMode: input.paymentMode,
        pendingInvoice: input.pendingInvoice ?? false,
        paymentDone: false,
        deliveryDone,
        notes: input.notes || null,
        status: "DRAFT",
        rateType: isUnfixed ? "UNFIXED" : "FIXED",
        rateStatus: isUnfixed ? "UNFIXED" : "FIXED",
        provisionalRate: isUnfixed && input.ratePerGram ? input.ratePerGram : null,
        createdById: actorId,
      },
      { transaction: t }
    );

    // Money vouchers only when posting (see createAndPostPurchase) — drafts stay unpaid.
    if (paymentStatus !== "PENDING" && (input.cashAmount || input.bankAmount)) {
      throw new Error("Record cash/bank payment when posting the purchase (Save & Post), not on draft.");
    }

    await writeAudit(t, {
      action: "CREATE",
      entityType: "Purchase",
      entityId: purchase.id,
      actorId,
      purchaseId: purchase.id,
      metalId: input.metalId,
      purityId: input.purityId,
      nextState: {
        status: "DRAFT",
        invoiceNumber: purchase.invoiceNumber,
        pendingInvoice: purchase.pendingInvoice,
        deliveryDone,
        paymentStatus,
      },
      description: `Purchase draft created: ${purchase.invoiceNumber}`,
    });

    return purchase.get({ plain: true });
  });
  await syncSavedItemNames([input.itemName], actorId);
  return created;
}

/**
 * Create draft + post + optional cash/bank vouchers + delivery-gated stock — one transaction.
 */
export async function createAndPostPurchase(
  actorId: string,
  _actorRole: Role,
  input: CreatePurchaseInput,
) {
  await ensurePurchaseSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();
  const isUnfixed = input.rateType === "UNFIXED";
  const weight = new Decimal(input.weightGrams);
  const rate = input.ratePerGram ? new Decimal(input.ratePerGram) : new Decimal(0);

  if (weight.lessThanOrEqualTo(0)) throw new Error("Weight must be positive.");
  if (!isUnfixed && rate.lessThanOrEqualTo(0)) throw new Error("Rate must be positive.");

  const bill = purchaseBillFields({
    weightGrams: weight,
    ratePerGram: rate,
    makingCharge: input.makingCharge,
    wastage: input.wastage,
    discountAmount: input.discountAmount,
    gstPct: input.gstPct,
    gstAmount: input.gstAmount,
  });
  const deliveryDone = Boolean(input.deliveryDone);
  const derivedMode = validateCashBankSettlement({
    invoiceTotal: bill.totalAmount,
    cashAmount: input.cashAmount,
    bankAmount: input.bankAmount,
    creditUsed: input.creditUsed,
    writeOffAmount: input.writeOffAmount,
    waiveExcess: input.waiveExcess,
  }).paymentMode;

  const result = await runTransaction(async (t) => {
    await assertMetalActive(t, input.metalId);
    await assertPurityActive(t, input.purityId, input.metalId);
    await assertDenominationAvailable(t, input.denominationId?.trim(), input.metalId, input.purityId);

    const invoiceNumber = await resolveVoucherNumber(
      VOUCHER_PREFIX.PURCHASE,
      input.invoiceNumber,
      input.date,
      { transaction: t },
    );
    const bookedFor = await resolveBookedForTracking(
      t,
      input.bookedForCounterpartyId,
      input.bookedForName,
    );

    const purchase = await Purchase.create(
      {
        invoiceNumber,
        date: input.date,
        supplierName: input.supplierName,
        supplierContact: input.supplierContact || null,
        counterpartyId: input.counterpartyId || null,
        bookedForCounterpartyId: bookedFor.bookedForCounterpartyId,
        bookedForName: bookedFor.bookedForName,
        metalId: input.metalId,
        purityId: input.purityId,
        itemCode: input.itemCode?.trim() || null,
        itemName: input.itemName?.trim() || null,
        denominationId: input.denominationId?.trim() || null,
        weightGrams: weight.toString(),
        ratePerGram: rate.toString(),
        makingCharge: bill.makingCharge,
        wastage: bill.wastage,
        discountAmount: bill.discountAmount,
        gstPct: bill.gstPct,
        gstAmount: bill.gstAmount,
        totalAmount: bill.totalAmount,
        paymentMode: derivedMode,
        pendingInvoice: input.pendingInvoice ?? false,
        paymentDone: false,
        deliveryDone,
        notes: input.notes || null,
        status: "POSTED",
        rateType: isUnfixed ? "UNFIXED" : "FIXED",
        rateStatus: isUnfixed ? "UNFIXED" : "FIXED",
        provisionalRate: isUnfixed && input.ratePerGram ? input.ratePerGram : null,
        createdById: actorId,
      },
      { transaction: t },
    );

    if (deliveryDone) {
      await postPurchaseStockIn(t, purchase, actorId);
    }

    const { paymentStatus, vouchers } = await postPurchasePaymentLegs(t, {
      actorId,
      purchase,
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
      entityType: "Purchase",
      entityId: purchase.id,
      actorId,
      purchaseId: purchase.id,
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      nextState: {
        status: "POSTED",
        deliveryDone,
        paymentStatus,
        invoiceNumber: purchase.invoiceNumber,
        pendingInvoice: purchase.pendingInvoice,
      },
      description: `Purchase recorded: ${purchase.invoiceNumber}`,
    });

    const reloaded = await Purchase.findByPk(purchase.id, {
      include: [
        { model: Metal, as: "metal" },
        { model: Purity, as: "purity" },
        { model: Counterparty, as: "counterparty" },
        { model: Counterparty, as: "bookedForCounterparty", attributes: ["id", "name", "phone", "type"] },
      ],
      transaction: t,
    });
    return {
      purchase: reloaded!.get({ plain: true }),
      paymentVouchers: vouchers,
      paymentStatus,
    };
  });
  await syncSavedItemNames([input.itemName], actorId);
  return result;
}

// ---------------------------------------------------------------------------
// Post Purchase (DRAFT → POSTED)
// ---------------------------------------------------------------------------

export async function postPurchase(
  actorId: string,
  _actorRole: Role,
  purchaseId: string
) {
  return runTransaction(async (t) => {
    const purchase = await Purchase.findByPk(purchaseId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!purchase) {
      throw new Error(`Purchase ${purchaseId} not found.`);
    }

    if (purchase.status !== "DRAFT") {
      throw new Error(
        `Purchase ${purchaseId} is in status ${purchase.status} and cannot be posted.`
      );
    }

    // Validate metal/purity still active at posting time
    await assertMetalActive(t, purchase.metalId);
    await assertPurityActive(t, purchase.purityId, purchase.metalId);

    // Post invoice. Stock only when delivery is done (metal received).
    purchase.status = "POSTED";
    await purchase.save({ transaction: t });

    if (purchase.deliveryDone) {
      await postPurchaseStockIn(t, purchase, actorId);
    }

    await writeAudit(t, {
      action: "POST",
      entityType: "Purchase",
      entityId: purchaseId,
      actorId,
      purchaseId,
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      prevState: { status: "DRAFT" },
      nextState: {
        status: "POSTED",
        deliveryDone: purchase.deliveryDone,
        stockPosted: Boolean(purchase.deliveryDone),
      },
      description: purchase.deliveryDone
        ? `Purchase posted: ${purchase.invoiceNumber} +${new Decimal(purchase.weightGrams).toFixed(4)}g`
        : `Purchase posted: ${purchase.invoiceNumber} (delivery pending — no stock yet)`,
    });

    const reloaded = await Purchase.findByPk(purchaseId, {
      include: [
        { model: Metal, as: "metal" },
        { model: Purity, as: "purity" },
      ],
      transaction: t,
    });

    return reloaded!.get({ plain: true });
  });
}

// ---------------------------------------------------------------------------
// Cancel Purchase (POSTED → CANCELLED)
// ---------------------------------------------------------------------------

export async function cancelPurchase(
  actorId: string,
  actorRole: Role,
  purchaseId: string,
  reason: string,
  deleting = false,
) {
  return cancelPurchaseInStatus(actorId, actorRole, purchaseId, reason, "POSTED", deleting);
}

export async function deletePurchaseDraft(actorId: string, actorRole: Role, purchaseId: string, reason: string) {
  return cancelPurchaseInStatus(actorId, actorRole, purchaseId, reason, "DRAFT");
}

async function cancelPurchaseInStatus(
  actorId: string,
  actorRole: Role,
  purchaseId: string,
  reason: string,
  expectedStatus: "DRAFT" | "POSTED",
  deleting = false,
) {
  const deletingDraft = expectedStatus === "DRAFT";
  if (!deletingDraft && actorRole !== "ADMIN") {
    throw new UnauthorizedError("cancel purchase");
  }
  if (!reason?.trim()) {
    throw new Error(deletingDraft ? "Deletion reason is required." : "Cancellation reason is required.");
  }
  const prefix = deletingDraft ? DRAFT_DELETION_PREFIX : deleting ? TRADE_DELETION_PREFIX : "";
  const cancelReason = prefix + reason.trim();
  await ensurePurchaseSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();

  return runTransaction(async (t) => {
    const purchase = await Purchase.findByPk(purchaseId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!purchase) {
      throw new Error(`Purchase ${purchaseId} not found.`);
    }

    if (deleting && purchase.status === "CANCELLED") {
      if (!isDeletedTrade(purchase)) {
        const previousReason = purchase.cancelReason;
        await purchase.update({ cancelReason: TRADE_DELETION_PREFIX + reason.trim() }, { transaction: t });
        await writeAudit(t, {
          action: "UPDATE", entityType: "Purchase", entityId: purchaseId, actorId,
          prevState: { cancelReason: previousReason },
          nextState: { cancelReason: purchase.cancelReason },
          description: `Purchase deleted: ${purchase.invoiceNumber}`,
        });
      }
      return purchase.get({ plain: true });
    }
    if (purchase.status !== expectedStatus) {
      throw new Error(
        deletingDraft
          ? "Only draft purchases can be deleted."
          : `Only POSTED purchases can be cancelled. Current status: ${purchase.status}`,
      );
    }

    const hadStock = await purchaseHasStockIn(t, purchase.id);
    if (deletingDraft && hadStock) {
      throw new Error("This draft has stock movements and cannot be deleted.");
    }
    if (deletingDraft && actorRole !== "ADMIN") {
      const hasCredit = new Decimal(purchase.creditUsed || 0).gt(0) || new Decimal(purchase.excessCredit || 0).gt(0);
      if (hasCredit || (await sumLinkedPayments({ purchaseId: purchase.id }, t)).gt(0)) {
        throw new UnauthorizedError("delete a purchase draft with payments or credit");
      }
    }
    if (hadStock) {
      await assertSufficientStock(
        t,
        purchase.metalId,
        purchase.purityId,
        new Decimal(purchase.weightGrams),
      );
    }

    await reverseCreditForWhereInTransaction(t, {
      where: { purchaseId: purchase.id },
      actorId,
      purchaseId: purchase.id,
      reference: purchase.invoiceNumber,
      reason: cancelReason,
    });
    await reverseWriteOffsForWhereInTransaction(t, { purchaseId: purchase.id }, actorId, cancelReason);

    // 1. Mark CANCELLED
    purchase.status = "CANCELLED";
    purchase.cancelReason = cancelReason;
    purchase.cancelledAt = new Date();
    purchase.pendingInvoice = false;
    purchase.paymentDone = false;
    purchase.deliveryDone = false;
    await purchase.save({ transaction: t });

    await cancelPostedPaymentsInTransaction(t, actorId, cancelReason, {
      linkedPurchaseId: purchase.id,
    });

    // 2. Reverse stock only if metal was previously received
    if (hadStock) {
      const cancelWeight = new Decimal(purchase.weightGrams).negated();
      await StockMovement.create(
        {
          metalId: purchase.metalId,
          purityId: purchase.purityId,
          movementType: "PURCHASE_CANCEL",
          weightGrams: cancelWeight.toString(),
          purchaseId: purchase.id,
          createdById: actorId,
          reference: `Cancel of purchase ${purchase.invoiceNumber}: ${reason}`,
        },
        { transaction: t },
      );
    }

    // 3. Audit
    await writeAudit(t, {
      action: "CANCEL",
      entityType: "Purchase",
      entityId: purchaseId,
      actorId,
      purchaseId,
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      prevState: { status: expectedStatus },
      nextState: { status: "CANCELLED", cancelReason },
      description: `${deletingDraft ? "Purchase draft deleted" : deleting ? "Purchase deleted" : "Purchase cancelled"}: ${purchase.invoiceNumber}. Reason: ${reason.trim()}`,
    });

    return purchase.get({ plain: true });
  });
}

// ---------------------------------------------------------------------------
// Pending invoice (bank purchases only)
// ---------------------------------------------------------------------------

export async function setPurchasePendingInvoice(
  actorId: string,
  _actorRole: Role,
  purchaseId: string,
  pendingInvoice: boolean
) {
  return runTransaction(async (t) => {
    const purchase = await Purchase.findByPk(purchaseId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!purchase) throw new Error(`Purchase ${purchaseId} not found.`);
    if (purchase.status === "CANCELLED") {
      throw new Error("A cancelled purchase cannot be marked as a pending invoice.");
    }
    const previous = purchase.pendingInvoice;
    purchase.pendingInvoice = pendingInvoice;
    await purchase.save({ transaction: t });

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Purchase",
      entityId: purchase.id,
      actorId,
      purchaseId: purchase.id,
      prevState: { pendingInvoice: previous },
      nextState: { pendingInvoice },
      description: pendingInvoice
        ? `Purchase ${purchase.invoiceNumber} marked as pending invoice`
        : `Purchase ${purchase.invoiceNumber} cleared from pending invoice`,
    });

    return purchase.get({ plain: true });
  });
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function getPurchase(id: string) {
  await ensurePurchaseSchema();
  await ensurePartyCreditSchema();
  const purchase = await Purchase.findByPk(id, {
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: Counterparty, as: "counterparty" },
      { model: Counterparty, as: "bookedForCounterparty", attributes: ["id", "name", "phone", "type"] },
      { model: User, as: "createdBy" },
    ],
  });
  if (!purchase) throw new Error(`Purchase ${id} not found.`);
  return purchase.get({ plain: true });
}

export async function listPurchases(opts?: {
  metalId?: string;
  purityId?: string;
  status?: TransactionStatus;
}) {
  await ensurePurchaseSchema();
  await ensurePartyCreditSchema();
  const where: any = {};
  if (opts?.metalId) where.metalId = opts.metalId;
  if (opts?.purityId) where.purityId = opts.purityId;
  if (opts?.status) where.status = opts.status;

  const purchases = await Purchase.findAll({
    where,
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: Counterparty, as: "counterparty" },
      { model: Counterparty, as: "bookedForCounterparty", attributes: ["id", "name", "phone", "type"] },
      { model: User, as: "createdBy", attributes: ["id", "name", "email"] },
      { model: User, as: "fixedBy", attributes: ["id", "name", "email"] },
    ],
    order: [["date", "DESC"]],
  });

  return purchases.filter((purchase) => !isDeletedTrade(purchase)).map((p) => p.get({ plain: true }));
}

export async function listPendingInvoicePurchases(filters?: {
  dateFrom?: string;
  dateTo?: string;
  metalId?: string;
  purityId?: string;
  search?: string;
}) {
  await ensurePurchaseSchema();
  await ensurePartyCreditSchema();
  const where: any = {
    pendingInvoice: true,
    status: "POSTED",
  };

  if (filters?.dateFrom || filters?.dateTo) {
    where.date = {};
    if (filters.dateFrom) where.date[Op.gte] = shopDayStart(filters.dateFrom);
    if (filters.dateTo) where.date[Op.lte] = shopDayEnd(filters.dateTo);
  }
  if (filters?.metalId) where.metalId = filters.metalId;
  if (filters?.purityId) where.purityId = filters.purityId;
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { invoiceNumber: { [Op.like]: q } },
      { supplierName: { [Op.like]: q } },
    ];
  }

  const purchases = await Purchase.findAll({
    where,
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: Counterparty, as: "counterparty" },
    ],
    order: [["date", "DESC"]],
  });

  return purchases.map((p) => p.get({ plain: true }));
}

// ---------------------------------------------------------------------------
// Update purchase (full edit) + fulfillment status
// ---------------------------------------------------------------------------

export interface UpdatePurchaseInput {
  invoiceNumber?: string;
  date?: Date;
  supplierName?: string;
  supplierContact?: string | null;
  counterpartyId?: string | null;
  bookedForCounterpartyId?: string | null;
  bookedForName?: string | null;
  metalId?: string;
  purityId?: string;
  itemCode?: string | null;
  itemName?: string | null;
  denominationId?: string | null;
  weightGrams?: string;
  ratePerGram?: string;
  settlementRevision?: string;
  makingCharge?: string | null;
  wastage?: string | null;
  discountAmount?: string | null;
  gstPct?: string | null;
  gstAmount?: string | null;
  rateType?: "FIXED" | "UNFIXED";
  paymentMode?: PaymentMode;
  notes?: string | null;
  paymentDone?: boolean;
  deliveryDone?: boolean;
  pendingInvoice?: boolean;
  /** When recording extra money from register/edit */
  paymentStatus?: InvoicePaymentStatus;
  cashAmount?: string;
  bankAmount?: string;
  creditUsed?: string;
  creditBook?: PartyCreditBook;
  writeOffAmount?: string;
  waiveExcess?: boolean;
  bankAccountId?: string;
}

export async function updatePurchase(
  actorId: string,
  actorRole: Role,
  purchaseId: string,
  input: UpdatePurchaseInput,
) {
  await ensurePurchaseSchema();
  await ensurePaymentSchema();
  await ensurePartyCreditSchema();
  const result = await runTransaction(async (t) => {
    const purchase = await Purchase.findByPk(purchaseId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!purchase) throw new Error(`Purchase ${purchaseId} not found.`);
    if (purchase.status === "CANCELLED") {
      throw new Error("Cannot edit a cancelled purchase.");
    }

    const prev = { ...purchase.get({ plain: true }) };
    if (input.settlementRevision !== undefined) {
      await clearRecordedTradeSettlement(t, {
        trade: "purchase", document: purchase, book: "RECEIVABLE", actorId,
        role: actorRole, reference: purchase.invoiceNumber, revision: input.settlementRevision,
      });
    }
    const isDraft = purchase.status === "DRAFT";
    const rateLocked = purchase.rateStatus === "FIXED";
    const wantsMetalEdit =
      input.metalId != null || input.purityId != null || input.weightGrams != null;
    let stockReposted = false;

    if (input.invoiceNumber != null && input.invoiceNumber.trim() !== purchase.invoiceNumber) {
      purchase.invoiceNumber = await resolveVoucherNumber(
        VOUCHER_PREFIX.PURCHASE,
        input.invoiceNumber,
        input.date ?? purchase.date,
        { transaction: t, exclude: { table: "purchase", id: purchase.id } },
      );
    }
    if (input.date != null) purchase.date = input.date;
    if (input.supplierName != null) purchase.supplierName = input.supplierName.trim();
    if (input.supplierContact !== undefined) {
      purchase.supplierContact = input.supplierContact?.trim() || null;
    }
    if (input.counterpartyId !== undefined) {
      purchase.counterpartyId = input.counterpartyId || null;
    }
    if (input.bookedForCounterpartyId !== undefined || input.bookedForName !== undefined) {
      const bookedFor = await resolveBookedForTracking(
        t,
        input.bookedForCounterpartyId !== undefined
          ? input.bookedForCounterpartyId
          : purchase.bookedForCounterpartyId,
        input.bookedForCounterpartyId !== undefined && input.bookedForName === undefined
          ? undefined
          : input.bookedForName,
      );
      purchase.bookedForCounterpartyId = bookedFor.bookedForCounterpartyId;
      purchase.bookedForName = bookedFor.bookedForName;
    }
    if (input.paymentMode != null) purchase.paymentMode = input.paymentMode;
    if (input.notes !== undefined) purchase.notes = input.notes?.trim() || null;
    if (input.makingCharge !== undefined) {
      const making = input.makingCharge ? new Decimal(input.makingCharge) : new Decimal(0);
      if (making.lt(0)) throw new Error("Making charge cannot be negative.");
      purchase.makingCharge = making.gt(0) ? making.toFixed(2) : null;
    }
    if (input.wastage !== undefined) {
      const wastage = input.wastage ? new Decimal(input.wastage) : new Decimal(0);
      if (wastage.lt(0)) throw new Error("Wastage cannot be negative.");
      purchase.wastage = wastage.gt(0) ? wastage.toFixed(2) : null;
    }
    if (input.discountAmount !== undefined) {
      const discount = input.discountAmount ? new Decimal(input.discountAmount) : new Decimal(0);
      if (discount.lt(0)) throw new Error("Discount cannot be negative.");
      purchase.discountAmount = discount.gt(0) ? discount.toFixed(2) : null;
    }
    if (input.gstPct !== undefined) {
      const pct = input.gstPct ? new Decimal(input.gstPct) : new Decimal(0);
      if (pct.lt(0) || pct.gt(100)) throw new Error("GST % must be between 0 and 100.");
      purchase.gstPct = pct.gt(0) ? pct.toFixed(2) : null;
    }
    if (input.gstAmount !== undefined) {
      const gst = input.gstAmount ? new Decimal(input.gstAmount) : new Decimal(0);
      if (gst.lt(0)) throw new Error("GST amount cannot be negative.");
      purchase.gstAmount = gst.gt(0) ? gst.toFixed(2) : null;
    }
    if (input.paymentDone != null) {
      const rawPaid = await sumLinkedPayments({ purchaseId: purchase.id }, t);
      const waivedOnDoc = await sumDocWaivedExcess(
        { purchaseId: purchase.id, book: "RECEIVABLE" },
        t,
      );
      const paid = Decimal.max(0, rawPaid.minus(purchase.excessCredit || 0).minus(waivedOnDoc))
        .plus(purchase.creditUsed || 0)
        .plus(purchase.writeOffAmount || 0);
      const total = new Decimal(purchase.totalAmount || 0);
      if (input.paymentDone) {
        if (total.gt(0) && paid.plus(0.009).lt(total)) {
          throw new Error(
            "Mark fully paid only when linked payment vouchers cover the invoice total.",
          );
        }
        if (paid.lte(0) && total.gt(0)) {
          throw new Error(
            "Record cash/bank payment vouchers before marking fully paid.",
          );
        }
      } else if (paid.plus(0.009).gte(total) && total.gt(0)) {
        throw new Error(
          "Linked vouchers already cover this invoice — reverse payments to mark pending/partial.",
        );
      }
      purchase.paymentDone = input.paymentDone;
    }
    const hadStock = !isDraft && await purchaseHasStockIn(t, purchase.id);
    if (hadStock && input.deliveryDone === false) {
      throw new Error("Metal already received into stock. Cancel the purchase to reverse stock.");
    }
    purchase.deliveryDone = hadStock || (input.deliveryDone ?? purchase.deliveryDone);
    if (input.pendingInvoice != null) purchase.pendingInvoice = input.pendingInvoice;
    if (input.itemCode !== undefined) purchase.itemCode = input.itemCode?.trim() || null;
    if (input.itemName !== undefined) purchase.itemName = input.itemName?.trim() || null;
    if (input.denominationId !== undefined) {
      const nextDenomination = input.denominationId?.trim() || null;
      if (nextDenomination !== purchase.denominationId) {
        await assertDenominationAvailable(
          t, nextDenomination, input.metalId || purchase.metalId, input.purityId || purchase.purityId,
        );
      }
      purchase.denominationId = nextDenomination;
    }

    // Metal / purity / weight: draft any staff; posted ADMIN with stock reverse→repost
    if (wantsMetalEdit) {
      if (!isDraft && actorRole !== "ADMIN") {
        throw new UnauthorizedError("change metal, purity, or weight on a posted purchase");
      }
      const nextMetalId = input.metalId || purchase.metalId;
      const nextPurityId = input.purityId || purchase.purityId;
      const nextWeight =
        input.weightGrams != null
          ? new Decimal(input.weightGrams)
          : new Decimal(purchase.weightGrams);
      if (nextWeight.lessThanOrEqualTo(0)) throw new Error("Weight must be positive.");
      await assertMetalActive(t, nextMetalId);
      await assertPurityActive(t, nextPurityId, nextMetalId);

      const metalChanged =
        nextMetalId !== purchase.metalId ||
        nextPurityId !== purchase.purityId ||
        !nextWeight.equals(new Decimal(purchase.weightGrams));

      if (metalChanged && hadStock) {
        stockReposted = await reversePurchaseStockIn(
          t,
          purchase,
          actorId,
          "metal/purity/weight correction",
        );
      }

      purchase.metalId = nextMetalId;
      purchase.purityId = nextPurityId;
      purchase.weightGrams = nextWeight.toString();
    }

    if (isDraft) {
      // Rate type only before first fix; cannot un-fix a fixed rate
      if (input.rateType === "UNFIXED" && rateLocked) {
        throw new Error("Rate is already fixed and cannot be changed.");
      }
      if (input.rateType === "UNFIXED" && !rateLocked) {
        purchase.rateType = "UNFIXED";
        purchase.rateStatus = "UNFIXED";
      }
      if (input.rateType === "FIXED" && !rateLocked) {
        purchase.rateType = "FIXED";
        purchase.rateStatus = "FIXED";
      }
    }

    if (input.ratePerGram != null) {
      const rate = new Decimal(input.ratePerGram || 0);
      if (!rate.isFinite() || rate.lt(0)) throw new Error("Rate must be a non-negative number.");
      if (purchase.rateStatus === "FIXED" && rate.lte(0)) throw new Error("Rate must be positive.");
      purchase.ratePerGram = rate.toFixed(4);
      if (purchase.rateStatus === "UNFIXED") {
        purchase.provisionalRate = rate.gt(0) ? rate.toFixed(4) : null;
      }
    }

    const bill = purchaseBillFields({
      weightGrams: purchase.weightGrams,
      ratePerGram: purchase.ratePerGram || 0,
      makingCharge: purchase.makingCharge,
      wastage: purchase.wastage,
      discountAmount: purchase.discountAmount,
      gstPct: purchase.gstPct,
      gstAmount:
        input.gstAmount !== undefined
          ? purchase.gstAmount
          : input.gstPct !== undefined
            ? undefined
            : gstOverrideForEdit(prev),
    });
    purchase.makingCharge = bill.makingCharge;
    purchase.wastage = bill.wastage;
    purchase.discountAmount = bill.discountAmount;
    purchase.gstPct = bill.gstPct;
    purchase.gstAmount = bill.gstAmount;
    purchase.totalAmount = bill.totalAmount;

    if (input.settlementRevision === undefined && (
      !new Decimal(prev.totalAmount).eq(purchase.totalAmount) || prev.counterpartyId !== purchase.counterpartyId
    )) {
      const corrected = await reconcileTradePriceCorrection(t, {
        trade: "purchase", document: prev, book: "RECEIVABLE", nextBook: "RECEIVABLE",
        nextPartyId: purchase.counterpartyId, total: purchase.totalAmount,
        actorId, reference: purchase.invoiceNumber, date: purchase.date,
      });
      if (corrected) purchase.set(corrected);
    }

    await purchase.save({ transaction: t });
    if (!isDraft) await syncLinkedPaymentDates(t, { purchaseId: purchase.id }, purchase.date);

    if (!isDraft && purchase.deliveryDone &&
        (stockReposted || (!hadStock && (input.deliveryDone || wantsMetalEdit)))) {
      await postPurchaseStockIn(t, purchase, actorId);
    }

    let paymentVouchers: PostedPaymentVoucher[] = [];
    const hasSettlement =
      new Decimal(input.cashAmount || 0).gt(0) ||
      new Decimal(input.bankAmount || 0).gt(0) ||
      new Decimal(input.creditUsed || 0).gt(0) ||
      new Decimal(input.writeOffAmount || 0).gt(0) ||
      Boolean(input.waiveExcess);
    if (hasSettlement) {
      const legs = await postPurchasePaymentLegs(t, {
        actorId,
        purchase,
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
      await refreshInvoicePaymentDoneFlag(t, purchase.id, null);
    }

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Purchase",
      entityId: purchase.id,
      actorId,
      purchaseId: purchase.id,
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      prevState: {
        invoiceNumber: prev.invoiceNumber,
        paymentDone: prev.paymentDone,
        deliveryDone: prev.deliveryDone,
        pendingInvoice: prev.pendingInvoice,
        ratePerGram: prev.ratePerGram,
        totalAmount: prev.totalAmount,
        metalId: prev.metalId,
        purityId: prev.purityId,
        weightGrams: prev.weightGrams,
      },
      nextState: {
        invoiceNumber: purchase.invoiceNumber,
        paymentDone: purchase.paymentDone,
        deliveryDone: purchase.deliveryDone,
        pendingInvoice: purchase.pendingInvoice,
        ratePerGram: purchase.ratePerGram,
        totalAmount: purchase.totalAmount,
        makingCharge: purchase.makingCharge,
        metalId: purchase.metalId,
        purityId: purchase.purityId,
        weightGrams: purchase.weightGrams,
        stockReposted,
        settlementCorrected: input.settlementRevision !== undefined,
      },
      description: `Purchase updated: ${purchase.invoiceNumber}`,
    });

    const reloaded = await Purchase.findByPk(purchase.id, {
      include: [
        { model: Metal, as: "metal" },
        { model: Purity, as: "purity" },
        { model: Counterparty, as: "counterparty" },
        { model: Counterparty, as: "bookedForCounterparty", attributes: ["id", "name", "phone", "type"] },
        { model: User, as: "createdBy", attributes: ["id", "name", "email"] },
        { model: User, as: "fixedBy", attributes: ["id", "name", "email"] },
      ],
      transaction: t,
    });
    return {
      purchase: reloaded!.get({ plain: true }),
      paymentVouchers,
    };
  });
  if (input.itemName !== undefined) {
    await syncSavedItemNames([input.itemName], actorId);
  }
  const [summarized] = await attachPurchasePaymentSummaries([result.purchase]);
  return {
    purchase: summarized,
    paymentVouchers: result.paymentVouchers,
  };
}

export async function updatePurchaseFulfillment(
  actorId: string,
  actorRole: Role,
  purchaseId: string,
  paymentDone: boolean,
  deliveryDone: boolean,
) {
  const result = await updatePurchase(actorId, actorRole, purchaseId, {
    paymentDone,
    deliveryDone,
  });
  return result.purchase;
}

// ---------------------------------------------------------------------------
// Fix Rate (UNFIXED → FIXED)
// ---------------------------------------------------------------------------

export async function fixPurchaseRate(
  actorId: string,
  _actorRole: Role,
  purchaseId: string,
  fixedRatePerGram: string,
  fixingNotes?: string
) {
  const rate = new Decimal(fixedRatePerGram);
  if (rate.lessThanOrEqualTo(0)) throw new Error("Fixed rate must be positive.");

  return runTransaction(async (t) => {
    const purchase = await Purchase.findByPk(purchaseId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!purchase) throw new Error(`Purchase ${purchaseId} not found.`);
    if (purchase.status === "CANCELLED") {
      throw new Error("Cannot fix rate on a cancelled purchase.");
    }
    if (purchase.rateStatus === "FIXED") {
      throw new Error(`Rate is already fixed for purchase ${purchase.invoiceNumber}.`);
    }

    const bill = purchaseBillFields({
      weightGrams: purchase.weightGrams,
      ratePerGram: rate,
      makingCharge: purchase.makingCharge,
      wastage: purchase.wastage,
      discountAmount: purchase.discountAmount,
      gstPct: purchase.gstPct,
      gstAmount: purchase.gstAmount,
    });
    const oldRate = purchase.ratePerGram;

    purchase.ratePerGram = rate.toString();
    purchase.makingCharge = bill.makingCharge;
    purchase.wastage = bill.wastage;
    purchase.discountAmount = bill.discountAmount,
    purchase.gstPct = bill.gstPct;
    purchase.gstAmount = bill.gstAmount;
    purchase.totalAmount = bill.totalAmount;
    purchase.rateStatus = "FIXED";
    purchase.fixedAt = new Date();
    purchase.fixedById = actorId;
    purchase.fixingNotes = fixingNotes?.trim() || null;
    await purchase.save({ transaction: t });
    await refreshInvoicePaymentDoneFlag(t, purchase.id, null);

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Purchase",
      entityId: purchase.id,
      actorId,
      purchaseId: purchase.id,
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      prevState: { rateStatus: "UNFIXED", ratePerGram: oldRate },
      nextState: {
        rateStatus: "FIXED",
        ratePerGram: rate.toString(),
        totalAmount: bill.totalAmount,
      },
      description: `Rate fixed for purchase ${purchase.invoiceNumber} @ ₹${rate.toFixed(2)}/g. Final Amount: ₹${bill.totalAmount}`,
    });

    return purchase.get({ plain: true });
  });
}

/** Attach amountPaid + paymentStatus for register/UI. */
export async function attachPurchasePaymentSummaries<
  T extends {
    id: string;
    totalAmount: string | number;
    paymentDone?: boolean;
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
      where: { linkedPurchaseId: { [Op.in]: ids }, status: "POSTED" },
      attributes: ["linkedPurchaseId", "amount", "paymentMode"],
    }),
    sumDocWaivedExcessMap("purchaseId", ids, "RECEIVABLE"),
  ]);
  const paidMap = new Map<string, Decimal>();
  const cashMap = new Map<string, Decimal>();
  const bankMap = new Map<string, Decimal>();
  for (const p of payments) {
    const id = p.linkedPurchaseId!;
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
    const paymentStatus = paymentStatusFromAmounts(row.totalAmount, amountPaid);
    return {
      ...row,
      amountPaid,
      cashAmount: (cashMap.get(row.id) || new Decimal(0)).toFixed(2),
      bankAmount: (bankMap.get(row.id) || new Decimal(0)).toFixed(2),
      paymentStatus,
      creditUsed: creditUsedDec.toFixed(2),
      excessCredit: excessCreditDec.toFixed(2),
      excessWaived: excessWaivedDec.toFixed(2),
      writeOffAmount: writeOffDec.toFixed(2),
    };
  });
}

