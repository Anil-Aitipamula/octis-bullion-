"use client";

import { Suspense } from "react";
import { DateRangeCalendarPicker } from "@/frontend/components/ui/date-range-calendar";
import { ReportExportIcons } from "@/frontend/components/reports/report-export-icons";
import { useUrlDateRange } from "@/frontend/hooks/use-url-date-range";
import { formatDateRangeLabel } from "@/frontend/components/ui/date-range-calendar";

/**
 * Gold Shop ReportTitleToolbar — title | dates | Generate | Excel/PDF.
 */
export function ReportTitleToolbar({
  title,
  onGenerate,
  onExport,
  loading = false,
  exportDisabled = false,
  showDates = true,
  extra = null,
}: {
  title: string;
  onGenerate?: () => void;
  onExport?: (format: "excel" | "pdf") => void;
  loading?: boolean;
  exportDisabled?: boolean;
  showDates?: boolean;
  extra?: React.ReactNode;
}) {
  return (
    <div className="relative z-20 border-b border-[var(--gs-border)] p-4">
      <div className="flex min-w-0 items-center gap-3">
        <h3 className="shrink-0 text-base font-semibold tracking-tight text-[var(--text-primary)]">
          {title}
        </h3>
        <div className="ml-auto flex shrink-0 flex-nowrap items-center gap-2">
          {extra}
          {showDates ? (
            <Suspense fallback={null}>
              <ToolbarDates />
            </Suspense>
          ) : null}
          {onGenerate ? (
            <button
              type="button"
              onClick={onGenerate}
              disabled={loading}
              className="btn-gold shrink-0 rounded-xl px-6 py-2.5 text-sm font-bold text-white transition-all disabled:opacity-50"
              style={{ background: "#6b3a2a" }}
            >
              {loading ? "Generating..." : "Generate Report"}
            </button>
          ) : null}
          {onExport ? (
            <ReportExportIcons disabled={exportDisabled || loading} onExport={onExport} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ToolbarDates() {
  const { dateFrom, dateTo, pushDates } = useUrlDateRange();
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="hidden whitespace-nowrap text-xs font-medium text-[var(--brown-light)] sm:inline">
        {dateFrom || dateTo ? formatDateRangeLabel(dateFrom, dateTo) : "All dates"}
      </span>
      <DateRangeCalendarPicker
        from={dateFrom}
        to={dateTo}
        onRangeChange={(from, to) => pushDates(from, to, "custom")}
      />
    </div>
  );
}
