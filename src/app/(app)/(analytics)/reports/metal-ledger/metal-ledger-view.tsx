"use client";

import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { ReportSearchBox } from "@/frontend/components/reports/report-search-box";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { formatDate, formatGrams } from "@/shared/utils/helpers";
import type { MetalLedgerRow } from "@/backend/services/ledger-report-service";

type Report = {
  dateFrom: string | null;
  dateTo: string | null;
  metalId: string | null;
  metals: Array<{ id: string; name: string; code: string }>;
  openingBalance: string;
  closingBalance: string;
  totals: { in: string; out: string };
  rows: MetalLedgerRow[];
};

function MetalFilter({
  metals,
  metalId,
}: {
  metals: Report["metals"];
  metalId: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <select
      aria-label="Metal"
      value={metalId || ""}
      onChange={(e) => {
        const params = new URLSearchParams(searchParams.toString());
        if (e.target.value) params.set("metalId", e.target.value);
        else params.delete("metalId");
        router.push(`${pathname}?${params.toString()}`);
      }}
      className="h-10 w-[7.5rem] shrink-0 rounded-xl border border-[var(--gs-border)] bg-[#fdf8f0] px-1.5 text-sm font-bold text-[var(--brown)] focus:outline-none focus:ring-1 focus:ring-[var(--gs-primary)]"
    >
      <option value="">All metals</option>
      {metals.map((metal) => (
        <option key={metal.id} value={metal.id}>
          {metal.name}
        </option>
      ))}
    </select>
  );
}

export function MetalLedgerView({ report }: { report: Report }) {
  const router = useRouter();
  const metalName = report.metals.find((m) => m.id === report.metalId)?.name;
  const title = metalName ? `${metalName} Weight Ledger` : "Metal Weight Ledger";
  const [search, setSearch] = useState("");
  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return report.rows;
    return report.rows.filter((row) =>
      row.isOpeningBalance ||
      [row.date, row.status, row.description, row.metalName, row.purityLabel, row.movementType].join(" ").toLowerCase().includes(q),
    );
  }, [report.rows, search]);
  const visibleTotals = useMemo(() => {
    const activity = visibleRows.filter((row) => !row.isOpeningBalance);
    const inn = activity.reduce((sum, row) => sum + Number(row.weightIn || 0), 0);
    const out = activity.reduce((sum, row) => sum + Number(row.weightOut || 0), 0);
    const close = visibleRows.length > 0 ? visibleRows[visibleRows.length - 1].balance : report.openingBalance;
    return search.trim() ? { inn, out, close } : { inn: Number(report.totals.in), out: Number(report.totals.out), close: report.closingBalance };
  }, [report.closingBalance, report.openingBalance, report.totals.in, report.totals.out, search, visibleRows]);

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-metal-ledger-${dateStr}`,
      title,
      rows: visibleRows,
      columns: [
        { header: "Date", accessor: (r) => r.date },
        { header: "Status", accessor: (r) => r.status },
        { header: "Description", accessor: (r) => r.description },
        { header: "Metal In (+) (g)", accessor: (r) => r.weightIn },
        { header: "Metal Out (-) (g)", accessor: (r) => r.weightOut },
        { header: "Running Balance (g)", accessor: (r) => r.balance },
      ],
    });
  };

  return (
    <ReportPanel
      title={title}
      showDates
      onGenerate={() => router.refresh()}
      onExport={handleExport}
      exportDisabled={visibleRows.length === 0}
      extra={
        <>
          <ReportSearchBox value={search} onChange={setSearch} placeholder="Search metal ledger" />
          <Suspense fallback={null}>
            <MetalFilter metals={report.metals} metalId={report.metalId} />
          </Suspense>
        </>
      }
    >
      <table className="table-gold w-full text-left text-xs">
        <thead>
          <tr>
            <th>Date</th>
            <th>Status</th>
            <th>Description</th>
            <th className="text-right">
              <span className="inline-flex flex-col items-end leading-tight">
                <span>Metal In (+)</span>
                <span className="text-[10px] font-normal normal-case tracking-normal opacity-70">
                  (g)
                </span>
              </span>
            </th>
            <th className="text-right">
              <span className="inline-flex flex-col items-end leading-tight">
                <span>Metal Out (-)</span>
                <span className="text-[10px] font-normal normal-case tracking-normal opacity-70">
                  (g)
                </span>
              </span>
            </th>
            <th className="text-right">Running Balance</th>
          </tr>
        </thead>
        <tbody>
          {visibleRows.length === 0 ? (
            <tr>
              <td colSpan={6} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                Adjust date range and filters, then click Generate Report.
              </td>
            </tr>
          ) : (
            visibleRows.map((row) => (
              <tr key={row.id}>
                <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                <td>
                  {row.isOpeningBalance ? (
                    <span className="rounded-full border border-[var(--gs-border)] bg-[#fdf8f0] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                      OPENING
                    </span>
                  ) : (
                    <span className="text-[10px] uppercase text-[var(--text-muted)]">
                      {row.movementType.replace(/_/g, " ")}
                    </span>
                  )}
                </td>
                <td className="max-w-[28rem]">
                  {row.href && !row.isOpeningBalance ? (
                    <Link
                      href={row.href}
                      className="font-medium text-[var(--text-primary)] hover:text-[var(--gs-primary)] hover:underline"
                    >
                      {row.description}
                    </Link>
                  ) : (
                    <span className="font-medium">{row.description}</span>
                  )}
                </td>
                <td className="text-right font-mono">
                  {Number(row.weightIn) > 0 ? formatGrams(row.weightIn) : "—"}
                </td>
                <td className="text-right font-mono">
                  {Number(row.weightOut) > 0 ? formatGrams(row.weightOut) : "—"}
                </td>
                <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                  {formatGrams(row.balance)}
                </td>
              </tr>
            ))
          )}
        </tbody>
        {visibleRows.length > 0 ? (
          <tfoot>
            <tr className="table-gold-sticky-foot">
              <td colSpan={3} className="uppercase text-[var(--brown-light)]">
                Period total
              </td>
              <td className="text-right font-mono">{formatGrams(visibleTotals.inn)}</td>
              <td className="text-right font-mono">{formatGrams(visibleTotals.out)}</td>
              <td className="text-right font-mono text-[var(--gs-primary)]">
                {formatGrams(visibleTotals.close)}
              </td>
            </tr>
          </tfoot>
        ) : null}
      </table>
    </ReportPanel>
  );
}
