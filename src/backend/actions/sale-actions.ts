"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/backend/auth/session";
import {
  createSale,
  createAndPostSale,
  postSale,
  cancelSale,
  deleteSaleDraft,
  setSalePendingInvoice,
  updateSale,
  updateSaleFulfillment,
} from "@/backend/services/sale-service";
import {
  CreateSaleSchema,
  UpdateSaleFulfillmentSchema,
  UpdateSaleSchema,
} from "@/backend/validations/sale";
import { CancelTransactionSchema } from "@/backend/validations/purchase";
import { flagsFromFulfillmentKey } from "@/shared/utils/purchase-fulfillment";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

export async function createSaleDraftAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CreateSaleSchema.parse(formData);

    const sale = await createSale(user.id, user.role, {
      invoiceNumber: parsed.invoiceNumber,
      date: parsed.date,
      buyerName: parsed.buyerName,
      buyerContact: parsed.buyerContact,
      counterpartyId: parsed.counterpartyId || undefined,
      bookedForCounterpartyId: parsed.bookedForCounterpartyId || undefined,
      bookedForName: parsed.bookedForName || undefined,
      metalId: parsed.metalId,
      purityId: parsed.purityId,
      weightGrams: parsed.weightGrams,
      ratePerGram: parsed.ratePerGram || "0",
      paymentMode: parsed.paymentMode,
      makingCharge: parsed.makingCharge,
      notes: parsed.notes,
      rateType: parsed.rateType,
      items: parsed.items,
      pendingInvoice: parsed.pendingInvoice,
    });

    revalidatePath("/sales");
    revalidatePath("/reports/pending-invoices");
    revalidatePath("/reports/making-changes");
    revalidatePath("/stock");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    return { success: true, data: serializeForClient(sale) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to create sale draft") };
  }
}

export async function postSaleAction(saleId: string) {
  try {
    const user = await requireUser();
    const sale = await postSale(user.id, user.role, saleId);

    revalidatePath("/sales");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    return { success: true, data: serializeForClient(sale) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to post sale") };
  }
}

export async function createAndPostSaleAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CreateSaleSchema.parse(formData);

    const posted = await createAndPostSale(user.id, user.role, {
      invoiceNumber: parsed.invoiceNumber,
      date: parsed.date,
      buyerName: parsed.buyerName,
      buyerContact: parsed.buyerContact,
      counterpartyId: parsed.counterpartyId || undefined,
      bookedForCounterpartyId: parsed.bookedForCounterpartyId || undefined,
      bookedForName: parsed.bookedForName || undefined,
      metalId: parsed.metalId,
      purityId: parsed.purityId,
      weightGrams: parsed.weightGrams,
      ratePerGram: parsed.ratePerGram || "0",
      paymentMode: parsed.paymentMode,
      makingCharge: parsed.makingCharge,
      notes: parsed.notes,
      rateType: parsed.rateType,
      items: parsed.items,
      deliveryDone: parsed.deliveryDone,
      pendingInvoice: parsed.pendingInvoice,
      cashAmount: parsed.cashAmount,
      bankAmount: parsed.bankAmount,
      creditUsed: parsed.creditUsed,
      creditBook: parsed.creditBook,
      writeOffAmount: parsed.writeOffAmount,
      waiveExcess: parsed.waiveExcess,
      bankAccountId: parsed.bankAccountId,
    });

    revalidatePath("/sales");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    revalidatePath("/customers");
    revalidatePath("/parties");
    revalidatePath("/outstanding");
    revalidatePath("/reports/pending-invoices");
    return {
      success: true,
      data: serializeForClient(posted.sale),
      paymentVouchers: serializeForClient(posted.paymentVouchers),
      paymentStatus: posted.paymentStatus,
    };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to record sale") };
  }
}

export async function setSalePendingInvoiceAction(saleId: string, pendingInvoice: boolean) {
  try {
    const user = await requireUser();
    const sale = await setSalePendingInvoice(user.id, user.role, saleId, pendingInvoice);
    revalidatePath("/sales");
    revalidatePath("/dashboard");
    revalidatePath("/reports/pending-invoices");
    return { success: true, data: serializeForClient(sale) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update pending invoice") };
  }
}

export async function updateSaleAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = UpdateSaleSchema.parse(formData);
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

    const updated = await updateSale(user.id, user.role, id, {
      ...rest,
      cashAmount: cashAmount ?? undefined,
      bankAmount: bankAmount ?? undefined,
      creditUsed: creditUsed ?? undefined,
      creditBook: creditBook ?? undefined,
      writeOffAmount: writeOffAmount ?? undefined,
      bankAccountId: bankAccountId ?? undefined,
      ...fulfillment,
    });

    revalidatePath("/sales");
    revalidatePath("/stock");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    revalidatePath("/customers");
    revalidatePath("/parties");
    revalidatePath("/outstanding");
    revalidatePath("/reports/pending-invoices");
    revalidatePath("/reports/cash-ledger");
    revalidatePath("/reports/bank-ledger");
    revalidatePath("/reports/metal-ledger");
    revalidatePath("/daybook");
    return {
      success: true,
      data: serializeForClient(updated.sale),
      paymentVouchers: serializeForClient(updated.paymentVouchers),
    };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update sale") };
  }
}

export async function updateSaleFulfillmentAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = UpdateSaleFulfillmentSchema.parse(formData);
    const flags =
      parsed.fulfillmentKey != null
        ? flagsFromFulfillmentKey(parsed.fulfillmentKey)
        : {
            paymentDone: parsed.paymentDone ?? false,
            deliveryDone: parsed.deliveryDone ?? false,
          };
    const sale = await updateSaleFulfillment(
      user.id,
      user.role,
      parsed.id,
      flags.paymentDone,
      flags.deliveryDone,
    );
    revalidatePath("/sales");
    revalidatePath("/stock");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    return { success: true, data: serializeForClient(sale) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update sale status") };
  }
}

export async function fixSaleRateAction(formData: unknown) {
  try {
    const user = await requireUser();
    const { FixSaleRateSchema } = await import("@/backend/validations/sale");
    const { fixSaleRate } = await import("@/backend/services/sale-service");
    const parsed = FixSaleRateSchema.parse(formData);

    const fixed = await fixSaleRate(
      user.id,
      user.role,
      parsed.id,
      parsed.fixedRatePerGram,
      parsed.fixingNotes
    );

    revalidatePath("/sales");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    return { success: true, data: serializeForClient(fixed) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to fix sale rate") };
  }
}

export async function deleteSaleAction(formData: unknown) {
  return removeSale(formData, false);
}

export async function deleteSaleDraftAction(formData: unknown) {
  return removeSale(formData, true);
}

async function removeSale(formData: unknown, deletingDraft: boolean) {
  try {
    const user = await requireUser();
    const parsed = CancelTransactionSchema.parse(formData);

    const cancelled = deletingDraft
      ? await deleteSaleDraft(user.id, user.role, parsed.id, parsed.reason)
      : await cancelSale(user.id, user.role, parsed.id, parsed.reason, true);

    revalidatePath("/sales");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/payments");
    revalidatePath("/rate-blocks");
    revalidatePath("/outstanding");
    revalidatePath("/reports/pending-invoices");
    revalidatePath("/reports/cash-ledger");
    revalidatePath("/reports/bank-ledger");
    revalidatePath("/reports/metal-ledger");
    revalidatePath("/daybook");
    return { success: true, data: serializeForClient(cancelled) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to delete sale") };
  }
}
