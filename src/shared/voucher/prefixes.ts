/** Gold Shop–style voucher prefixes used across Bullion documents. */
export const VOUCHER_PREFIX = {
  PURCHASE: "PUR",
  SALE: "SALE",
  EXCHANGE: "EXC",
  PAYMENT_MADE: "PAY",
  PAYMENT_RECEIVED: "REC",
  SHOP_EXPENSE: "EXP",
  CAPITAL_IN: "CAP",
  CAPITAL_OUT: "DRW",
  SETTLEMENT: "SET",
  RATE_BLOCK: "RB",
  WRITE_OFF: "WO",
} as const;

export type VoucherPrefix = (typeof VOUCHER_PREFIX)[keyof typeof VOUCHER_PREFIX];

/** First sequence for a new PREFIX-YY series (matches Gold Shop). */
export const VOUCHER_SEQUENCE_START = 1001;
