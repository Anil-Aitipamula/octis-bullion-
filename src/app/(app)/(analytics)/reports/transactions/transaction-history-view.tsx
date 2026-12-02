"use client";

import { formatGrams } from "@/shared/utils/helpers";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { History, ArrowDownLeft, ArrowUpRight, Scale } from "lucide-react";
import type { TransactionHistoryResult, TransactionHistoryRow } from "@/backend/services/report-service";

interface TransactionHistoryViewProps {
  report: TransactionHistoryResult;
}

export function TransactionHistoryView({ report }: TransactionHistoryViewProps) {
  const { summary, rows } = report;

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-transaction-history-ledger-${dateStr}`,
      title: "Transaction History Ledger",
      rows,
      columns: [
        { header: "Date & Time", accessor: (r: TransactionHistoryRow) => new Date(r.createdAt).toISOString() },
        { header: "Movement Type", accessor: (r) => r.movementType },
        { header: "Metal", accessor: (r) => `${r.metalName} (${r.metalCode})` },
        { header: "Purity", accessor: (r) => r.purityLabel },
        { header: "Signed Weight (g)", accessor: (r) => r.signedWeightGrams.toString() },
        { header: "Reference", accessor: (r) => r.reference ?? "" },
        { header: "Operator", accessor: (r) => `${r.operatorName} (${r.operatorRole})` },
        { header: "Related Transaction", accessor: (r) => r.relatedInvoiceOrReason ?? "" },
        { header: "Status", accessor: (r) => r.status },
      ],
    });
  };

  const isNetPositive = Number(summary.netWeightMovementGrams) >= 0;

  const cards = [
    {
      label: "Total Ledger Movements",
      value: summary.totalMovementsCount.toString(),
      subtitle: "Append-only StockMovement entries",
      icon: History,
      tone: "brown" as const,
    },
    {
      label: "Total Stock Inflow",
      value: `+${formatGrams(summary.totalInflowGrams.toString())}`,
      subtitle: "Purchases, opening & positive adjustments",
      icon: ArrowDownLeft,
      tone: "success" as const,
    },
    {
      label: "Total Stock Outflow",
      value: `-${formatGrams(summary.totalOutflowGrams.toString())}`,
      subtitle: "Sales & negative adjustments",
      icon: ArrowUpRight,
      tone: "alert" as const,
    },
    {
      label: "Net Ledger Movement",
      value: `${isNetPositive ? "+" : ""}${formatGrams(summary.netWeightMovementGrams.toString())}`,
      subtitle: "Net change in physical inventory",
      icon: Scale,
      tone: (isNetPositive ? "success" : "alert") as "success" | "alert",
    },
  ];

  return (
    <div className="space-y-4">
      <ReportSummaryCards cards={cards} />

      <ReportPanel
        title="StockMovement Ledger Report"
        showDates={false}
        exportDisabled={rows.length === 0}
        onExport={handleExport}
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Event Type</th>
              <th>Metal &amp; Purity</th>
              <th className="text-right">Signed Weight</th>
              <th>Reference / Related</th>
              <th>Operator</th>
              <th className="text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const isPositive = Number(row.signedWeightGrams) > 0;
                const isZero = Number(row.signedWeightGrams) === 0;
                const isCancellation =
                  row.movementType === "PURCHASE_CANCEL" || row.movementType === "SALE_CANCEL";

                return (
                  <tr
                    key={row.id}
                    className={isCancellation ? "bg-amber-500/5" : undefined}
                  >
                    <td className="whitespace-nowrap font-mono text-[var(--text-secondary)]">
                      {new Date(row.createdAt).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </td>
                    <td>
                      <span
                        className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                          row.movementType === "PURCHASE"
                            ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-700"
                            : row.movementType === "PURCHASE_CANCEL"
                              ? "border-red-500/20 bg-red-500/10 text-red-700"
                              : row.movementType === "SALE"
                                ? "border-amber-500/20 bg-amber-500/10 text-amber-700"
                                : row.movementType === "SALE_CANCEL"
                                  ? "border-blue-500/20 bg-blue-500/10 text-blue-700"
                                  : row.movementType === "OPENING"
                                    ? "border-[var(--gs-border)] bg-[var(--cream)] text-[var(--brown-light)]"
                                    : "border-cyan-500/20 bg-cyan-500/10 text-cyan-700"
                        }`}
                      >
                        {row.movementType}
                      </span>
                    </td>
                    <td>
                      <span className="font-semibold">{row.metalName}</span>{" "}
                      <span className="text-[var(--text-muted)]">({row.purityLabel})</span>
                    </td>
                    <td
                      className={`text-right font-mono font-extrabold ${
                        isPositive
                          ? "text-emerald-700"
                          : isZero
                            ? "text-[var(--text-muted)]"
                            : "text-rose-700"
                      }`}
                    >
                      {isPositive ? "+" : ""}
                      {formatGrams(row.signedWeightGrams.toString())}
                    </td>
                    <td>
                      <div className="font-medium text-[var(--text-primary)]">{row.reference || "-"}</div>
                      {row.relatedInvoiceOrReason ? (
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {row.relatedInvoiceOrReason}
                        </div>
                      ) : null}
                    </td>
                    <td className="text-[var(--text-secondary)]">
                      <div className="font-medium">{row.operatorName}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{row.operatorRole}</div>
                    </td>
                    <td className="text-center">
                      <span className="rounded border border-[var(--gs-border)] bg-[var(--cream)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                        {row.status}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {rows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={3} className="uppercase text-[var(--brown-light)]">
                  Net Ledger Signed Movement
                </td>
                <td className="text-right font-mono text-sm">
                  {Number(summary.netWeightMovementGrams) >= 0 ? "+" : ""}
                  {formatGrams(summary.netWeightMovementGrams.toString())}
                </td>
                <td colSpan={3} className="text-right text-[10px] text-[var(--text-muted)]">
                  Inflow: +{formatGrams(summary.totalInflowGrams.toString())} | Outflow: -
                  {formatGrams(summary.totalOutflowGrams.toString())}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportPanel>
    </div>
  );
}
