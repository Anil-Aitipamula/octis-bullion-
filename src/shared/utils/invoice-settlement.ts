import Decimal from "decimal.js";

/** Payment status on purchase/sale invoices (money axis). */
export type InvoicePaymentStatus = "PENDING" | "PARTIAL" | "PAID";

/** Delivery status (metal axis). */
export type InvoiceDeliveryStatus = "PENDING" | "DELIVERED";

export const INVOICE_PAYMENT_STATUS_OPTIONS: Array<{
  key: InvoicePaymentStatus;
  label: string;
  shortLabel: string;
}> = [
  { key: "PENDING", label: "Pending", shortLabel: "Pending" },
  { key: "PARTIAL", label: "Partial payment", shortLabel: "Partial" },
  { key: "PAID", label: "Fully paid", shortLabel: "Paid" },
];

export const INVOICE_DELIVERY_STATUS_OPTIONS: Array<{
  key: InvoiceDeliveryStatus;
  label: string;
  shortLabel: string;
}> = [
  { key: "PENDING", label: "Pending", shortLabel: "Pending" },
  { key: "DELIVERED", label: "Delivered", shortLabel: "Delivered" },
];

export function paymentStatusFromAmounts(
  totalAmount: string | number | Decimal,
  amountPaid: string | number | Decimal,
): InvoicePaymentStatus {
  const total = new Decimal(totalAmount || 0);
  const paid = new Decimal(amountPaid || 0);
  if (paid.lte(0)) return "PENDING";
  if (total.lte(0)) return paid.gt(0) ? "PAID" : "PENDING";
  if (paid.plus(0.009).gte(total)) return "PAID";
  return "PARTIAL";
}

export function deliveryStatusFromFlag(deliveryDone: boolean): InvoiceDeliveryStatus {
  return deliveryDone ? "DELIVERED" : "PENDING";
}

export function paymentLabel(status: InvoicePaymentStatus): string {
  return INVOICE_PAYMENT_STATUS_OPTIONS.find((o) => o.key === status)?.label || status;
}

export function deliveryLabel(status: InvoiceDeliveryStatus): string {
  return INVOICE_DELIVERY_STATUS_OPTIONS.find((o) => o.key === status)?.label || status;
}

/** Derive invoice paymentMode label from cash/bank split (Gold Shop style). */
export function paymentModeFromSplit(cashAmount: Decimal, bankAmount: Decimal): "CASH" | "BANK_TRANSFER" | "OTHER" {
  const cash = cashAmount.gt(0);
  const bank = bankAmount.gt(0);
  if (cash && bank) return "OTHER";
  if (bank) return "BANK_TRANSFER";
  if (cash) return "CASH";
  return "CASH";
}

