"use server";

import { requireUser } from "@/backend/auth/session";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { getRecordedExchangeSettlement } from "@/backend/services/exchange-service";
import { getPurchase } from "@/backend/services/purchase-service";
import { getSale } from "@/backend/services/sale-service";
import { readRecordedTradeSettlement } from "@/backend/services/trade-settlement-correction";
import type { TradeKind } from "@/shared/types/recorded-trade-settlement";
import { sanitizeErrorMessage } from "@/shared/utils/errors";

export async function getRecordedTradeSettlementAction(trade: TradeKind, id: string) {
  try {
    const user = await requireUser();
    if (user.role !== "ADMIN") throw new Error("An admin can correct a recorded settlement.");
    await ensurePaymentSchema();
    if (trade === "exchange") return { success: true, data: await getRecordedExchangeSettlement(id) };
    const document = trade === "purchase" ? await getPurchase(id) : trade === "sale" ? await getSale(id) : null;
    if (!document || document.status === "CANCELLED") throw new Error("This voucher is no longer available for editing.");
    const data = await readRecordedTradeSettlement({
      trade, document, book: trade === "purchase" ? "RECEIVABLE" : "PAYABLE",
    });
    return { success: true, data };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to load the recorded settlement") };
  }
}
