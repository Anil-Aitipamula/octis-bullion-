/** Four shop fulfillment statuses for a purchase (payment × delivery). */

export type PurchaseFulfillmentKey =
  | "PAY_PEND_DEL_PEND"
  | "PAY_DONE_DEL_PEND"
  | "PAY_PEND_DEL_DONE"
  | "PAY_DONE_DEL_DONE";

export const PURCHASE_FULFILLMENT_OPTIONS: Array<{
  key: PurchaseFulfillmentKey;
  label: string;
  /** Compact label for dense register selects */
  shortLabel: string;
  paymentDone: boolean;
  deliveryDone: boolean;
}> = [
  {
    key: "PAY_PEND_DEL_PEND",
    label: "Open",
    shortLabel: "Open",
    paymentDone: false,
    deliveryDone: false,
  },
  {
    key: "PAY_DONE_DEL_PEND",
    label: "Paid · undelivered",
    shortLabel: "Paid · undeliv",
    paymentDone: true,
    deliveryDone: false,
  },
  {
    key: "PAY_PEND_DEL_DONE",
    label: "Delivered · unpaid",
    shortLabel: "Deliv · unpaid",
    paymentDone: false,
    deliveryDone: true,
  },
  {
    key: "PAY_DONE_DEL_DONE",
    label: "Complete",
    shortLabel: "Complete",
    paymentDone: true,
    deliveryDone: true,
  },
];

export function fulfillmentKeyFromFlags(
  paymentDone: boolean,
  deliveryDone: boolean,
): PurchaseFulfillmentKey {
  if (paymentDone && deliveryDone) return "PAY_DONE_DEL_DONE";
  if (paymentDone) return "PAY_DONE_DEL_PEND";
  if (deliveryDone) return "PAY_PEND_DEL_DONE";
  return "PAY_PEND_DEL_PEND";
}

export function fulfillmentLabel(paymentDone: boolean, deliveryDone: boolean): string {
  const key = fulfillmentKeyFromFlags(paymentDone, deliveryDone);
  return PURCHASE_FULFILLMENT_OPTIONS.find((o) => o.key === key)!.label;
}

export function flagsFromFulfillmentKey(key: PurchaseFulfillmentKey) {
  const option = PURCHASE_FULFILLMENT_OPTIONS.find((o) => o.key === key);
  return {
    paymentDone: option?.paymentDone ?? false,
    deliveryDone: option?.deliveryDone ?? false,
  };
}
