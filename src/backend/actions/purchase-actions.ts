"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/backend/auth/session";
import {
  createPurchase,
  createAndPostPurchase,
  postPurchase,
  cancelPurchase,
  deletePurchaseDraft,
  setPurchasePendingInvoice,
  updatePurchase,
} from "@/backend/services/purchase-service";
import {
  CreatePurchaseSchema,
  CancelTransactionSchema,
  UpdatePurchaseSchema,
} from "@/backend/validations/purchase";
import { flagsFromFulfillmentKey } from "@/shared/utils/purchase-fulfillment";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

function mapCreateInput(parsed: ReturnType<typeof CreatePurchaseSchema.parse>) {
  return {
    invoiceNumber: parsed.invoiceNumber,
    date: parsed.date,
    supplierName: parsed.supplierName,
    supplierContact: parsed.supplierContact,
    counterpartyId: parsed.counterpartyId || undefined,
    bookedForCounterpartyId: parsed.bookedForCounterpartyId || undefined,
    bookedForName: parsed.bookedForName || undefined,
    metalId: parsed.metalId,
    purityId: parsed.purityId,
    itemCode: parsed.itemCode,
    itemName: parsed.itemName,
    denominationId: parsed.denominationId,
    weightGrams: parsed.weightGrams,
    ratePerGram: parsed.ratePerGram || "0",
    makingCharge: parsed.makingCharge || undefined,
    wastage: parsed.wastage || undefined,
    discountAmount: parsed.discountAmount || undefined,
    gstPct: parsed.gstPct || undefined,
    gstAmount: parsed.gstAmount || undefined,
    paymentMode: parsed.paymentMode,
    notes: parsed.notes,
    rateType: parsed.rateType,
    deliveryDone: parsed.deliveryDone,
    pendingInvoice: parsed.pendingInvoice,
    paymentStatus: parsed.paymentStatus,
    cashAmount: parsed.cashAmount,
    bankAmount: parsed.bankAmount,
    creditUsed: parsed.creditUsed,
    creditBook: parsed.creditBook,
    writeOffAmount: parsed.writeOffAmount,
    waiveExcess: parsed.waiveExcess,
    bankAccountId: parsed.bankAccountId,
  };
}

export async function createPurchaseDraftAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CreatePurchaseSchema.parse(formData);

    const purchase = await createPurchase(user.id, user.role, {
      ...mapCreateInput(parsed),
      paymentStatus: "PENDING",
      cashAmount: undefined,
      bankAmount: undefined,
      bankAccountId: undefined,
    });

    revalidatePath("/purchases");
    revalidatePath("/stock");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    revalidatePath("/reports/pending-invoices");
    return { success: true, data: serializeForClient(purchase) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to create purchase draft") };
  }
}

export async function postPurchaseAction(purchaseId: string) {
  try {
    const user = await requireUser();
    const purchase = await postPurchase(user.id, user.role, purchaseId);

    revalidatePath("/purchases");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    revalidatePath("/parties");
    revalidatePath("/customers");
    revalidatePath("/outstanding");
    return { success: true, data: serializeForClient(purchase) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to post purchase") };
  }
}

export async function createAndPostPurchaseAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CreatePurchaseSchema.parse(formData);

    const posted = await createAndPostPurchase(user.id, user.role, mapCreateInput(parsed));

    revalidatePath("/purchases");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    revalidatePath("/parties");
    revalidatePath("/customers");
    revalidatePath("/outstanding");
    revalidatePath("/reports/pending-invoices");
    return {
      success: true,
      data: serializeForClient(posted.purchase),
      paymentVouchers: serializeForClient(posted.paymentVouchers),
      paymentStatus: posted.paymentStatus,
    };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to record purchase") };
  }
}

export async function fixPurchaseRateAction(formData: unknown) {
  try {
    const user = await requireUser();
    const { FixRateSchema } = await import("@/backend/validations/purchase");
    const { fixPurchaseRate } = await import("@/backend/services/purchase-service");
    const parsed = FixRateSchema.parse(formData);

    const fixed = await fixPurchaseRate(
      user.id,
      user.role,
      parsed.id,
      parsed.fixedRatePerGram,
      parsed.fixingNotes
    );

    revalidatePath("/purchases");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    revalidatePath("/parties");
    revalidatePath("/customers");
    revalidatePath("/outstanding");
    return { success: true, data: serializeForClient(fixed) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to fix purchase rate") };
  }
}

export async function setPurchasePendingInvoiceAction(purchaseId: string, pendingInvoice: boolean) {
  try {
    const user = await requireUser();
    const purchase = await setPurchasePendingInvoice(user.id, user.role, purchaseId, pendingInvoice);

    revalidatePath("/purchases");
    revalidatePath("/dashboard");
    revalidatePath("/reports/pending-invoices");
    return { success: true, data: serializeForClient(purchase) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update pending invoice") };
  }
}

export async function updatePurchaseAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = UpdatePurchaseSchema.parse(formData);
    const {
      id,
      fulfillmentKey,
      cashAmount,
      bankAmount,
      creditUsed,
      creditBook,
      writeOffAmount,
      bankAccountId,
      ...rest
    } = parsed;
    const fulfillment =
      fulfillmentKey != null ? flagsFromFulfillmentKey(fulfillmentKey) : {};

    const updated = await updatePurchase(user.id, user.role, id, {
      ...rest,
      cashAmount: cashAmount ?? undefined,
      bankAmount: bankAmount ?? undefined,
      creditUsed: creditUsed ?? undefined,
      creditBook: creditBook ?? undefined,
      writeOffAmount: writeOffAmount ?? undefined,
      bankAccountId: bankAccountId ?? undefined,
      ...fulfillment,
    });

    revalidatePath("/purchases");
    revalidatePath("/stock");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    revalidatePath("/parties");
    revalidatePath("/customers");
    revalidatePath("/outstanding");
    revalidatePath("/reports/pending-invoices");
    revalidatePath("/reports/cash-ledger");
    revalidatePath("/reports/bank-ledger");
    revalidatePath("/reports/metal-ledger");
    revalidatePath("/daybook");
    return {
      success: true,
      data: serializeForClient(updated.purchase),
      paymentVouchers: serializeForClient(updated.paymentVouchers),
    };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update purchase") };
  }
}

export async function deletePurchaseAction(formData: unknown) {
  return removePurchase(formData, false);
}

export async function deletePurchaseDraftAction(formData: unknown) {
  return removePurchase(formData, true);
}

async function removePurchase(formData: unknown, deletingDraft: boolean) {
  try {
    const user = await requireUser();
    const parsed = CancelTransactionSchema.parse(formData);

    const cancelled = deletingDraft
      ? await deletePurchaseDraft(user.id, user.role, parsed.id, parsed.reason)
      : await cancelPurchase(user.id, user.role, parsed.id, parsed.reason, true);

    revalidatePath("/purchases");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    revalidatePath("/parties");
    revalidatePath("/customers");
    revalidatePath("/outstanding");
    revalidatePath("/reports/pending-invoices");
    revalidatePath("/reports/cash-ledger");
    revalidatePath("/reports/bank-ledger");
    revalidatePath("/reports/metal-ledger");
    revalidatePath("/daybook");
    return { success: true, data: serializeForClient(cancelled) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to delete purchase") };
  }
}
