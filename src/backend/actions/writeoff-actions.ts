"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/backend/auth/session";
import {
  cancelPartyWriteOff,
  createPartyWriteOff,
} from "@/backend/services/party-writeoff-service";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

const CreateWriteOffSchema = z.object({
  counterpartyId: z.string().min(1, "Party is required"),
  book: z.enum(["RECEIVABLE", "PAYABLE", "STORE_CREDIT", "VENDOR_CREDIT"]),
  amount: z
    .string()
    .min(1, "Amount is required")
    .refine((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0;
    }, "Amount must be greater than zero"),
  date: z.coerce.date().optional(),
  reason: z.string().max(255).optional(),
});

const CancelWriteOffSchema = z.object({
  id: z.string().min(1),
  reason: z.string().min(1, "Cancellation reason is required").max(255),
});

function refreshPaths(counterpartyId?: string) {
  revalidatePath("/customers");
  revalidatePath("/parties");
  if (counterpartyId) {
    revalidatePath(`/customers/${counterpartyId}`);
    revalidatePath(`/parties/${counterpartyId}`);
  }
  revalidatePath("/payments");
  revalidatePath("/outstanding");
  revalidatePath("/dashboard");
  revalidatePath("/sales");
  revalidatePath("/purchases");
  revalidatePath("/exchanges");
}

export async function createPartyWriteOffAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CreateWriteOffSchema.parse(formData);
    const created = await createPartyWriteOff(user.id, user.role, parsed);
    refreshPaths(parsed.counterpartyId);
    return { success: true, data: serializeForClient(created) };
  } catch (err: unknown) {
    return {
      success: false,
      error: sanitizeErrorMessage(err, "Failed to record write-off"),
    };
  }
}

export async function cancelPartyWriteOffAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CancelWriteOffSchema.parse(formData);
    const cancelled = await cancelPartyWriteOff(user.id, user.role, parsed.id, parsed.reason);
    refreshPaths(String((cancelled as { counterpartyId?: string }).counterpartyId || ""));
    return { success: true, data: serializeForClient(cancelled) };
  } catch (err: unknown) {
    return {
      success: false,
      error: sanitizeErrorMessage(err, "Failed to cancel write-off"),
    };
  }
}
