import Decimal from "decimal.js";
import type { PostedPaymentVoucher } from "@/shared/types/payment-voucher";

/** Invoice cash settlement fields stamped onto PAY/REC / delivery slips for print. */
export function invoicePrintSettlement(opts: {
  invoiceTotal: string | number | null | undefined;
  amountPaid: string | number | null | undefined;
}): {
  invoiceTotalAmount: string;
  invoiceAmountPaid: string;
  invoiceBalanceDue: string;
} {
  const total = new Decimal(opts.invoiceTotal || 0).toDecimalPlaces(2);
  const paid = new Decimal(opts.amountPaid || 0).toDecimalPlaces(2);
  const balance = Decimal.max(total.minus(paid), 0).toDecimalPlaces(2);
  return {
    invoiceTotalAmount: total.toFixed(2),
    invoiceAmountPaid: paid.toFixed(2),
    invoiceBalanceDue: balance.toFixed(2),
  };
}

/** Synthetic metal delivery/receipt slip (not a Payment row) for print after Delivered. */
export function buildMetalDeliverySlip(opts: {
  invoiceId: string;
  invoiceNumber: string;
  partyName: string;
  weightGrams: string | number;
  metalLabel: string;
  /** Sale → customer takes metal; Purchase → shop receives metal */
  direction: "OUT" | "IN";
  date?: string | Date | null;
  invoiceTotal?: string | number | null;
  amountPaid?: string | number | null;
  notes?: string | null;
}): PostedPaymentVoucher {
  const settlement = invoicePrintSettlement({
    invoiceTotal: opts.invoiceTotal,
    amountPaid: opts.amountPaid,
  });
  const isOut = opts.direction === "OUT";
  return {
    id: `delivery-${opts.invoiceId}`,
    paymentNumber: `${opts.invoiceNumber}-DLV`,
    type: isOut ? "PAYMENT_RECEIVED" : "PAYMENT_MADE",
    partyName: opts.partyName,
    date: opts.date || new Date().toISOString(),
    amount: "0",
    paymentMode: "METAL",
    referenceNumber: null,
    notes:
      opts.notes ||
      (isOut ? "Metal delivered against invoice" : "Metal received against invoice"),
    status: "POSTED",
    linkedPurchaseId: isOut ? null : opts.invoiceId,
    linkedSaleId: isOut ? opts.invoiceId : null,
    linkedInvoiceNumber: opts.invoiceNumber,
    metalWeightGrams: String(opts.weightGrams || "0"),
    metalLabel: opts.metalLabel,
    ...settlement,
  };
}
