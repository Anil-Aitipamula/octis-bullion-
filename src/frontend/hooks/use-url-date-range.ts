"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  businessToday,
  datesForPeriod,
  type DatePeriod,
} from "@/shared/utils/dates";

function inferPeriod(from: string, to: string): DatePeriod {
  const today = businessToday();
  if (!from && !to) return "custom";
  if (from === today && to === today) return "today";
  const month = datesForPeriod("month", today);
  if (from === month.from && to === month.to) return "month";
  return "custom";
}

/**
 * Global URL-synced date range for Bullion (`dateFrom` / `dateTo` query params).
 * Use with PeriodFilter / DateRangeCalendarPicker anywhere in the app.
 */
export function useUrlDateRange(options?: { defaultPeriod?: DatePeriod }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const dateFrom = searchParams.get("dateFrom") ?? "";
  const dateTo = searchParams.get("dateTo") ?? "";
  const periodParam = searchParams.get("period") as DatePeriod | null;
  const period: DatePeriod =
    periodParam === "today" || periodParam === "month" || periodParam === "custom"
      ? periodParam
      : options?.defaultPeriod ?? inferPeriod(dateFrom, dateTo);

  const pushDates = useCallback(
    (from: string, to: string, nextPeriod?: DatePeriod) => {
      const params = new URLSearchParams(searchParams.toString());
      if (from) params.set("dateFrom", from);
      else params.delete("dateFrom");
      if (to) params.set("dateTo", to);
      else params.delete("dateTo");
      const p = nextPeriod ?? inferPeriod(from, to);
      if (p) params.set("period", p);
      else params.delete("period");
      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router, searchParams]
  );

  const setPeriod = useCallback(
    (next: DatePeriod) => {
      if (next === "custom") {
        pushDates(dateFrom, dateTo, "custom");
        return;
      }
      const { from, to } = datesForPeriod(next);
      pushDates(from, to, next);
    },
    [dateFrom, dateTo, pushDates]
  );

  const setFrom = useCallback(
    (from: string) => pushDates(from, dateTo || from, "custom"),
    [dateTo, pushDates]
  );

  const setTo = useCallback(
    (to: string) => pushDates(dateFrom || to, to, "custom"),
    [dateFrom, pushDates]
  );

  const clear = useCallback(() => pushDates("", "", "custom"), [pushDates]);

  return useMemo(
    () => ({
      dateFrom,
      dateTo,
      period,
      setPeriod,
      setFrom,
      setTo,
      clear,
      pushDates,
    }),
    [clear, dateFrom, dateTo, period, pushDates, setFrom, setPeriod, setTo]
  );
}
