"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/backend/auth/session";
import {
  convertEstimate,
  createOperationalRecord,
  fulfilOrder,
  recordHistory,
  recordsToCsv,
  updateOperationalRecord,
  listOperationalRecords,
  type RecordInput,
} from "@/backend/services/operational-record-service";
import { sanitizeErrorMessage } from "@/shared/utils/errors";

function refresh(kind: string) {
  revalidatePath(`/desk/${kind}`);
}

export async function createOperationalRecordAction(formData: unknown) {
  try {
    const user = await requireUser();
    const input = formData as RecordInput;
    await createOperationalRecord(user.id, input);
    refresh(input.kind);
    return { success: true as const };
  } catch (err: unknown) {
    return { success: false as const, error: sanitizeErrorMessage(err, "Failed to save the record") };
  }
}

export async function updateOperationalRecordAction(id: string, formData: unknown) {
  try {
    const user = await requireUser();
    const input = formData as RecordInput;
    await updateOperationalRecord(user.id, user.role, id, input);
    refresh(input.kind);
    return { success: true as const };
  } catch (err: unknown) {
    return { success: false as const, error: sanitizeErrorMessage(err, "Failed to update the record") };
  }
}

export async function convertEstimateAction(id: string) {
  try {
    const user = await requireUser();
    const result = await convertEstimate(user.id, id);
    refresh("estimate");
    revalidatePath("/sales");
    return { success: true as const, invoiceNumber: result.invoiceNumber };
  } catch (err: unknown) {
    return { success: false as const, error: sanitizeErrorMessage(err, "Failed to convert the estimate") };
  }
}

export async function fulfilOrderAction(orderId: string, saleId: string, weightGrams: string) {
  try {
    const user = await requireUser();
    await fulfilOrder(user.id, orderId, saleId, weightGrams);
    refresh("order");
    return { success: true as const };
  } catch (err: unknown) {
    return { success: false as const, error: sanitizeErrorMessage(err, "Failed to fulfil the order") };
  }
}

export async function operationalHistoryAction(id: string) {
  try {
    await requireUser();
    return { success: true as const, rows: await recordHistory(id) };
  } catch (err: unknown) {
    return { success: false as const, error: sanitizeErrorMessage(err, "Failed to read history"), rows: [] };
  }
}

export async function exportOperationalCsvAction(kind: string, filters: { q?: string; status?: string; dateFrom?: string; dateTo?: string }) {
  try {
    await requireUser();
    const rows = await listOperationalRecords(kind, filters);
    return { success: true as const, csv: recordsToCsv(rows) };
  } catch (err: unknown) {
    return { success: false as const, error: sanitizeErrorMessage(err, "Failed to export") };
  }
}
