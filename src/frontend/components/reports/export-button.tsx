"use client";

import { useState } from "react";
import { ReportExportIcons } from "@/frontend/components/reports/report-export-icons";
import type { ReportExportFormat } from "@/shared/utils/report-export";

interface ExportButtonProps {
  /** Gold Shop dual export. Prefer this over legacy void CSV callbacks. */
  onExport: ((format: ReportExportFormat) => Promise<void> | void) | (() => Promise<void> | void);
  label?: string;
  className?: string;
  disabled?: boolean;
}

/** Backward-compatible export control — renders Gold Shop Excel/PDF icons. */
export function ExportButton({ onExport, className = "", disabled = false }: ExportButtonProps) {
  const [exporting, setExporting] = useState(false);

  const handleExport = async (format: ReportExportFormat) => {
    try {
      setExporting(true);
      if (onExport.length >= 1) {
        await (onExport as (format: ReportExportFormat) => Promise<void> | void)(format);
      } else {
        await (onExport as () => Promise<void> | void)();
      }
    } catch (err) {
      console.error("Export error:", err);
    } finally {
      setExporting(false);
    }
  };

  return (
    <ReportExportIcons
      className={className}
      disabled={disabled || exporting}
      onExport={handleExport}
    />
  );
}
