"use client";

import { useMemo } from "react";
import { Printer } from "lucide-react";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { formatCurrency } from "@/shared/utils/helpers";
import { outstandingMeaning } from "@/shared/domain/outstanding-sign";
import type { DebitCreditReport } from "@/backend/services/debit-credit-report";

export function DebitCreditView({ report }: { report: DebitCreditReport }) {
  const printedRange = useMemo(() => {
    if (!report.dateFrom && !report.dateTo) return "All posted documents";
    return `${report.dateFrom || "Start"} to ${report.dateTo || "Today"}`;
  }, [report.dateFrom, report.dateTo]);

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-debit-credit-${dateStr}`,
      title: "Debit / Credit Report",
      rows: report.rows,
      columns: [
        { header: "Party", accessor: (r) => r.name },
        { header: "Contact", accessor: (r) => r.phone || "" },
        { header: "Type", accessor: (r) => r.type },
        { header: "Debit", accessor: (r) => r.debit },
        { header: "Credit", accessor: (r) => r.credit },
        { header: "Balance", accessor: (r) => r.balance },
      ],
    });
  };

  return (
    <div className="space-y-4 debit-credit-report">
      <p className="hidden print:block mb-3 text-xs">{printedRange}</p>

      <ReportPanel
        title="Debit / Credit Report"
        showDates={false}
        exportDisabled={report.rows.length === 0}
        onExport={handleExport}
        extra={
          <div className="flex flex-wrap items-center gap-3 print:hidden">
            <p className="text-xs text-[var(--text-muted)]">{printedRange}</p>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)]"
            >
              <Printer className="h-3.5 w-3.5 text-[var(--gs-primary)]" />
              Print
            </button>
          </div>
        }
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Party</th>
              <th>Contact</th>
              <th className="text-right">Debit</th>
              <th className="text-right">Credit</th>
              <th className="text-right">Balance</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              report.rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div className="font-semibold text-[var(--text-primary)]">{row.name}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{row.type}</div>
                  </td>
                  <td className="font-mono text-[var(--text-secondary)]">{row.phone || "—"}</td>
                  <td className="text-right font-mono">{formatCurrency(row.debit)}</td>
                  <td className="text-right font-mono">{formatCurrency(row.credit)}</td>
                  <td className="text-right font-mono">
                    <div className="font-extrabold text-[var(--gs-primary)]">{formatCurrency(row.balance)}</div>
                    <div className="text-[10px] text-[var(--text-muted)] print:hidden">
                      {outstandingMeaning(row.balance)}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {report.rows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={2} className="uppercase text-[var(--brown-light)]">
                  Total
                </td>
                <td className="text-right font-mono">{formatCurrency(report.totals.debit)}</td>
                <td className="text-right font-mono">{formatCurrency(report.totals.credit)}</td>
                <td className="text-right font-mono text-[var(--gs-primary)]">
                  {formatCurrency(report.totals.balance)}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportPanel>

      <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
        Debit is the existing customer receivable: posted sales minus receipts. Credit is the existing supplier payable: posted purchases minus payments made. Balance is the Outstanding Master cash figure for the same date window, where a minus is a debit. Metal weight balances are not included. Exchange, refine, bank ledgers, and party opening debit or credit are not included.
      </p>

      <style>{`
        @media print {
          aside, header, nav, .print\\:hidden { display: none !important; }
          .debit-credit-report { color: #111; }
          @page { size: A4 portrait; margin: 12mm; }
        }
      `}</style>
    </div>
  );
}
