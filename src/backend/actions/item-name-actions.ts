"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/backend/auth/session";
import {
  deactivateItemName,
  ensureItemName,
  listItemNames,
  normalizeItemNameLabel,
} from "@/backend/services/item-name-service";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";

export async function listItemNamesAction() {
  try {
    await requireUser();
    const rows = await listItemNames(true);
    return { success: true, data: serializeForClient(rows) };
  } catch (err: unknown) {
    return {
      success: false,
      error: sanitizeErrorMessage(err, "Failed to load item names"),
    };
  }
}

export async function ensureItemNameAction(name: string) {
  try {
    const user = await requireUser();
    const clean = normalizeItemNameLabel(name);
    if (!clean) {
      return { success: false, error: "Enter a valid item name" };
    }
    const item = await ensureItemName(clean, user.id);
    if (!item) {
      return { success: false, error: "Enter a valid item name" };
    }
    revalidatePath("/sales");
    revalidatePath("/purchases");
    revalidatePath("/exchanges");
    revalidatePath("/refines");
    revalidatePath("/counter");
    revalidatePath("/denominations");
    return { success: true, data: serializeForClient(item) };
  } catch (err: unknown) {
    return {
      success: false,
      error: sanitizeErrorMessage(err, "Failed to save item name"),
    };
  }
}

export async function deleteItemNameAction(name: string) {
  try {
    await requireUser();
    const clean = normalizeItemNameLabel(name);
    if (!clean) {
      return { success: false, error: "Enter a valid item name" };
    }
    const item = await deactivateItemName(clean);
    if (!item) {
      return { success: false, error: "Item name was not found" };
    }
    revalidatePath("/sales");
    revalidatePath("/purchases");
    revalidatePath("/exchanges");
    revalidatePath("/refines");
    revalidatePath("/counter");
    revalidatePath("/denominations");
    return { success: true, data: serializeForClient(item) };
  } catch (err: unknown) {
    return {
      success: false,
      error: sanitizeErrorMessage(err, "Failed to remove item name"),
    };
  }
}
