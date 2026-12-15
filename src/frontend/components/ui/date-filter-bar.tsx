"use client";

import { Suspense } from "react";
import { PeriodFilter } from "@/frontend/components/ui/period-filter";
import { formatDateRangeLabel } from "@/frontend/components/ui/date-range-calendar";
import { useUrlDateRange } from "@/frontend/hooks/use-url-date-range";
import type { DatePeriod } from "@/shared/utils/dates";
import { cn } from "@/shared/utils/helpers";

/** Drop-in Gold Shop date filter for any list/register (URL-synced). */
export function DateFilterBar({
  className,
  defaultPeriod,
  showLabel = true,
}: {
  className?: string;
  defaultPeriod?: DatePeriod;
  showLabel?: boolean;
}) {
  return (
    <Suspense
      fallback={
        <div className={cn("flex h-8 min-w-[10rem] items-center text-[11px] text-[var(--brown-light)]", className)}>
          Loading dates…
        </div>
      }
    >
      <DateFilterBarInner
        className={className}
        defaultPeriod={defaultPeriod}
        showLabel={showLabel}
      />
    </Suspense>
  );
}

function DateFilterBarInner({
  className,
  defaultPeriod,
  showLabel = true,
}: {
  className?: string;
  defaultPeriod?: DatePeriod;
  showLabel?: boolean;
}) {
  const { dateFrom, dateTo, period, setPeriod, pushDates } = useUrlDateRange({
    defaultPeriod,
  });

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <PeriodFilter
        period={period}
        onPeriodChange={setPeriod}
        from={dateFrom}
        to={dateTo}
        onRangeChange={(from, to) => pushDates(from, to, "custom")}
      />
      {showLabel && (dateFrom || dateTo) ? (
        <span className="text-[11px] font-medium text-[var(--brown-light)]">
          {formatDateRangeLabel(dateFrom, dateTo)}
        </span>
      ) : null}
    </div>
  );
}

export { useUrlDateRange };
