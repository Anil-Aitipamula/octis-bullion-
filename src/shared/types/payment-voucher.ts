/** Printable PAY / REC slip payload returned after invoice cash/bank posting. */
export type PostedPaymentVoucher = {
  id: string;
  paymentNumber: string;
  type: "PAYMENT_MADE" | "PAYMENT_RECEIVED";
  partyName: string;
  date: Date | string;
  amount: string;
  paymentMode: string;
  referenceNumber: string | null;
  notes: string | null;
  status: "POSTED" | "CANCELLED";
  linkedPurchaseId: string | null;
  linkedSaleId: string | null;
  linkedInvoiceNumber: string | null;
  /** Linked invoice metal weight (g) for bullion receipt print */
  metalWeightGrams?: string | null;
  /** e.g. Gold 24K */
  metalLabel?: string | null;
  /** Linked invoice grand total (₹) */
  invoiceTotalAmount?: string | null;
  /** Cumulative amount paid on invoice after this slip */
  invoiceAmountPaid?: string | null;
  /** Remaining invoice balance after this slip */
  invoiceBalanceDue?: string | null;
};
