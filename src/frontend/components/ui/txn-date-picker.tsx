"use client";

import { useState, type CSSProperties } from "react";
import { addMonths, format, subMonths } from "date-fns";
import { Calendar } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/frontend/components/ui/dropdown-menu";
import { MonthGrid } from "@/frontend/components/ui/month-grid";
import { businessToday, parseYmd, toYmd } from "@/shared/utils/dates";
import { cn } from "@/shared/utils/helpers";

function formatTxnDateDisplay(value: string) {
  const parsed = parseYmd(value);
  if (!parsed) return "";
  return format(parsed, "dd/MM/yyyy");
}

/**
 * Single transaction date picker — Gold Shop TxnDatePicker,
 * using Bullion MonthGrid + input-gold.
 */
export function TxnDatePicker({
  value,
  onChange,
  label = "Date:",
  labelClassName = "mb-1 block text-[10px] font-bold uppercase tracking-wider",
  labelStyle = { color: "#9a7209" },
  placeholder = "Select date",
  maxDate,
  className = "",
  inputClassName = "input-gold input-gold-sm w-full",
  showToday = true,
  showClear = true,
  disabled = false,
}: {
  value: string;
  onChange: (ymd: string) => void;
  label?: string | null;
  labelClassName?: string;
  labelStyle?: CSSProperties;
  placeholder?: string;
  /** Optional upper bound (yyyy-MM-dd). Omit to allow any date. */
  maxDate?: string;
  className?: string;
  inputClassName?: string;
  showToday?: boolean;
  showClear?: boolean;
  disabled?: boolean;
}) {
  const selected = parseYmd(value);
  const max = maxDate ? parseYmd(maxDate) : null;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => selected || parseYmd(businessToday())!);

  function selectDay(day: Date) {
    onChange(toYmd(day));
    setOpen(false);
  }

  function handleToday() {
    onChange(businessToday());
    setOpen(false);
  }

  function handleClear() {
    onChange("");
    setOpen(false);
  }

  return (
    <div className={className}>
      {label ? (
        <label className={labelClassName} style={labelStyle}>
          {label}
        </label>
      ) : null}
      <DropdownMenu
        open={disabled ? false : open}
        onOpenChange={(next) => {
          if (disabled) return;
          if (next) setMonth(parseYmd(value) || parseYmd(businessToday())!);
          setOpen(next);
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className={cn(
              inputClassName,
              "inline-flex items-center justify-between gap-2 text-left",
              !value && "text-[var(--text-muted)]",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <span className="truncate font-mono">
              {value ? formatTxnDateDisplay(value) : placeholder}
            </span>
            <Calendar size={14} className="shrink-0 text-[var(--gs-primary)] opacity-80" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="w-[min(17rem,calc(100vw-1rem))] max-h-[min(24rem,calc(100dvh-2rem))] overflow-y-auto border-[var(--gs-border)] bg-[#fefdfb] p-3"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <MonthGrid
            className="w-full"
            month={month}
            selected={selected}
            onSelectDay={selectDay}
            onPrevMonth={() => setMonth((m) => subMonths(m, 1))}
            onNextMonth={() => setMonth((m) => addMonths(m, 1))}
            maxDate={max}
          />
          {(showClear || showToday) && (
            <div className="mt-3 flex items-center justify-between border-t border-[var(--gs-border)] pt-2">
              {showClear ? (
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-xs font-medium text-[var(--brown-light)] hover:text-[var(--brown)]"
                >
                  Clear
                </button>
              ) : (
                <span />
              )}
              {showToday ? (
                <button
                  type="button"
                  onClick={handleToday}
                  className="text-xs font-semibold text-[var(--gs-primary)] hover:opacity-80"
                >
                  Today
                </button>
              ) : null}
            </div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
