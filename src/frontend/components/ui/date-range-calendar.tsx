"use client";

import { useEffect, useState } from "react";
import { addMonths, format, isBefore, isSameDay, subMonths } from "date-fns";
import { Calendar, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/frontend/components/ui/dropdown-menu";
import { MonthGrid } from "@/frontend/components/ui/month-grid";
import { businessToday, parseYmd, toYmd } from "@/shared/utils/dates";
import { cn } from "@/shared/utils/helpers";

export function formatDateRangeLabel(from?: string, to?: string) {
  const fromDate = parseYmd(from);
  const toDate = parseYmd(to);
  if (fromDate && toDate) {
    return from === to
      ? format(fromDate, "dd MMM yyyy")
      : `${format(fromDate, "dd MMM")} – ${format(toDate, "dd MMM yyyy")}`;
  }
  return "All dates";
}

/** Gold Shop–style click-click date range calendar (global reusable). */
export function DateRangeCalendarPicker({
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
  const fromDate = parseYmd(from);
  const toDate = parseYmd(to);
  const hasFilter = Boolean(from || to);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => fromDate || toDate || new Date());
  const [rangeAnchor, setRangeAnchor] = useState<Date | null>(null);

  useEffect(() => {
    if (!open) {
      setRangeAnchor(null);
      return;
    }
    setMonth(parseYmd(from) || parseYmd(to) || new Date());
  }, [open, from, to]);

  function applyRange(nextFrom: string, nextTo: string) {
    if (onRangeChange) {
      onRangeChange(nextFrom, nextTo);
      return;
    }
    onFromChange?.(nextFrom);
    onToChange?.(nextTo);
  }

  function selectDay(day: Date) {
    const dayStr = toYmd(day);

    if (!rangeAnchor) {
      applyRange(dayStr, dayStr);
      setRangeAnchor(day);
      return;
    }

    if (isSameDay(day, rangeAnchor)) {
      applyRange(dayStr, dayStr);
      return;
    }

    const anchorStr = toYmd(rangeAnchor);
    if (isBefore(day, rangeAnchor)) {
      applyRange(dayStr, anchorStr);
    } else {
      applyRange(anchorStr, dayStr);
    }
    setRangeAnchor(null);
  }

  function clearDates() {
    if (onRangeChange) {
      onRangeChange("", "");
      return;
    }
    onFromChange?.("");
    onToChange?.("");
  }

  function applyLastSixMonths() {
    const today = parseYmd(businessToday())!;
    applyRange(toYmd(subMonths(today, 6)), toYmd(today));
    setRangeAnchor(null);
    setOpen(false);
  }

  const rangeLabel =
    fromDate && toDate
      ? formatDateRangeLabel(from, to)
      : "Click a date · click another for a range";

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="Date range"
          className={cn(
            "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] text-[var(--brown)] transition-colors hover:border-[var(--gs-primary)]",
            hasFilter &&
              "border-[var(--gs-primary)]/40 bg-[var(--gs-primary)]/10 text-[var(--gs-primary)]",
            className
          )}
        >
          <Calendar size={16} />
          <span className="sr-only">Date range</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-auto p-3"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <MonthGrid
          month={month}
          rangeFrom={fromDate}
          rangeTo={toDate}
          onSelectDay={selectDay}
          onPrevMonth={() => setMonth((m) => subMonths(m, 1))}
          onNextMonth={() => setMonth((m) => addMonths(m, 1))}
        />

        <p className="mt-2 text-center text-[11px] font-medium text-[var(--brown-light)]">
          {rangeLabel}
        </p>

        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--gs-border)] pt-2">
          <button
            type="button"
            className="h-8 rounded-lg px-2 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream)]"
            onClick={applyLastSixMonths}
          >
            6 months
          </button>
          {hasFilter && (
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream)]"
              onClick={clearDates}
            >
              <X size={12} /> Clear
            </button>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
