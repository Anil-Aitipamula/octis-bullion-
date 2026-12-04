"use server";

import { revalidatePath } from "next/cache";
import { requireUser, requireAdmin } from "@/backend/auth/session";
import {
  listDenominations,
  createDenomination,
  updateDenomination,
  deleteDenomination,
  calculateDenominationBreakdown,
  getDenominationRateBoard,
  seedStandardDenominations,
  type DenominationBreakdownOptions,
} from "@/backend/services/denomination-service";
import {
  CreateDenominationSchema,
  UpdateDenominationSchema,
  DeleteDenominationSchema,
} from "@/backend/validations/denomination";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

export async function listDenominationsAction(filters?: {
  metalId?: string;
  purityId?: string;
  type?: "BAR" | "COIN";
  isActive?: boolean;
}) {
  try {
    await requireUser();
    const denoms = await listDenominations(filters);
    return { success: true, data: serializeForClient(denoms) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to list denominations") };
  }
}

export async function createDenominationAction(formData: unknown) {
  try {
    const user = await requireAdmin();
    const parsed = CreateDenominationSchema.parse(formData);

    const denom = await createDenomination(user.id, user.role, {
      metalId: parsed.metalId,
      purityId: parsed.purityId,
      type: parsed.type,
      name: parsed.name,
      weightGrams: parsed.weightGrams,
      premiumAmount: parsed.premiumAmount,
      isActive: parsed.isActive,
    });

    revalidatePath("/denominations");
    revalidatePath("/settings");
    revalidatePath("/rates");
    return { success: true, data: serializeForClient(denom) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to create denomination") };
  }
}

export async function updateDenominationAction(formData: unknown) {
  try {
    const user = await requireAdmin();
    const parsed = UpdateDenominationSchema.parse(formData);

    const denom = await updateDenomination(user.id, user.role, {
      id: parsed.id,
      metalId: parsed.metalId,
      purityId: parsed.purityId,
      type: parsed.type,
      name: parsed.name,
      weightGrams: parsed.weightGrams,
      premiumAmount: parsed.premiumAmount,
      isActive: parsed.isActive,
    });

    revalidatePath("/denominations");
    revalidatePath("/settings");
    revalidatePath("/rates");
    return { success: true, data: serializeForClient(denom) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update denomination") };
  }
}

export async function deleteDenominationAction(formData: unknown) {
  try {
    const user = await requireAdmin();
    const parsed = DeleteDenominationSchema.parse(formData);

    await deleteDenomination(user.id, user.role, parsed.id);

    revalidatePath("/denominations");
    revalidatePath("/settings");
    revalidatePath("/rates");
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to delete denomination") };
  }
}

export async function calculateDenominationBreakdownAction(
  targetWeightOrBudget: number | string,
  metalId: string,
  purityId: string,
  ratePerGram: number | string,
  options?: DenominationBreakdownOptions
) {
  try {
    await requireUser();
    const result = await calculateDenominationBreakdown(
      targetWeightOrBudget,
      metalId,
      purityId,
      ratePerGram,
      options
    );
    return { success: true, data: serializeForClient(result) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to calculate breakdown") };
  }
}

export async function getDenominationRateBoardAction(
  metalId: string,
  purityId: string,
  ratePerGram: number | string
) {
  try {
    await requireUser();
    const result = await getDenominationRateBoard(
      metalId,
      purityId,
      ratePerGram
    );
    return { success: true, data: serializeForClient(result) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to get denomination rate board") };
  }
}

export async function seedStandardDenominationsAction() {
  try {
    const user = await requireAdmin();
    const count = await seedStandardDenominations(user.id);
    revalidatePath("/denominations");
    return { success: true, count };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to seed denominations") };
  }
}
