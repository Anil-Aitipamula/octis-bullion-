"use client";

import Decimal from "decimal.js";
import { formatCurrency, formatDate, formatGrams } from "@/shared/utils/helpers";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { paymentOptionLabel } from "@/shared/utils/purchase-summary";
import { FileWarning } from "lucide-react";

export interface PendingInvoiceRow {
  id: string;
  kind: "Purchase" | "Sale" | "Exchange";
  invoiceNumber: string;
  date: string;
  supplierName: string;
  supplierContact?: string | null;
  metalName: string;
  purityLabel: string;
  weightGrams: string;
  ratePerGram: string;
  totalAmount: string;
  paymentMode: string;
  status: string;
}

export function PendingInvoicesView({ rows }: { rows: PendingInvoiceRow[] }) {
  const total = rows.reduce((sum, row) => sum.plus(row.totalAmount || 0), new Decimal(0));

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-pending-invoices-${dateStr}`,
      title: "Pending Invoice Report",
      rows,
      columns: [
        { header: "Type", accessor: (r) => r.kind },
        { header: "Date", accessor: (r) => formatDate(r.date) },
        { header: "Invoice Number", accessor: (r) => r.invoiceNumber },
        { header: "Party", accessor: (r) => r.supplierName },
        { header: "Contact", accessor: (r) => r.supplierContact ?? "" },
        { header: "Metal", accessor: (r) => r.metalName },
        { header: "Purity", accessor: (r) => r.purityLabel },
        { header: "Weight (g)", accessor: (r) => r.weightGrams },
        { header: "Rate / g", accessor: (r) => r.ratePerGram },
        { header: "Amount (INR)", accessor: (r) => r.totalAmount },
        { header: "Payment", accessor: (r) => paymentOptionLabel(r.paymentMode) },
        { header: "Status", accessor: (r) => r.status },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <ReportSummaryCards
        cards={[
          {
            label: "Pending invoices",
            value: String(rows.length),
            subtitle: "Purchases, sales, and exchanges with a pending bill",
            icon: FileWarning,
            tone: "alert",
          },
          {
            label: "Pending amount",
            value: formatCurrency(total.toFixed(2)),
            subtitle: "Sum of the amounts in this report",
            icon: FileWarning,
            tone: "gold",
          },
        ]}
      />

      <ReportPanel
        title="Pending Invoice Report"
        showDates={false}
        exportDisabled={rows.length === 0}
        onExport={handleExport}
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Type</th>
              <th>Date</th>
              <th>Invoice No.</th>
              <th>Party</th>
              <th>Metal & purity</th>
              <th className="text-right">Weight</th>
              <th className="text-right">Rate / g</th>
              <th className="text-right">Amount</th>
              <th>Payment</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={`${row.kind}-${row.id}`}>
                  <td>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        row.kind === "Sale"
                          ? "border border-amber-500/20 bg-amber-500/10 text-amber-700"
                          : row.kind === "Purchase"
                            ? "border border-emerald-500/20 bg-emerald-500/10 text-emerald-700"
                            : "border border-[var(--gs-border)] bg-[var(--cream)] text-[var(--brown)]"
                      }`}
                    >
                      {row.kind}
                    </span>
                  </td>
                  <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                  <td className="font-mono font-bold text-[var(--gs-primary)]">{row.invoiceNumber}</td>
                  <td>
                    <span className="font-semibold">{row.supplierName}</span>
                    {row.supplierContact ? (
                      <span className="block text-[10px] text-[var(--text-muted)]">{row.supplierContact}</span>
                    ) : null}
                  </td>
                  <td>
                    {row.metalName}{" "}
                    <span className="text-[var(--text-muted)]">({row.purityLabel})</span>
                  </td>
                  <td className="text-right font-mono">{formatGrams(row.weightGrams)}</td>
                  <td className="text-right font-mono">{formatCurrency(row.ratePerGram)}</td>
                  <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                    {formatCurrency(row.totalAmount)}
                  </td>
                  <td>
                    <span className="rounded border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-0.5 font-mono text-[10px] font-semibold">
                      {paymentOptionLabel(row.paymentMode)}
                    </span>
                  </td>
                  <td>
                    <span className="inline-flex rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                      Pending invoice
                    </span>
                    <span className="ml-2 text-[10px] text-[var(--text-muted)]">{row.status}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={7} className="uppercase text-[var(--brown-light)]">
                  Pending Total
                </td>
                <td className="text-right font-mono text-[var(--gs-primary)]">
                  {formatCurrency(total.toFixed(2))}
                </td>
                <td colSpan={2} className="text-right text-[10px] text-[var(--text-muted)]">
                  {rows.length} invoice{rows.length === 1 ? "" : "s"}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportPanel>
    </div>
  );
}
