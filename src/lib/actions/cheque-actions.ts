"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { transitionCheque } from "@/lib/services/payment-service";
import { sanitizeErrorMessage } from "@/lib/utils/errors";

export async function transitionChequeAction(paymentId: string, next: "PENDING_CLEARANCE" | "CLEARED" | "BOUNCED") {
  try {
    const user = await requireAdmin();
    await transitionCheque(user.id, paymentId, next);
    revalidatePath("/cheques");
    revalidatePath("/payments");
    revalidatePath("/counterparties");
    return { success: true as const };
  } catch (err: unknown) {
    return { success: false as const, error: sanitizeErrorMessage(err, "Failed to update the cheque") };
  }
}
