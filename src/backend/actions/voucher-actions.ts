"use server";

import { requireUser } from "@/backend/auth/session";
import { generateVoucherNumber } from "@/shared/voucher/generate-voucher-number";
import { VOUCHER_PREFIX, type VoucherPrefix } from "@/shared/voucher/prefixes";
import { sanitizeErrorMessage } from "@/shared/utils/errors";

const ALLOWED = new Set<string>(Object.values(VOUCHER_PREFIX));

export async function suggestVoucherNumberAction(
  prefix: VoucherPrefix | string,
  date?: string | null,
) {
  try {
    await requireUser();
    const normalized = String(prefix || "").trim().toUpperCase();
    if (!ALLOWED.has(normalized)) {
      return { success: false as const, error: "Unknown voucher prefix." };
    }
    const voucher = await generateVoucherNumber(normalized, date || null);
    return { success: true as const, data: voucher };
  } catch (err: unknown) {
    return {
      success: false as const,
      error: sanitizeErrorMessage(err, "Failed to suggest voucher number"),
    };
  }
}
