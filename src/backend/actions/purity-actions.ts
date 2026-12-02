"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/backend/auth/session";
import {
  ensurePurityRow,
  ensureStandardPurities,
} from "@/backend/services/ensure-standard-purities";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

export async function ensureStandardPuritiesAction() {
  try {
    await requireUser();
    await ensureStandardPurities();
    revalidatePath("/masters");
    revalidatePath("/settings");
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: sanitizeErrorMessage(err, "Failed to sync standard purities"),
    };
  }
}

export async function ensurePurityRowAction(metalId: string, purityValue: string) {
  try {
    await requireUser();
    const purity = await ensurePurityRow(metalId, purityValue);
    revalidatePath("/masters");
    revalidatePath("/settings");
    revalidatePath("/purchases");
    revalidatePath("/sales");
    revalidatePath("/rate-blocks");
    return { success: true, data: serializeForClient(purity) };
  } catch (err: unknown) {
    return {
      success: false,
      error: sanitizeErrorMessage(err, "Failed to save purity"),
    };
  }
}
