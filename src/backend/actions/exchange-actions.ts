"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/backend/auth/session";
import {
  saveExchange,
  postExchange,
  deleteExchangeDraft,
  cancelExchange,
  recordExchangePayment,
  setExchangePendingInvoice,
  setExchangeDelivery,
} from "@/backend/services/exchange-service";
import { SaveExchangeSchema, ExchangeCashBankSchema, ExchangeBillStatusSchema, ExchangeDeliveryStatusSchema } from "@/backend/validations/exchange";
import { CancelTransactionSchema } from "@/backend/validations/purchase";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

function refresh() {
  revalidatePath("/exchanges");
  revalidatePath("/payments");
  revalidatePath("/stock");
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  revalidatePath("/customers");
  revalidatePath("/parties");
  revalidatePath("/outstanding");
  revalidatePath("/reports/pending-invoices");
  revalidatePath("/reports/cash-ledger");
  revalidatePath("/reports/bank-ledger");
  revalidatePath("/reports/metal-ledger");
  revalidatePath("/daybook");
  revalidatePath("/refines");
}

export async function saveExchangeAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = SaveExchangeSchema.parse(formData);
    const saved = await saveExchange(user.id, user.role, {
      ...parsed,
      counterpartyId: parsed.counterpartyId || undefined,
      purityId: parsed.purityId || undefined,
      bankAccountId: parsed.bankAccountId ?? undefined,
    });
    refresh();
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to save exchange") };
  }
}

export async function postExchangeAction(
  exchangeId: string,
  cashBank?: {
    cashAmount?: string;
    bankAmount?: string;
    creditUsed?: string;
    creditBook?: "CUSTOMER" | "VENDOR";
    writeOffAmount?: string;
    waiveExcess?: boolean;
    bankAccountId?: string | null;
  },
) {
  try {
    const user = await requireUser();
    const posted = await postExchange(user.id, user.role, exchangeId, {
      cashAmount: cashBank?.cashAmount,
      bankAmount: cashBank?.bankAmount,
      creditUsed: cashBank?.creditUsed,
      creditBook: cashBank?.creditBook,
      writeOffAmount: cashBank?.writeOffAmount,
      waiveExcess: cashBank?.waiveExcess,
      bankAccountId: cashBank?.bankAccountId,
    });
    refresh();
    return { success: true, data: serializeForClient(posted) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to post exchange") };
  }
}

export async function recordExchangePaymentAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = ExchangeCashBankSchema.parse(formData);
    const saved = await recordExchangePayment(user.id, user.role, parsed.exchangeId, {
      cashAmount: parsed.cashAmount,
      bankAmount: parsed.bankAmount,
      creditUsed: parsed.creditUsed,
      creditBook: parsed.creditBook,
      writeOffAmount: parsed.writeOffAmount,
      waiveExcess: parsed.waiveExcess,
      bankAccountId: parsed.bankAccountId,
    });
    refresh();
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to record exchange payment") };
  }
}

export async function setExchangePendingInvoiceAction(formData: unknown) {
  try {
    const user = await requireUser();
    const { id, pendingInvoice } = ExchangeBillStatusSchema.parse(formData);
    await setExchangePendingInvoice(user.id, id, pendingInvoice);
    revalidatePath("/exchanges");
    revalidatePath("/reports/pending-invoices");
    revalidatePath("/dashboard");
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update bill status") };
  }
}

export async function deleteExchangeDraftAction(exchangeId: string, reason?: string) {
  try {
    const user = await requireUser();
    await deleteExchangeDraft(user.id, user.role, exchangeId, reason);
    refresh();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to delete exchange") };
  }
}

export async function setExchangeDeliveryAction(formData: unknown) {
  try {
    const user = await requireUser();
    const { id, deliveryDone } = ExchangeDeliveryStatusSchema.parse(formData);
    await setExchangeDelivery(user.id, user.role, id, deliveryDone);
    refresh();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update delivery status") };
  }
}

export async function deleteExchangeAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CancelTransactionSchema.parse(formData);
    await cancelExchange(user.id, user.role, parsed.id, parsed.reason, true);
    refresh();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to delete exchange") };
  }
}
