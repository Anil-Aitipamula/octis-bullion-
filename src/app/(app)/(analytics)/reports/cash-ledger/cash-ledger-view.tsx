"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { formatCurrency, formatDate } from "@/shared/utils/helpers";
import type { MoneyLedgerRow } from "@/backend/services/ledger-report-service";

type Report = {
  dateFrom: string | null;
  dateTo: string | null;
  openingBalance: string;
  closingBalance: string;
  totals: { in: string; out: string };
  rows: MoneyLedgerRow[];
};

export function CashLedgerView({ report }: { report: Report }) {
  const router = useRouter();

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-cash-ledger-${dateStr}`,
      title: "Cash Flow Ledger",
      rows: report.rows,
      columns: [
        { header: "Date", accessor: (r) => r.date },
        { header: "Status", accessor: (r) => r.status },
        { header: "Fund", accessor: (r) => r.fundClassification },
        { header: "Description", accessor: (r) => r.description },
        { header: "Cash In (+)", accessor: (r) => r.cashIn },
        { header: "Cash Out (-)", accessor: (r) => r.cashOut },
        { header: "Running Balance", accessor: (r) => r.balance },
      ],
    });
  };

  return (
    <ReportPanel
      title="Cash Flow Ledger"
      showDates
      onGenerate={() => router.refresh()}
      onExport={handleExport}
      exportDisabled={report.rows.length === 0}
    >
      <table className="table-gold w-full text-left text-xs">
        <thead>
          <tr>
            <th>Date</th>
            <th>Status</th>
            <th>Fund</th>
            <th>Description</th>
            <th className="text-right">Cash In (+)</th>
            <th className="text-right">Cash Out (-)</th>
            <th className="text-right">Running Balance</th>
          </tr>
        </thead>
        <tbody>
          {report.rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                Adjust date range and filters, then click Generate Report.
              </td>
            </tr>
          ) : (
            report.rows.map((row) => (
              <tr
                key={row.id}
                className={row.isCancelled ? "opacity-60 line-through" : undefined}
              >
                <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                <td>
                  {row.isOpeningBalance ? (
                    <span className="rounded-full border border-[var(--gs-border)] bg-[#fdf8f0] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                      OPENING
                    </span>
                  ) : row.isCancelled ? (
                    <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                      CANCELLED
                    </span>
                  ) : (
                    <span className="text-[var(--text-muted)]">—</span>
                  )}
                </td>
                <td>{row.fundClassification}</td>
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
                  {Number(row.cashIn) > 0 ? formatCurrency(row.cashIn) : "—"}
                </td>
                <td className="text-right font-mono">
                  {Number(row.cashOut) > 0 ? formatCurrency(row.cashOut) : "—"}
                </td>
                <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                  {formatCurrency(row.balance)}
                </td>
              </tr>
            ))
          )}
        </tbody>
        {report.rows.length > 0 ? (
          <tfoot>
            <tr className="table-gold-sticky-foot">
              <td colSpan={4} className="uppercase text-[var(--brown-light)]">
                Period total
              </td>
              <td className="text-right font-mono">{formatCurrency(report.totals.in)}</td>
              <td className="text-right font-mono">{formatCurrency(report.totals.out)}</td>
              <td className="text-right font-mono text-[var(--gs-primary)]">
                {formatCurrency(report.closingBalance)}
              </td>
            </tr>
          </tfoot>
        ) : null}
      </table>
    </ReportPanel>
  );
}
