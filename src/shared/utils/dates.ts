import { format, startOfMonth } from "date-fns";

/** Local calendar day as YYYY-MM-DD (shop today). */
export function businessToday(date = new Date()): string {
  return format(date, "yyyy-MM-dd");
}

export function toYmd(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function parseYmd(value?: string | null): Date | null {
  if (!value) return null;
  try {
    const parsed = new Date(`${value.length === 10 ? value : value.slice(0, 10)}T12:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  } catch {
    return null;
  }
}

export function startOfMonthYmd(date = new Date()): string {
  return toYmd(startOfMonth(date));
}

export type DatePeriod = "today" | "month" | "custom";

export function datesForPeriod(period: DatePeriod, today = businessToday()): { from: string; to: string } {
  if (period === "today") return { from: today, to: today };
  if (period === "month") return { from: startOfMonthYmd(), to: today };
  return { from: "", to: "" };
}

/** Inclusive YYYY-MM-DD range check for list rows. */
export function inDateRange(
  date: string | Date | null | undefined,
  dateFrom?: string | null,
  dateTo?: string | null
): boolean {
  if (!dateFrom && !dateTo) return true;
  if (date == null || date === "") return false;
  const day =
    typeof date === "string"
      ? date.slice(0, 10)
      : toYmd(date);
  if (dateFrom && day < dateFrom) return false;
  if (dateTo && day > dateTo) return false;
  return true;
}
