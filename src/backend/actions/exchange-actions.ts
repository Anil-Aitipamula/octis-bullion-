"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/backend/auth/session";
import {
  saveExchange,
  postExchange,
  deleteExchangeDraft,
  cancelExchange,
  recordExchangePayment,
} from "@/backend/services/exchange-service";
import { SaveExchangeSchema, ExchangeCashBankSchema } from "@/backend/validations/exchange";
import { CancelTransactionSchema } from "@/backend/validations/purchase";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

function refresh() {
  revalidatePath("/exchanges");
  revalidatePath("/payments");
  revalidatePath("/stock");
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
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
  cashBank?: { cashAmount?: string; bankAmount?: string; bankAccountId?: string | null },
) {
  try {
    const user = await requireUser();
    const posted = await postExchange(user.id, user.role, exchangeId, {
      cashAmount: cashBank?.cashAmount,
      bankAmount: cashBank?.bankAmount,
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
      bankAccountId: parsed.bankAccountId,
    });
    refresh();
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to record exchange payment") };
  }
}

export async function deleteExchangeDraftAction(exchangeId: string) {
  try {
    const user = await requireUser();
    await deleteExchangeDraft(user.id, user.role, exchangeId);
    refresh();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to delete exchange") };
  }
}

export async function cancelExchangeAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CancelTransactionSchema.parse(formData);
    await cancelExchange(user.id, user.role, parsed.id, parsed.reason);
    refresh();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to cancel exchange") };
  }
}
