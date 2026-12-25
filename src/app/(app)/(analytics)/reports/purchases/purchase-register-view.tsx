"use client";

import { formatCurrency, formatGrams, formatDate } from "@/shared/utils/helpers";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { ShoppingCart, CheckCircle2, XCircle, Clock } from "lucide-react";
import type { PurchaseRegisterResult, PurchaseRegisterRow } from "@/backend/services/report-service";

interface PurchaseRegisterViewProps {
  report: PurchaseRegisterResult;
}

export function PurchaseRegisterView({ report }: PurchaseRegisterViewProps) {
  const { summary, rows } = report;

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-purchase-register-${dateStr}`,
      title: "Purchase Register",
      rows,
      columns: [
        { header: "Date", accessor: (r) => formatDate(r.date) },
        { header: "Invoice Number", accessor: (r) => r.invoiceNumber },
        { header: "Supplier Name", accessor: (r) => r.supplierName },
        { header: "Supplier Contact", accessor: (r) => r.supplierContact ?? "" },
        { header: "Metal", accessor: (r) => `${r.metalName} (${r.metalCode})` },
        { header: "Purity", accessor: (r) => r.purityLabel },
        { header: "HSN", accessor: () => "7113" },
        { header: "Weight (g)", accessor: (r) => formatGrams(r.weightGrams.toString()) },
        { header: "Rate / g", accessor: (r) => r.ratePerGram.toString() },
        { header: "Total Amount (INR)", accessor: (r) => r.totalAmount.toString() },
        { header: "Payment Mode", accessor: (r) => r.paymentMode },
        { header: "Status", accessor: (r) => r.status },
        { header: "Cancel Reason", accessor: (r) => r.cancelReason ?? "" },
        { header: "Notes", accessor: (r) => r.notes ?? "" },
      ],
    });
  };

  const cards = [
    {
      label: "Active Purchase Weight",
      value: formatGrams(summary.totalPurchaseWeightGrams.toString()),
      subtitle: "Sum of POSTED purchases only",
      icon: ShoppingCart,
      tone: "success" as const,
    },
    {
      label: "Active Purchase Value",
      value: formatCurrency(summary.totalPurchaseAmount.toString()),
      subtitle: "Sum of POSTED acquisitions",
      icon: ShoppingCart,
      tone: "gold" as const,
    },
    {
      label: "Weighted Average Rate",
      value: `${formatCurrency(summary.weightedAverageRate.toString())}/g`,
      subtitle: "Derived: Total Value / Total Weight",
      icon: CheckCircle2,
      tone: "brown" as const,
    },
    {
      label: "Purchases Count",
      value: `${summary.postedCount} Posted`,
      subtitle: `${summary.cancelledCount} Cancelled | ${summary.draftCount} Drafts`,
      icon: Clock,
      tone: "warm" as const,
    },
  ];

  return (
    <div className="space-y-4">
      <ReportSummaryCards cards={cards} />

      <ReportPanel
        title="Purchase Register"
        showDates={false}
        exportDisabled={rows.length === 0}
        onExport={handleExport}
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Date</th>
              <th>Invoice No.</th>
              <th>Supplier</th>
              <th>Metal & Purity</th>
              <th className="text-center">HSN</th>
              <th className="text-right">Weight</th>
              <th className="text-right">Rate / g</th>
              <th className="text-right">Total Amount</th>
              <th>Payment</th>
              <th className="text-center">Status</th>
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
              rows.map((row: PurchaseRegisterRow) => {
                const isCancelled = row.status === "CANCELLED";
                const isDraft = row.status === "DRAFT";

                return (
                  <tr
                    key={row.id}
                    className={isCancelled ? "bg-red-500/5 opacity-60" : undefined}
                  >
                    <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                    <td className="font-mono font-bold text-[var(--gs-primary)]">{row.invoiceNumber}</td>
                    <td>
                      <div className="font-semibold">{row.supplierName}</div>
                      {row.supplierContact ? (
                        <div className="text-[10px] text-[var(--text-muted)]">{row.supplierContact}</div>
                      ) : null}
                    </td>
                    <td>
                      <span className="font-semibold">{row.metalName}</span>{" "}
                      <span className="text-[var(--text-muted)]">({row.purityLabel})</span>
                    </td>
                    <td className="text-center font-mono text-[10px]">7113</td>
                    <td className="text-right font-mono font-bold">
                      {formatGrams(row.weightGrams.toString())}
                    </td>
                    <td className="text-right font-mono">
                      {formatCurrency(row.ratePerGram.toString())}
                    </td>
                    <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                      {formatCurrency(row.totalAmount.toString())}
                    </td>
                    <td>
                      <span className="rounded border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-0.5 font-mono text-[10px] font-semibold">
                        {row.paymentMode}
                      </span>
                    </td>
                    <td className="text-center">
                      {isCancelled ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-full border border-red-500/20 bg-red-500/10 px-2 py-0.5 text-[10px] font-bold text-red-700"
                          title={row.cancelReason ? `Cancelled: ${row.cancelReason}` : "Cancelled"}
                        >
                          <XCircle className="h-3 w-3" />
                          CANCELLED
                        </span>
                      ) : isDraft ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                          <Clock className="h-3 w-3" />
                          DRAFT
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          POSTED
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {rows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={5} className="uppercase text-[var(--brown-light)]">
                  Active Posted Totals
                </td>
                <td className="text-right font-mono">
                  {formatGrams(summary.totalPurchaseWeightGrams.toString())}
                </td>
                <td className="text-right font-mono text-[var(--text-muted)]">
                  {formatCurrency(summary.weightedAverageRate.toString())}/g
                </td>
                <td className="text-right font-mono text-[var(--gs-primary)]">
                  {formatCurrency(summary.totalPurchaseAmount.toString())}
                </td>
                <td colSpan={2} className="text-right text-[10px] text-[var(--text-muted)]">
                  Excludes {summary.cancelledCount} cancelled &amp; {summary.draftCount} drafts
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportPanel>
    </div>
  );
}
