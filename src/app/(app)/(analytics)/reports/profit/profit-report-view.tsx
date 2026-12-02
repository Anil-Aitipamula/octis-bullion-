"use client";

import { formatCurrency, formatGrams } from "@/shared/utils/helpers";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { DollarSign, TrendingUp, Percent, Info, ShieldCheck } from "lucide-react";
import type { BullionProfitResult, BucketProfitRow } from "@/backend/services/report-service";

interface ProfitReportViewProps {
  report: BullionProfitResult;
}

export function ProfitReportView({ report }: ProfitReportViewProps) {
  const { summary, bucketRows, methodologyExplanation } = report;

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-profit-report-${dateStr}`,
      title: "Bullion Profit Report",
      rows: bucketRows,
      columns: [
        { header: "Metal", accessor: (r: BucketProfitRow) => `${r.metalName} (${r.metalCode})` },
        { header: "Purity", accessor: (r) => r.purityLabel },
        { header: "Sold Weight (g)", accessor: (r) => r.soldWeightGrams.toString() },
        { header: "Sales Revenue (INR)", accessor: (r) => r.salesValue.toString() },
        { header: "Unit Cost Basis (INR/g)", accessor: (r) => r.unitCostBasis.toString() },
        { header: "Total Cost Basis (INR)", accessor: (r) => r.totalCostBasis.toString() },
        { header: "Realized Gross Profit (INR)", accessor: (r) => r.grossProfit.toString() },
        { header: "Profit Margin (%)", accessor: (r) => `${r.profitMarginPercent.toString()}%` },
      ],
    });
  };

  const isProfitPositive = Number(summary.totalGrossProfit) >= 0;

  const cards = [
    {
      label: "Realized Sales Revenue",
      value: formatCurrency(summary.totalSalesValue.toString()),
      subtitle: `${formatGrams(summary.totalSoldWeightGrams.toString())} sold in period`,
      icon: DollarSign,
      tone: "gold" as const,
    },
    {
      label: "Cost of Goods Sold (Cost Basis)",
      value: formatCurrency(summary.totalCostBasis.toString()),
      subtitle: "Weighted avg purchase acquisition cost",
      icon: ShieldCheck,
      tone: "brown" as const,
    },
    {
      label: "Realized Gross Profit",
      value: `${isProfitPositive ? "+" : ""}${formatCurrency(summary.totalGrossProfit.toString())}`,
      subtitle: "Sales Revenue - Cost Basis",
      icon: TrendingUp,
      tone: (isProfitPositive ? "success" : "alert") as "success" | "alert",
    },
    {
      label: "Gross Profit Margin",
      value: `${Number(summary.overallProfitMarginPercent || 0).toFixed(2)}%`,
      subtitle: "Gross Profit / Sales Revenue",
      icon: Percent,
      tone: (isProfitPositive ? "success" : "alert") as "success" | "alert",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-[var(--gs-border)] bg-[var(--cream)] p-4 text-xs text-[var(--text-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-primary)]" />
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Profit Method: {summary.methodology}
            </span>
            <span className="rounded border border-[var(--gs-border)] bg-[var(--bg-card)] px-2 py-0.5 font-mono text-[9px] font-bold text-[var(--gs-primary)]">
              V1 Authoritative Cost Derivation
            </span>
          </div>
          <p className="mt-1 leading-relaxed">{methodologyExplanation}</p>
        </div>
      </div>

      <ReportSummaryCards cards={cards} />

      <ReportPanel
        title="Realized Profit Breakdown by Bucket"
        showDates={false}
        exportDisabled={bucketRows.length === 0}
        onExport={handleExport}
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Precious Metal</th>
              <th>Purity</th>
              <th className="text-right">Sold Weight</th>
              <th className="text-right">Sales Revenue</th>
              <th className="text-right">Unit Cost Basis</th>
              <th className="text-right">Total Cost Basis</th>
              <th className="text-right">Gross Profit</th>
              <th className="text-right">Margin %</th>
            </tr>
          </thead>
          <tbody>
            {bucketRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              bucketRows.map((row, idx) => {
                const isRowProfitable = Number(row.grossProfit) >= 0;

                return (
                  <tr key={idx}>
                    <td className="font-bold">
                      {row.metalName} ({row.metalCode})
                    </td>
                    <td className="font-semibold text-[var(--text-secondary)]">{row.purityLabel}</td>
                    <td className="text-right font-mono font-bold text-amber-700">
                      {formatGrams(row.soldWeightGrams.toString())}
                    </td>
                    <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                      {formatCurrency(row.salesValue.toString())}
                    </td>
                    <td className="text-right font-mono text-[var(--text-muted)]">
                      {formatCurrency(row.unitCostBasis.toString())}/g
                    </td>
                    <td className="text-right font-mono text-[var(--text-secondary)]">
                      {formatCurrency(row.totalCostBasis.toString())}
                    </td>
                    <td
                      className={`text-right font-mono font-extrabold ${
                        isRowProfitable ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {isRowProfitable ? "+" : ""}
                      {formatCurrency(row.grossProfit.toString())}
                    </td>
                    <td
                      className={`text-right font-mono font-bold ${
                        isRowProfitable ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {Number(row.profitMarginPercent || 0).toFixed(2)}%
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {bucketRows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={2} className="uppercase text-[var(--brown-light)]">
                  Total Realized Portfolio
                </td>
                <td className="text-right font-mono">
                  {formatGrams(summary.totalSoldWeightGrams.toString())}
                </td>
                <td className="text-right font-mono text-[var(--gs-primary)]">
                  {formatCurrency(summary.totalSalesValue.toString())}
                </td>
                <td className="text-right font-mono text-[var(--text-muted)]">-</td>
                <td className="text-right font-mono">
                  {formatCurrency(summary.totalCostBasis.toString())}
                </td>
                <td
                  className={`text-right font-mono ${
                    isProfitPositive ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {isProfitPositive ? "+" : ""}
                  {formatCurrency(summary.totalGrossProfit.toString())}
                </td>
                <td
                  className={`text-right font-mono ${
                    isProfitPositive ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {Number(summary.overallProfitMarginPercent || 0).toFixed(2)}%
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportPanel>
    </div>
  );
}
