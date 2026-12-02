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
 * The totalAmount is always server-derived: weightGrams × ratePerGram.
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
import { assertMetalActive, assertPurityActive } from "./master-service";
import { assertSufficientStock, UnauthorizedError } from "./stock-service";
import { cancelPostedPaymentsInTransaction } from "./payment-service";
import type { Role, PaymentMode, TransactionStatus } from "@/backend/db/types";
import { resolveVoucherNumber } from "@/shared/voucher/generate-voucher-number";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";

// ---------------------------------------------------------------------------
// Input Types
// ---------------------------------------------------------------------------

export interface CreatePurchaseInput {
  invoiceNumber: string;
  date: Date;
  supplierName: string;
  supplierContact?: string;
  counterpartyId?: string;
  metalId: string;
  purityId: string;
  /** Passed as string to preserve Decimal precision */
  weightGrams: string;
  /** Passed as string to preserve Decimal precision */
  ratePerGram: string;
  paymentMode: PaymentMode;
  notes?: string;
  rateType?: "FIXED" | "UNFIXED";
  provisionalRate?: string;
}

// ---------------------------------------------------------------------------
// Create Purchase (DRAFT)
// ---------------------------------------------------------------------------

export async function createPurchase(
  actorId: string,
  _actorRole: Role,
  input: CreatePurchaseInput
) {
  const isUnfixed = input.rateType === "UNFIXED";
  const weight = new Decimal(input.weightGrams);
  const rate = input.ratePerGram ? new Decimal(input.ratePerGram) : new Decimal(0);

  if (weight.lessThanOrEqualTo(0)) throw new Error("Weight must be positive.");
  if (!isUnfixed && rate.lessThanOrEqualTo(0)) throw new Error("Rate must be positive.");

  // Server-derived total — never trust client-supplied total
  const total = weight.times(rate).toDecimalPlaces(2);

  return runTransaction(async (t) => {
    // Validate metal/purity are active (must hold for new transactions)
    await assertMetalActive(t, input.metalId);
    await assertPurityActive(t, input.purityId, input.metalId);

    const invoiceNumber = await resolveVoucherNumber(
      VOUCHER_PREFIX.PURCHASE,
      input.invoiceNumber,
      input.date,
      { transaction: t },
    );

    const purchase = await Purchase.create(
      {
        invoiceNumber,
        date: input.date,
        supplierName: input.supplierName,
        supplierContact: input.supplierContact || null,
        counterpartyId: input.counterpartyId || null,
        metalId: input.metalId,
        purityId: input.purityId,
        weightGrams: weight.toString(),
        ratePerGram: rate.toString(),
        totalAmount: total.toString(),
        paymentMode: input.paymentMode,
        pendingInvoice: false,
        paymentDone: false,
        deliveryDone: false,
        notes: input.notes || null,
        status: "DRAFT",
        rateType: isUnfixed ? "UNFIXED" : "FIXED",
        rateStatus: isUnfixed ? "UNFIXED" : "FIXED",
        provisionalRate: isUnfixed && input.ratePerGram ? input.ratePerGram : null,
        createdById: actorId,
      },
      { transaction: t }
    );

    await writeAudit(t, {
      action: "CREATE",
      entityType: "Purchase",
      entityId: purchase.id,
      actorId,
      purchaseId: purchase.id,
      metalId: input.metalId,
      purityId: input.purityId,
      nextState: { status: "DRAFT", invoiceNumber: purchase.invoiceNumber },
      description: `Purchase draft created: ${purchase.invoiceNumber}`,
    });

    return purchase.get({ plain: true });
  });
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

    // 1. Update Purchase status — posting receives metal into vault
    purchase.status = "POSTED";
    purchase.deliveryDone = true;
    await purchase.save({ transaction: t });

    // 2. Create append-only StockMovement (positive = stock in)
    await StockMovement.create(
      {
        metalId: purchase.metalId,
        purityId: purchase.purityId,
        movementType: "PURCHASE",
        weightGrams: purchase.weightGrams, // positive
        purchaseId: purchase.id,
        createdById: actorId,
        reference: `Purchase ${purchase.invoiceNumber}`,
      },
      { transaction: t }
    );

    // 3. Audit
    await writeAudit(t, {
      action: "POST",
      entityType: "Purchase",
      entityId: purchaseId,
      actorId,
      purchaseId,
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      prevState: { status: "DRAFT" },
      nextState: { status: "POSTED" },
      description: `Purchase posted: ${purchase.invoiceNumber} +${new Decimal(purchase.weightGrams).toFixed(4)}g`,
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
  reason: string
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("cancel purchase");
  }
  if (!reason?.trim()) throw new Error("Cancellation reason is required.");

  return runTransaction(async (t) => {
    const purchase = await Purchase.findByPk(purchaseId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!purchase) {
      throw new Error(`Purchase ${purchaseId} not found.`);
    }

    if (purchase.status !== "POSTED") {
      throw new Error(
        `Only POSTED purchases can be cancelled. Current status: ${purchase.status}`
      );
    }

    const cancelWeight = new Decimal(purchase.weightGrams).negated();
    await assertSufficientStock(
      t,
      purchase.metalId,
      purchase.purityId,
      new Decimal(purchase.weightGrams),
    );

    // 1. Mark CANCELLED
    purchase.status = "CANCELLED";
    purchase.cancelReason = reason.trim();
    purchase.cancelledAt = new Date();
    purchase.pendingInvoice = false;
    purchase.paymentDone = false;
    await purchase.save({ transaction: t });

    await cancelPostedPaymentsInTransaction(t, actorId, reason.trim(), {
      linkedPurchaseId: purchase.id,
    });

    // 2. Reversing movement (negative = stock out)
    await StockMovement.create(
      {
        metalId: purchase.metalId,
        purityId: purchase.purityId,
        movementType: "PURCHASE_CANCEL",
        weightGrams: cancelWeight.toString(), // negative
        purchaseId: purchase.id,
        createdById: actorId,
        reference: `Cancel of purchase ${purchase.invoiceNumber}: ${reason}`,
      },
      { transaction: t }
    );

    // 3. Audit
    await writeAudit(t, {
      action: "CANCEL",
      entityType: "Purchase",
      entityId: purchaseId,
      actorId,
      purchaseId,
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      prevState: { status: "POSTED" },
      nextState: { status: "CANCELLED", cancelReason: reason },
      description: `Purchase cancelled: ${purchase.invoiceNumber}. Reason: ${reason}`,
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
    if (purchase.paymentMode !== "BANK_TRANSFER") {
      throw new Error("Pending invoice applies to bank purchases only.");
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
  const purchase = await Purchase.findByPk(id, {
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: Counterparty, as: "counterparty" },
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
      { model: User, as: "createdBy", attributes: ["id", "name", "email"] },
      { model: User, as: "fixedBy", attributes: ["id", "name", "email"] },
    ],
    order: [["date", "DESC"]],
  });

  return purchases.map((p) => p.get({ plain: true }));
}

export async function listPendingInvoicePurchases(filters?: {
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
  metalId?: string;
  purityId?: string;
  weightGrams?: string;
  /** Only applied when rate is still UNFIXED */
  ratePerGram?: string;
  rateType?: "FIXED" | "UNFIXED";
  paymentMode?: PaymentMode;
  notes?: string | null;
  paymentDone?: boolean;
  deliveryDone?: boolean;
  pendingInvoice?: boolean;
}

export async function updatePurchase(
  actorId: string,
  _actorRole: Role,
  purchaseId: string,
  input: UpdatePurchaseInput,
) {
  return runTransaction(async (t) => {
    const purchase = await Purchase.findByPk(purchaseId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!purchase) throw new Error(`Purchase ${purchaseId} not found.`);
    if (purchase.status === "CANCELLED") {
      throw new Error("Cannot edit a cancelled purchase.");
    }

    const prev = purchase.get({ plain: true });
    const isDraft = purchase.status === "DRAFT";
    const rateLocked = purchase.rateStatus === "FIXED";

    if (input.invoiceNumber != null) {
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
    if (input.paymentMode != null) purchase.paymentMode = input.paymentMode;
    if (input.notes !== undefined) purchase.notes = input.notes?.trim() || null;
    if (input.paymentDone != null) {
      if (input.paymentDone) {
        const linked = await Payment.count({
          where: { linkedPurchaseId: purchase.id, status: "POSTED" },
          transaction: t,
        });
        if (linked === 0) {
          throw new Error(
            "Mark paid only after a posted payment is linked to this purchase on Payments.",
          );
        }
      }
      purchase.paymentDone = input.paymentDone;
    }
    if (input.deliveryDone != null) {
      if (purchase.status === "POSTED" && input.deliveryDone === false) {
        throw new Error(
          "Posted purchases keep delivery done (stock already received). Cancel the purchase to reverse stock.",
        );
      }
      if (purchase.status === "POSTED") {
        purchase.deliveryDone = true;
      } else {
        purchase.deliveryDone = input.deliveryDone;
      }
    }
    if (input.pendingInvoice != null) purchase.pendingInvoice = input.pendingInvoice;

    // Metal / purity / weight only while draft (stock not yet posted)
    if (isDraft) {
      const nextMetalId = input.metalId || purchase.metalId;
      const nextPurityId = input.purityId || purchase.purityId;
      if (input.metalId || input.purityId) {
        await assertMetalActive(t, nextMetalId);
        await assertPurityActive(t, nextPurityId, nextMetalId);
        purchase.metalId = nextMetalId;
        purchase.purityId = nextPurityId;
      }
      if (input.weightGrams != null) {
        const weight = new Decimal(input.weightGrams);
        if (weight.lessThanOrEqualTo(0)) throw new Error("Weight must be positive.");
        purchase.weightGrams = weight.toString();
      }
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
    } else if (input.metalId || input.purityId || input.weightGrams) {
      throw new Error("Metal, purity, and weight can only be edited on draft purchases.");
    }

    // Rate: locked forever once FIXED
    if (input.ratePerGram != null) {
      if (rateLocked || purchase.rateStatus === "FIXED") {
        throw new Error("Rate is already fixed and cannot be changed.");
      }
      const rate = new Decimal(input.ratePerGram);
      if (purchase.rateType === "FIXED" && rate.lessThanOrEqualTo(0)) {
        throw new Error("Rate must be positive.");
      }
      if (rate.lessThan(0)) throw new Error("Rate cannot be negative.");
      purchase.ratePerGram = rate.toString();
      if (purchase.rateStatus === "UNFIXED") {
        purchase.provisionalRate = rate.greaterThan(0) ? rate.toString() : null;
      }
    }

    const weight = new Decimal(purchase.weightGrams);
    const rate = new Decimal(purchase.ratePerGram || 0);
    purchase.totalAmount = weight.times(rate).toDecimalPlaces(2).toString();

    await purchase.save({ transaction: t });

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
        ratePerGram: prev.ratePerGram,
      },
      nextState: {
        invoiceNumber: purchase.invoiceNumber,
        paymentDone: purchase.paymentDone,
        deliveryDone: purchase.deliveryDone,
        ratePerGram: purchase.ratePerGram,
        totalAmount: purchase.totalAmount,
      },
      description: `Purchase updated: ${purchase.invoiceNumber}`,
    });

    const reloaded = await Purchase.findByPk(purchase.id, {
      include: [
        { model: Metal, as: "metal" },
        { model: Purity, as: "purity" },
        { model: Counterparty, as: "counterparty" },
        { model: User, as: "createdBy", attributes: ["id", "name", "email"] },
      ],
      transaction: t,
    });
    return reloaded!.get({ plain: true });
  });
}

export async function updatePurchaseFulfillment(
  actorId: string,
  actorRole: Role,
  purchaseId: string,
  paymentDone: boolean,
  deliveryDone: boolean,
) {
  return updatePurchase(actorId, actorRole, purchaseId, { paymentDone, deliveryDone });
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

    const weight = new Decimal(purchase.weightGrams);
    const newTotal = weight.times(rate).toDecimalPlaces(2);
    const oldRate = purchase.ratePerGram;

    purchase.ratePerGram = rate.toString();
    purchase.totalAmount = newTotal.toString();
    purchase.rateStatus = "FIXED";
    purchase.fixedAt = new Date();
    purchase.fixedById = actorId;
    purchase.fixingNotes = fixingNotes?.trim() || null;
    await purchase.save({ transaction: t });

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Purchase",
      entityId: purchase.id,
      actorId,
      purchaseId: purchase.id,
      metalId: purchase.metalId,
      purityId: purchase.purityId,
      prevState: { rateStatus: "UNFIXED", ratePerGram: oldRate },
      nextState: { rateStatus: "FIXED", ratePerGram: rate.toString(), totalAmount: newTotal.toString() },
      description: `Rate fixed for purchase ${purchase.invoiceNumber} @ ₹${rate.toFixed(2)}/g. Final Amount: ₹${newTotal.toFixed(2)}`,
    });

    return purchase.get({ plain: true });
  });
}

