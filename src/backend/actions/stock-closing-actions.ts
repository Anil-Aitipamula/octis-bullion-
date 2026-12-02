"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/backend/auth/session";
import { postStockClosingAdjustment, recordStockClosing } from "@/backend/services/stock-closing-service";
import { sanitizeErrorMessage } from "@/shared/utils/errors";

export async function recordStockClosingAction(formData: unknown) {
  try {
    const user = await requireUser();
    const input = formData as { closingDate: string; metalId: string; purityId: string; physicalWeight: string; notes?: string };
    await recordStockClosing(user.id, input);
    revalidatePath("/stock-closing");
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to record stock closing") };
  }
}

export async function postStockClosingAdjustmentAction(closingId: string) {
  try {
    const user = await requireAdmin();
    await postStockClosingAdjustment(user.id, user.role, closingId);
    revalidatePath("/stock-closing");
    revalidatePath("/stock");
    revalidatePath("/adjustments");
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to post the stock difference") };
  }
}
