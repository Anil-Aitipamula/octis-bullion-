"use server";

import { revalidatePath } from "next/cache";
import { requireUser, requireAdmin } from "@/backend/auth/session";
import {
  saveRefine,
  saveAndPostRefine,
  postRefine,
  cancelRefine,
  getAvailableUnrefinedStock,
  createRefinePLTransfer,
  cancelRefinePLTransfer,
} from "@/backend/services/refine-service";
import {
  SaveRefineSchema,
  PostRefineSchema,
  CancelRefineSchema,
  CreateRefinePLTransferSchema,
  CancelRefinePLTransferSchema,
} from "@/backend/validations/refine";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

function revalidateRefinePaths() {
  revalidatePath("/refines");
  revalidatePath("/dashboard");
  revalidatePath("/transactions");
  revalidatePath("/reports/metal-ledger");
  revalidatePath("/reports/stock");
  revalidatePath("/stock");
}

export async function getUnrefinedPoolAction(metalId: string, excludeRefineId?: string) {
  try {
    await requireUser();
    if (!metalId) return { success: false, error: "Metal is required" };
    const pool = await getAvailableUnrefinedStock(metalId, { excludeRefineId });
    return { success: true, data: serializeForClient(pool) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to load unrefined stock") };
  }
}

export async function saveRefineAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = SaveRefineSchema.parse(formData);
    const saved = await saveRefine(user.id, user.role, {
      ...parsed,
      counterpartyId: parsed.counterpartyId || undefined,
    });
    revalidateRefinePaths();
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to save refine") };
  }
}

export async function saveAndPostRefineAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = SaveRefineSchema.parse(formData);
    const saved = await saveAndPostRefine(user.id, user.role, {
      ...parsed,
      counterpartyId: parsed.counterpartyId || undefined,
    });
    revalidateRefinePaths();
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to post refine") };
  }
}

export async function postRefineAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = PostRefineSchema.parse(formData);
    const saved = await postRefine(user.id, user.role, parsed.refineId);
    revalidateRefinePaths();
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to post refine") };
  }
}

export async function cancelRefineAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CancelRefineSchema.parse(formData);
    const saved = await cancelRefine(user.id, user.role, parsed.refineId, parsed.reason);
    revalidateRefinePaths();
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to cancel refine") };
  }
}

export async function createRefinePLTransferAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CreateRefinePLTransferSchema.parse(formData);
    const saved = await createRefinePLTransfer(user.id, user.role, parsed);
    revalidatePath("/refines");
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to create P/L transfer request") };
  }
}

export async function cancelRefinePLTransferAction(formData: unknown) {
  try {
    const user = await requireAdmin();
    const parsed = CancelRefinePLTransferSchema.parse(formData);
    const saved = await cancelRefinePLTransfer(user.id, user.role, parsed.transferId, parsed.reason);
    revalidatePath("/refines");
    return { success: true, data: serializeForClient(saved) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to cancel P/L transfer request") };
  }
}
