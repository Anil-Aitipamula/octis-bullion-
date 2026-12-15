"use client";

import { Loader2 } from "lucide-react";
import { DateRangeCalendarPicker } from "@/frontend/components/ui/date-range-calendar";
import type { DatePeriod } from "@/shared/utils/dates";
import { cn } from "@/shared/utils/helpers";

export const PERIOD_OPTIONS: Array<{ key: DatePeriod; label: string }> = [
  { key: "today", label: "Today" },
  { key: "month", label: "This month" },
  { key: "custom", label: "Date range" },
];

/** Gold Shop Today / This month / Date range pills + calendar (global reusable). */
export function PeriodFilter({
  period,
  onPeriodChange,
  from,
  to,
  onFromChange,
  onToChange,
  onRangeChange,
  rangeLoading = false,
  className,
}: {
  period: DatePeriod;
  onPeriodChange?: (period: DatePeriod) => void;
  from?: string;
  to?: string;
  onFromChange?: (value: string) => void;
  onToChange?: (value: string) => void;
  onRangeChange?: (from: string, to: string) => void;
  rangeLoading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex flex-wrap items-center gap-2", className)}>
      {period === "custom" && (
        <div className="inline-flex items-center gap-1.5">
          <DateRangeCalendarPicker
            from={from}
            to={to}
            onFromChange={onFromChange}
            onToChange={onToChange}
            onRangeChange={onRangeChange}
          />
          {rangeLoading && (
            <Loader2 size={12} className="shrink-0 animate-spin text-[var(--gs-primary)]" />
          )}
        </div>
      )}
      <div className="inline-flex rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-1">
        {PERIOD_OPTIONS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => onPeriodChange?.(key)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all sm:text-xs",
              period === key
                ? "bg-[var(--gs-primary)] text-white shadow-xs"
                : "text-[var(--brown)] hover:bg-white/60"
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Calendar-only date range control. */
export function DateRangeFilter({
  from,
  to,
  onFromChange,
  onToChange,
  onRangeChange,
  className,
}: {
  from?: string;
  to?: string;
  onFromChange?: (value: string) => void;
  onToChange?: (value: string) => void;
  onRangeChange?: (from: string, to: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex items-center", className)}>
      <DateRangeCalendarPicker
        from={from}
        to={to}
        onFromChange={onFromChange}
        onToChange={onToChange}
        onRangeChange={onRangeChange}
      />
    </div>
  );
}
