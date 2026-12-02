"use client";

import { LayoutGrid } from "lucide-react";
import { ReportsNav } from "@/frontend/components/reports/reports-nav";

/** Gold Shop Financials page chrome: section label + icon module tabs with grouped reports. */
export function ReportsChrome({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[var(--brown)]">
            <LayoutGrid className="h-4 w-4 shrink-0 text-[var(--gs-primary)]" strokeWidth={2} />
            <span className="text-sm font-semibold tracking-wide">Reports</span>
            <span className="text-[var(--brown-light)]">/</span>
            <span className="truncate text-sm font-medium text-[var(--text-primary)]">
              {title}
            </span>
          </div>
          {subtitle ? (
            <p className="mt-1 text-xs text-[var(--text-tertiary)] sm:pl-6">{subtitle}</p>
          ) : null}
        </div>
        <ReportsNav variant="desktop" />
      </div>
      <ReportsNav variant="mobile" />
      {children}
    </div>
  );
}
