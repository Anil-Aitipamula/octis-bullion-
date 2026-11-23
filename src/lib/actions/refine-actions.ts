"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { saveRefine } from "@/lib/services/refine-service";
import { SaveRefineSchema } from "@/lib/validations/refine";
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
