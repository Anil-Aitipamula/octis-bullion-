import type { Transaction } from "sequelize";
import { BankLedger, Payment } from "@/backend/db";

/** Keep posted receipts, payments, and bank rows on the rewritten voucher date. */
export async function syncLinkedPaymentDates(
  t: Transaction,
  link: { saleId?: string; purchaseId?: string; exchangeId?: string },
  date: Date,
) {
  const where = link.saleId
    ? { linkedSaleId: link.saleId, status: "POSTED" as const }
    : link.purchaseId
      ? { linkedPurchaseId: link.purchaseId, status: "POSTED" as const }
      : link.exchangeId
        ? { referenceNumber: `EX-${link.exchangeId}`, status: "POSTED" as const }
        : null;
  if (!where) return;
  const payments = await Payment.findAll({
    where,
    attributes: ["id"],
    transaction: t,
  });
  if (payments.length === 0) return;
  const ids = payments.map((payment) => payment.id);
  await Payment.update({ date }, { where: { id: ids }, transaction: t });
  await BankLedger.update({ entryDate: date }, { where: { paymentId: ids }, transaction: t });
}
