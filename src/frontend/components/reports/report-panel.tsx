"use client";

import { ReportTitleToolbar } from "@/frontend/components/reports/report-title-toolbar";

/**
 * Gold Shop report card: cream border panel + title toolbar + table body.
 */
export function ReportPanel({
  title,
  onGenerate,
  onExport,
  loading,
  exportDisabled,
  showDates = false,
  extra,
  children,
  empty,
}: {
  title: string;
  onGenerate?: () => void;
  onExport?: (format: "excel" | "pdf") => void;
  loading?: boolean;
  exportDisabled?: boolean;
  showDates?: boolean;
  extra?: React.ReactNode;
  children: React.ReactNode;
  empty?: boolean;
}) {
  return (
    <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
      <ReportTitleToolbar
        title={title}
        onGenerate={onGenerate}
        onExport={onExport}
        loading={loading}
        exportDisabled={exportDisabled}
        showDates={showDates}
        extra={extra}
      />
      <div className="overflow-x-auto">{children}</div>
      {empty ? (
        <p className="px-4 py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
          Adjust date range and filters, then click Generate Report.
        </p>
      ) : null}
    </div>
  );
}
