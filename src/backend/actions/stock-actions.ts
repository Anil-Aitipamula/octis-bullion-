"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/backend/auth/session";
import {
  deleteOpeningStock,
  setOpeningStock,
  updateOpeningStock,
} from "@/backend/services/opening-stock-service";
import {
  createAdjustment,
  cancelAdjustment,
} from "@/backend/services/adjustment-service";
import {
  CreateAdjustmentSchema,
  DeleteOpeningStockSchema,
  SetOpeningStockSchema,
  UpdateOpeningStockSchema,
} from "@/backend/validations/adjustment";
import { CancelTransactionSchema } from "@/backend/validations/purchase";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

export async function setOpeningStockAction(formData: unknown) {
  try {
    const admin = await requireAdmin();
    const parsed = SetOpeningStockSchema.parse(formData);

    const opening = await setOpeningStock(admin.id, admin.role, {
      metalId: parsed.metalId,
      purityId: parsed.purityId,
      weightGrams: parsed.weightGrams,
      effectiveDate: parsed.effectiveDate,
      notes: parsed.notes,
    });

    revalidateOpeningStockPaths();
    return { success: true, data: serializeForClient(opening) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to set opening stock") };
  }
}

function revalidateOpeningStockPaths() {
  revalidatePath("/stock");
  revalidatePath("/stock-inventory");
  revalidatePath("/exchanges");
  revalidatePath("/sales");
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  revalidatePath("/reports/metal-ledger");
  revalidatePath("/daybook");
}

export async function updateOpeningStockAction(formData: unknown) {
  try {
    const admin = await requireAdmin();
    const parsed = UpdateOpeningStockSchema.parse(formData);
    const opening = await updateOpeningStock(admin.id, admin.role, {
      id: parsed.id,
      metalId: parsed.metalId,
      purityId: parsed.purityId,
      weightGrams: parsed.weightGrams,
      effectiveDate: parsed.effectiveDate,
      notes: parsed.notes,
    });
    revalidateOpeningStockPaths();
    return { success: true, data: serializeForClient(opening) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to edit opening stock") };
  }
}

export async function deleteOpeningStockAction(formData: unknown) {
  try {
    const admin = await requireAdmin();
    const parsed = DeleteOpeningStockSchema.parse(formData);
    const deleted = await deleteOpeningStock(admin.id, admin.role, parsed.id);
    revalidateOpeningStockPaths();
    return { success: true, data: serializeForClient(deleted) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to delete opening stock") };
  }
}

export async function createAdjustmentAction(formData: unknown) {
  try {
    const admin = await requireAdmin();
    const parsed = CreateAdjustmentSchema.parse(formData);

    const adj = await createAdjustment(admin.id, admin.role, {
      date: parsed.date,
      metalId: parsed.metalId,
      purityId: parsed.purityId,
      direction: parsed.direction,
      weightGrams: parsed.weightGrams,
      reason: parsed.reason,
      notes: parsed.notes,
    });

    revalidatePath("/adjustments");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    return { success: true, data: serializeForClient(adj) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to record adjustment") };
  }
}

export async function cancelAdjustmentAction(formData: unknown) {
  try {
    const admin = await requireAdmin();
    const parsed = CancelTransactionSchema.parse(formData);

    const cancelled = await cancelAdjustment(
      admin.id,
      admin.role,
      parsed.id,
      parsed.reason,
    );

    revalidatePath("/adjustments");
    revalidatePath("/stock");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    return { success: true, data: serializeForClient(cancelled) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to cancel adjustment") };
  }
}

export async function getAvailableStockAction(metalId: string, purityId: string) {
  try {
    const { getCurrentStock } = await import("@/backend/services/stock-service");
    const stock = await getCurrentStock(metalId, purityId);
    return { success: true, availableGrams: stock.toString() };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch stock";
    return { success: false, error: message, availableGrams: "0.0000" };
  }
}

export async function getBucketMovementsAction(metalId: string, purityId: string) {
  try {
    const { getBucketMovements } = await import("@/backend/services/stock-service");
    const movements = await getBucketMovements(metalId, purityId);
    const serialized = movements.map((m) => {
      const notes = (m as { openingStock?: { notes?: string | null } | null }).openingStock?.notes;
      const reference = notes ? [m.reference, notes].filter(Boolean).join(" — ") : m.reference;
      return {
        id: m.id,
        movementType: m.movementType,
        weightGrams: m.weightGrams.toString(),
        reference,
        createdAt: m.createdAt ? new Date(m.createdAt).toISOString() : new Date().toISOString(),
        createdByName: m.createdBy?.name || "System",
      };
    });
    return { success: true, movements: serialized };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch movements";
    return { success: false, error: message, movements: [] };
  }
}
