import { VOUCHER_SEQUENCE_START } from "@/shared/voucher/prefixes";

/** YY from a txn date (Gold Shop). */
export function voucherYear(txnDate?: string | Date | null): string {
  const raw =
    typeof txnDate === "string"
      ? txnDate.slice(0, 10)
      : txnDate instanceof Date
        ? txnDate.toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);
  const d = new Date(`${raw}T12:00:00`);
  if (Number.isNaN(d.getTime())) {
    return new Date().toISOString().slice(2, 4);
  }
  return String(d.getFullYear()).slice(-2);
}

export function voucherHead(prefix: string, yy: string) {
  return `${prefix}-${yy}-`;
}

/** Build PREFIX-YY-NNNN (no zero-pad; Gold Shop style). */
export function formatVoucherNumber(prefix: string, yy: string, seq: number) {
  return `${voucherHead(prefix, yy)}${seq}`;
}

/** Max numeric suffix for PREFIX-YY- among existing voucher strings. */
export function maxVoucherSequence(
  existing: Array<string | null | undefined>,
  prefix: string,
  yy: string,
): number {
  const head = voucherHead(prefix, yy);
  let max = 0;
  for (const value of existing) {
    const text = String(value || "");
    if (!text.startsWith(head)) continue;
    const suffix = text.slice(head.length);
    if (!/^\d+$/.test(suffix)) continue;
    const n = Number.parseInt(suffix, 10);
    if (Number.isFinite(n)) max = Math.max(max, n);
  }
  return max;
}

/** Next sequence: start at 1001, else max+1. */
export function nextVoucherSequence(
  existing: Array<string | null | undefined>,
  prefix: string,
  yy: string,
): number {
  const max = maxVoucherSequence(existing, prefix, yy);
  return max >= VOUCHER_SEQUENCE_START ? max + 1 : VOUCHER_SEQUENCE_START;
}

export function isFormattedVoucher(value: string, prefix?: string): boolean {
  const text = value.trim();
  if (prefix) {
    return new RegExp(`^${prefix}-\\d{2}-\\d+$`).test(text);
  }
  return /^[A-Z]+-\d{2}-\d+$/.test(text);
}
