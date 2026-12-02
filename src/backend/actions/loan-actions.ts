"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/backend/auth/session";
import { createLoan, updateLoanStage } from "@/backend/services/loan-service";
import { sanitizeErrorMessage } from "@/shared/utils/errors";

export async function createLoanAction(formData: unknown) {
  try {
    const user = await requireUser();
    const input = formData as {
      counterpartyId: string; date: string; loanType?: string; itemDescription?: string;
      grossWeight?: string; loanAmount?: string; pawnNumber?: string; bookNumber?: string;
      village?: string; nominee?: string; nomineeRelation?: string; paymentMode?: string; interestNote?: string; reference?: string;
    };
    if (!input.counterpartyId) throw new Error("Party is required");
    await createLoan(user.id, { ...input, date: new Date(input.date) });
    revalidatePath("/loans");
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to save loan") };
  }
}

export async function updateLoanStageAction(id: string, stage: "OPEN" | "RETURNED" | "TRANSFERRED" | "FOLLOW_UP", followUpNote?: string) {
  try {
    const user = await requireUser();
    await updateLoanStage(user.id, id, stage, followUpNote);
    revalidatePath("/loans");
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update loan") };
  }
}
