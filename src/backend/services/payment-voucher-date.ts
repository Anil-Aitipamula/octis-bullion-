import { ExchangeEntry, Purchase, Sale } from "@/backend/db";

export function exchangeIdFromReference(reference?: string | null) {
  if (!reference?.startsWith("EX-")) return null;
  const id = reference.slice(3).trim();
  return id || null;
}

export async function loadExchangeDates(referenceNumbers: Array<string | null | undefined>) {
  const ids = [...new Set(referenceNumbers.map(exchangeIdFromReference).filter(Boolean))] as string[];
  if (ids.length === 0) return new Map<string, Date>();
  const rows = await ExchangeEntry.findAll({
    where: { id: ids },
    attributes: ["id", "date"],
  });
  return new Map(rows.map((row) => [row.id, row.date]));
}

export function effectivePaymentDate(
  payment: {
    date: Date;
    referenceNumber?: string | null;
    sale?: { date?: Date | null } | null;
    purchase?: { date?: Date | null } | null;
  },
  exchangeDates: Map<string, Date>,
) {
  if (payment.sale?.date) return payment.sale.date;
  if (payment.purchase?.date) return payment.purchase.date;
  const exchangeId = exchangeIdFromReference(payment.referenceNumber);
  if (exchangeId && exchangeDates.get(exchangeId)) return exchangeDates.get(exchangeId)!;
  return payment.date;
}

export const paymentVoucherIncludes = [
  { model: Sale, as: "sale", attributes: ["id", "date", "invoiceNumber"], required: false },
  { model: Purchase, as: "purchase", attributes: ["id", "date", "invoiceNumber"], required: false },
];
