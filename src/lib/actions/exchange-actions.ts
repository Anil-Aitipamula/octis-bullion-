"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import {
  saveExchange,
  postExchange,
  deleteExchangeDraft,
  cancelExchange,
} from "@/lib/services/exchange-service";
import { SaveExchangeSchema } from "@/lib/validations/exchange";
import { CancelTransactionSchema } from "@/lib/validations/purchase";
import { sanitizeErrorMessage } from "@/lib/utils/errors";
import { serializeForClient } from "@/lib/utils/serialize";

function refresh() {
  revalidatePath("/exchanges");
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
    });
    refresh();
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to save exchange") };
  }
}

export async function postExchangeAction(exchangeId: string) {
  try {
    const user = await requireUser();
    const posted = await postExchange(user.id, user.role, exchangeId);
    refresh();
    return { success: true, data: serializeForClient(posted) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to post exchange") };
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
