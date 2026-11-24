"use server";

import { revalidatePath } from "next/cache";
import { requireUser, requireAdmin } from "@/lib/auth/session";
import { saveRefine, createRefinePLTransfer, cancelRefinePLTransfer } from "@/lib/services/refine-service";
import { SaveRefineSchema, CreateRefinePLTransferSchema, CancelRefinePLTransferSchema } from "@/lib/validations/refine";
import { sanitizeErrorMessage } from "@/lib/utils/errors";
import { serializeForClient } from "@/lib/utils/serialize";

export async function saveRefineAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = SaveRefineSchema.parse(formData);
    const saved = await saveRefine(user.id, user.role, {
      ...parsed,
      counterpartyId: parsed.counterpartyId || undefined,
    });
    revalidatePath("/refines");
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to save refine") };
  }
}

export async function createRefinePLTransferAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CreateRefinePLTransferSchema.parse(formData);
    const saved = await createRefinePLTransfer(user.id, user.role, parsed);
    revalidatePath("/refines");
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) { return { success: false, error: sanitizeErrorMessage(err, "Failed to create P/L transfer request") }; }
}

export async function cancelRefinePLTransferAction(formData: unknown) {
  try {
    const user = await requireAdmin();
    const parsed = CancelRefinePLTransferSchema.parse(formData);
    const saved = await cancelRefinePLTransfer(user.id, user.role, parsed.transferId, parsed.reason);
    revalidatePath("/refines");
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) { return { success: false, error: sanitizeErrorMessage(err, "Failed to cancel P/L transfer request") }; }
}
