type DatedParent = { date?: Date | string | null; effectiveDate?: Date | string | null } | null | undefined;

function asDate(value?: Date | string | null) {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Stock rows follow the voucher day, not the later reverse-and-repost timestamp. */
export function stockBusinessDate(movement: {
  createdAt?: Date | string | null;
  purchase?: DatedParent;
  sale?: DatedParent;
  exchange?: DatedParent;
  refine?: DatedParent;
  adjustment?: DatedParent;
  openingStock?: DatedParent;
}) {
  return (
    asDate(movement.purchase?.date) ||
    asDate(movement.sale?.date) ||
    asDate(movement.exchange?.date) ||
    asDate(movement.refine?.date) ||
    asDate(movement.adjustment?.date) ||
    asDate(movement.openingStock?.effectiveDate) ||
    asDate(movement.createdAt) ||
    new Date()
  );
}
