"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/backend/auth/session";
import {
  createPartyFromForm,
  updatePartyFromForm,
  createCustomerFromForm,
  updateCustomerFromForm,
  setCounterpartyActive,
} from "@/backend/services/counterparty-service";
import {
  CreatePartySchema,
  UpdatePartySchema,
  CreateCustomerSchema,
  UpdateCustomerSchema,
} from "@/backend/validations/counterparty";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

export async function createCounterpartyAction(formData: unknown) {
  try {
    const admin = await requireAdmin();
    const parsed = CreatePartySchema.parse(formData);
    const cp = await createPartyFromForm(admin.id, admin.role, parsed);
    revalidatePath("/counterparties");
    revalidatePath("/customers");
    revalidatePath("/parties");
    return { success: true, data: serializeForClient(cp) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to create party") };
  }
}

export async function updateCounterpartyAction(id: string, formData: unknown) {
  try {
    const admin = await requireAdmin();
    const parsed = UpdatePartySchema.parse(formData);
    const cp = await updatePartyFromForm(admin.id, admin.role, id, parsed);
    revalidatePath("/counterparties");
    revalidatePath("/customers");
    revalidatePath("/parties");
    return { success: true, data: serializeForClient(cp) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update party") };
  }
}

export async function createCustomerAction(formData: unknown) {
  try {
    const admin = await requireAdmin();
    const parsed = CreateCustomerSchema.parse(formData);
    const cp = await createCustomerFromForm(admin.id, admin.role, parsed);
    revalidatePath("/counterparties");
    revalidatePath("/customers");
    revalidatePath("/parties");
    return { success: true, data: serializeForClient(cp) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to create customer") };
  }
}

export async function updateCustomerAction(id: string, formData: unknown) {
  try {
    const admin = await requireAdmin();
    const parsed = UpdateCustomerSchema.parse(formData);
    const cp = await updateCustomerFromForm(admin.id, admin.role, id, parsed);
    revalidatePath("/counterparties");
    revalidatePath("/customers");
    revalidatePath("/parties");
    return { success: true, data: serializeForClient(cp) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to update customer") };
  }
}

export async function toggleCounterpartyActiveAction(id: string, isActive: boolean) {
  try {
    const admin = await requireAdmin();
    const cp = await setCounterpartyActive(admin.id, admin.role, id, isActive);
    revalidatePath("/counterparties");
    revalidatePath("/customers");
    revalidatePath("/parties");
    return { success: true, data: serializeForClient(cp) };
  } catch (err: unknown) {
    return {
      success: false,
      error: sanitizeErrorMessage(err, "Failed to change party status"),
    };
  }
}
