import Decimal from "decimal.js";

/** Available weight from the buckets shown on Stock Master and Stock Wise Inventory. */
export function stockCurrentFromBuckets(input: {
  opening: Decimal;
  purchased: Decimal;
  sold: Decimal;
  adjustmentIncrease: Decimal;
  adjustmentDecrease: Decimal;
  exchangeReceipt: Decimal;
  exchangeIssue: Decimal;
  refineIn?: Decimal;
  refineOut?: Decimal;
}): Decimal {
  return input.opening
    .plus(input.purchased)
    .minus(input.sold)
    .plus(input.adjustmentIncrease)
    .minus(input.adjustmentDecrease)
    .plus(input.exchangeReceipt)
    .minus(input.exchangeIssue)
    .plus(input.refineIn || new Decimal(0))
    .minus(input.refineOut || new Decimal(0));
}
