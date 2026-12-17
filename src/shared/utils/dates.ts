import { format, startOfMonth } from "date-fns";

/** Shop today as YYYY-MM-DD, regardless of the browser or server timezone. */
export function businessToday(date = new Date()): string {
  return shopCalendarDay(date);
}

/** India shop calendar day, stable on a UTC server and in the browser. */
export function shopCalendarDay(value: Date): string {
  const shifted = new Date(value.getTime() + (5 * 60 + 30) * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Inclusive start of a shop calendar day (IST). */
export function shopDayStart(ymd: string): Date {
  return new Date(`${ymd}T00:00:00+05:30`);
}

/** Inclusive end of a shop calendar day (IST). */
export function shopDayEnd(ymd: string): Date {
  return new Date(`${ymd}T23:59:59.999+05:30`);
}

/** Shop calendar day for a date-only string or a timestamp. */
export function shopDayKey(date: string | Date | null | undefined): string {
  if (date == null || date === "") return "";
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const parsed = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(parsed.getTime())) return "";
  return shopCalendarDay(parsed);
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
  if (period === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  return { from: "", to: "" };
}

export function resolveDateRange(
  query: { dateFrom?: string | null; dateTo?: string | null; period?: string | null },
  defaultPeriod: DatePeriod = "custom",
): { from: string; to: string } {
  const from = query.dateFrom || "";
  const to = query.dateTo || "";
  if (from || to) return from && to && from > to ? { from: to, to: from } : { from, to };
  if (query.period === "today" || query.period === "month" || query.period === "custom") {
    return datesForPeriod(query.period);
  }
  return datesForPeriod(defaultPeriod);
}

/** Inclusive YYYY-MM-DD range check for list rows. */
export function inDateRange(
  date: string | Date | null | undefined,
  dateFrom?: string | null,
  dateTo?: string | null
): boolean {
  if (!dateFrom && !dateTo) return true;
  if (date == null || date === "") return false;
  const day = shopDayKey(date);
  if (!day) return false;
  if (dateFrom && day < dateFrom) return false;
  if (dateTo && day > dateTo) return false;
  return true;
}
