import Decimal from "decimal.js";

/**
 * Previous, current, and resulting party cash for one sale.
 * A posted sale is already inside the Phase 1 party balance, so previous is that balance minus this invoice.
 * A draft is not inside the balance yet, so resulting adds the invoice.
 * The invoice amount is the stored weight × shop rate. Making, discount, and other charges are not applied.
 */
export function saleOutstandingTrail(input: {
  partyBalance: Decimal;
  invoiceAmount: Decimal;
  posted: boolean;
}): { previous: string; current: string; resulting: string } {
  const previous = input.posted
    ? input.partyBalance.minus(input.invoiceAmount)
    : input.partyBalance;
  const resulting = input.posted
    ? input.partyBalance
    : input.partyBalance.plus(input.invoiceAmount);
  return {
    previous: previous.toFixed(2),
    current: input.invoiceAmount.toFixed(2),
    resulting: resulting.toFixed(2),
  };
}
