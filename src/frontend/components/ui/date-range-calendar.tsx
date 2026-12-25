"use client";

import { useState } from "react";
import { addMonths, format, subMonths } from "date-fns";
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
      : `${format(fromDate, fromDate.getFullYear() === toDate.getFullYear() ? "dd MMM" : "dd MMM yyyy")} – ${format(toDate, "dd MMM yyyy")}`;
  }
  if (fromDate) return `From ${format(fromDate, "dd MMM yyyy")}`;
  if (toDate) return `Through ${format(toDate, "dd MMM yyyy")}`;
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
  const [month, setMonth] = useState(() => fromDate || toDate || parseYmd(businessToday())!);
  const [rangeAnchor, setRangeAnchor] = useState<Date | null>(null);

  function changeOpen(next: boolean) {
    setRangeAnchor(null);
    if (next) setMonth(fromDate || toDate || parseYmd(businessToday())!);
    setOpen(next);
  }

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
      setRangeAnchor(day);
      applyRange(dayStr, dayStr);
      return;
    }

    const anchorStr = toYmd(rangeAnchor);
    const [first, last] = [anchorStr, dayStr].sort();
    applyRange(first, last);
    changeOpen(false);
  }

  function clearDates() {
    applyRange("", "");
    changeOpen(false);
  }

  function applyLastSixMonths() {
    const today = parseYmd(businessToday())!;
    applyRange(toYmd(subMonths(today, 6)), toYmd(today));
    changeOpen(false);
  }

  const rangeLabel = rangeAnchor
    ? `${rangeAnchor.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })} · pick end date or Done`
    : hasFilter ? formatDateRangeLabel(from, to) : "Pick a date";

  return (
    <DropdownMenu open={open} onOpenChange={changeOpen}>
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
        sideOffset={6}
        collisionPadding={8}
        className="w-[min(17rem,calc(100vw-1rem))] max-h-[min(24rem,calc(100dvh-2rem))] overflow-y-auto p-3"
      >
        <MonthGrid
          className="w-full"
          month={month}
          selected={rangeAnchor}
          rangeFrom={rangeAnchor ? null : fromDate}
          rangeTo={rangeAnchor ? null : toDate}
          onSelectDay={selectDay}
          onPrevMonth={() => setMonth((m) => subMonths(m, 1))}
          onNextMonth={() => setMonth((m) => addMonths(m, 1))}
        />

        <p className="mt-2 text-center text-[11px] font-medium text-[var(--brown-light)]">
          {rangeLabel}
        </p>

        <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-[var(--gs-border)] pt-2">
          <button
            type="button"
            className="h-8 shrink-0 rounded-lg px-2 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream)]"
            onClick={applyLastSixMonths}
          >
            6 months
          </button>
          <div className="flex items-center gap-1.5">
            {(hasFilter || rangeAnchor) && (
              <button
                type="button"
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream)]"
                onClick={clearDates}
              >
                <X size={12} /> Clear
              </button>
            )}
            {rangeAnchor && (
              <button
                type="button"
                className="inline-flex h-8 shrink-0 items-center rounded-lg bg-[var(--gs-primary)] px-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                onClick={() => changeOpen(false)}
              >
                Done
              </button>
            )}
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
