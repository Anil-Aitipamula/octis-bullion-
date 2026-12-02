"use client";

import { GitCompare } from "lucide-react";
import { formatCurrency, formatDate } from "@/shared/utils/helpers";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import type { MakingChangeRow } from "@/shared/utils/making-compare";

function money(value: string | null) {
  return value == null ? "Not entered" : formatCurrency(value);
}

export function MakingChangesView({ rows }: { rows: MakingChangeRow[] }) {
  const parties = new Set(rows.map((row) => row.counterpartyId)).size;

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-making-changes-${dateStr}`,
      title: "Making Style Change Report",
      rows,
      columns: [
        { header: "Party", accessor: (r) => r.partyName },
        { header: "Item", accessor: (r) => r.item },
        { header: "Previous Invoice", accessor: (r) => r.previousInvoice },
        { header: "Previous Date", accessor: (r) => formatDate(r.previousDate) },
        { header: "Previous Making", accessor: (r) => r.previousMaking ?? "" },
        { header: "Current Invoice", accessor: (r) => r.invoiceNumber },
        { header: "Current Date", accessor: (r) => formatDate(r.date) },
        { header: "Current Making", accessor: (r) => r.currentMaking ?? "" },
        { header: "Shop Rate / g", accessor: (r) => r.ratePerGram },
        { header: "Amount (INR)", accessor: (r) => r.totalAmount },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <ReportSummaryCards
        cards={[
          {
            label: "Changed sales",
            value: String(rows.length),
            subtitle: "Compared with the previous sale of the same item",
            icon: GitCompare,
            tone: "brown",
          },
          {
            label: "Parties",
            value: String(parties),
            subtitle: "Customers with at least one making change",
            icon: GitCompare,
            tone: "gold",
          },
        ]}
      />

      <ReportPanel
        title="Making Style Change Report"
        showDates={false}
        exportDisabled={rows.length === 0}
        onExport={handleExport}
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Party</th>
              <th>Item</th>
              <th>Previous sale</th>
              <th className="text-right">Previous making</th>
              <th>Current sale</th>
              <th className="text-right">Current making</th>
              <th className="text-right">Shop rate</th>
              <th className="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={`${row.invoiceNumber}-${row.previousInvoice}`}>
                  <td className="font-semibold">{row.partyName}</td>
                  <td>{row.item}</td>
                  <td>
                    <span className="font-mono">{row.previousInvoice}</span>
                    <span className="block text-[10px] text-[var(--text-muted)]">
                      {formatDate(row.previousDate)}
                    </span>
                  </td>
                  <td className="text-right font-mono">{money(row.previousMaking)}</td>
                  <td>
                    <span className="font-mono text-[var(--gs-primary)]">{row.invoiceNumber}</span>
                    <span className="block text-[10px] text-[var(--text-muted)]">{formatDate(row.date)}</span>
                  </td>
                  <td className="text-right font-mono font-bold">{money(row.currentMaking)}</td>
                  <td className="text-right font-mono">{formatCurrency(row.ratePerGram)}</td>
                  <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                    {formatCurrency(row.totalAmount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </ReportPanel>
    </div>
  );
}
