"use client";

import { FileSpreadsheet, FileText } from "lucide-react";

/** Gold Shop–style Excel / PDF icon buttons. */
export function ReportExportIcons({
  disabled = false,
  onExport,
  className = "",
}: {
  disabled?: boolean;
  onExport?: (format: "excel" | "pdf") => void;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <button
        type="button"
        title="Export Excel"
        aria-label="Export Excel"
        disabled={disabled}
        onClick={() => onExport?.("excel")}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] text-green-700 transition-colors hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <FileSpreadsheet size={16} />
      </button>
      <button
        type="button"
        title="Export PDF"
        aria-label="Export PDF"
        disabled={disabled}
        onClick={() => onExport?.("pdf")}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <FileText size={16} />
      </button>
    </div>
  );
}
