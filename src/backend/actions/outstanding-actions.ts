"use server";

import { requireUser } from "@/backend/auth/session";
import { listOutstandingMaster, type OutstandingFilters } from "@/backend/services/outstanding-service";
import { sanitizeErrorMessage } from "@/shared/utils/errors";

export async function getOutstandingMasterAction(filters: OutstandingFilters = {}) {
  try {
    await requireUser();
    const result = await listOutstandingMaster({
      dateFrom: filters.dateFrom || null,
      dateTo: filters.dateTo || null,
    });
    return { success: true as const, data: result };
  } catch (err: unknown) {
    return { success: false as const, error: sanitizeErrorMessage(err, "Failed to load outstanding") };
  }
}
