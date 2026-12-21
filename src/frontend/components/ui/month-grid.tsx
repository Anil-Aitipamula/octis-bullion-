"use client";

import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  isWithinInterval,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/shared/utils/helpers";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function MonthGrid({
  month,
  selected,
  rangeFrom,
  rangeTo,
  onSelectDay,
  onPrevMonth,
  onNextMonth,
  maxDate = null,
  className,
}: {
  month: Date;
  selected?: Date | null;
  rangeFrom?: Date | null;
  rangeTo?: Date | null;
  onSelectDay: (day: Date) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  maxDate?: Date | null;
  className?: string;
}) {
  const max = maxDate ? startOfDay(maxDate) : null;
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  });
  const monthLabel = format(month, "MMMM yyyy");

  return (
    <div className={cn("w-[220px] max-w-full", className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onPrevMonth}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--brown-light)] hover:bg-[var(--cream)] hover:text-[var(--brown)]"
          aria-label={`Previous month (${monthLabel})`}
        >
          <ChevronLeft size={14} />
        </button>
        <span className="flex-1 text-center text-xs font-semibold text-[var(--brown)]">
          {format(month, "MMM yyyy")}
        </span>
        <button
          type="button"
          onClick={onNextMonth}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--brown-light)] hover:bg-[var(--cream)] hover:text-[var(--brown)]"
          aria-label={`Next month (${monthLabel})`}
        >
          <ChevronRight size={14} />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7 gap-0.5">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="py-1 text-center text-[10px] font-semibold text-[var(--brown-light)]"
          >
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {days.map((day) => {
          const inMonth = isSameMonth(day, month);
          const isRangeStart = rangeFrom && isSameDay(day, rangeFrom);
          const isRangeEnd = rangeTo && isSameDay(day, rangeTo);
          const isSelected =
            (selected && isSameDay(day, selected)) || isRangeStart || isRangeEnd;
          const inRange =
            rangeFrom &&
            rangeTo &&
            isWithinInterval(day, {
              start: isBefore(rangeFrom, rangeTo) ? rangeFrom : rangeTo,
              end: isAfter(rangeFrom, rangeTo) ? rangeFrom : rangeTo,
            });
          const isDisabled = Boolean(max && isAfter(startOfDay(day), max));

          return (
            <button
              key={day.toISOString()}
              type="button"
              disabled={isDisabled}
              aria-label={format(day, "dd MMMM yyyy")}
              aria-pressed={Boolean(isSelected)}
              onClick={() => !isDisabled && onSelectDay(day)}
              className={cn(
                "h-8 w-full min-w-0 rounded-md text-xs font-medium transition-colors",
                !inMonth && "text-[var(--text-muted)]/40",
                isDisabled && "cursor-not-allowed opacity-35",
                inMonth &&
                  !isSelected &&
                  !inRange &&
                  !isDisabled &&
                  "text-[var(--text-primary)] hover:bg-[var(--cream)]",
                inRange && !isSelected && "bg-[var(--gs-primary)]/10 text-[var(--text-primary)]",
                isSelected &&
                  "bg-[var(--gs-primary)] text-white hover:bg-[var(--gs-primary)]/90"
              )}
            >
              {format(day, "d")}
            </button>
          );
        })}
      </div>
    </div>
  );
}
