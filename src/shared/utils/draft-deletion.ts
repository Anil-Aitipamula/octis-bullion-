export const DRAFT_DELETION_PREFIX = "Deleted before posting: ";
export const TRADE_DELETION_PREFIX = "Deleted: ";

export function isDeletedTrade(row: { status: string; cancelReason?: string | null }) {
  const reason = row.cancelReason || "";
  return row.status === "CANCELLED" && (
    reason === "Deleted before posting" ||
    reason.startsWith(DRAFT_DELETION_PREFIX) ||
    reason.startsWith(TRADE_DELETION_PREFIX)
  );
}
