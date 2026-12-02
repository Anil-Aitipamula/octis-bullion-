"use client";

import { formatCurrency, formatGrams } from "@/shared/utils/helpers";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { ShoppingCart, TrendingDown, Scale, Info, ArrowUpRight, ArrowDownRight } from "lucide-react";
import type { PurchaseVsSalesResult, BucketComparativeFlow } from "@/backend/services/report-service";

interface PurchaseVsSalesViewProps {
  report: PurchaseVsSalesResult;
}

export function PurchaseVsSalesView({ report }: PurchaseVsSalesViewProps) {
  const { summary, bucketRows, reportNote } = report;

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-purchase-vs-sales-${dateStr}`,
      title: "Purchase vs Sales",
      rows: bucketRows,
      columns: [
        { header: "Metal", accessor: (r: BucketComparativeFlow) => `${r.metalName} (${r.metalCode})` },
        { header: "Purity", accessor: (r) => r.purityLabel },
        { header: "Purchase Weight (g)", accessor: (r) => r.purchaseWeightGrams.toString() },
        { header: "Purchase Value (INR)", accessor: (r) => r.purchaseAmount.toString() },
        { header: "Purchase Avg Rate (INR/g)", accessor: (r) => r.purchaseAverageRate.toString() },
        { header: "Sales Weight (g)", accessor: (r) => r.salesWeightGrams.toString() },
        { header: "Sales Value (INR)", accessor: (r) => r.salesAmount.toString() },
        { header: "Sales Avg Rate (INR/g)", accessor: (r) => r.salesAverageRate.toString() },
        { header: "Net Weight Diff (g)", accessor: (r) => r.differenceWeightGrams.toString() },
        { header: "Net Value Diff (INR)", accessor: (r) => r.differenceAmount.toString() },
      ],
    });
  };

  const isNetInflowWeight = Number(summary.differenceWeightGrams) >= 0;
  const isNetInflowValue = Number(summary.differenceAmount) >= 0;

  const cards = [
    {
      label: "Period Purchases",
      value: formatGrams(summary.purchaseWeightGrams.toString()),
      subtitle: `${formatCurrency(summary.purchaseAmount.toString())} (${summary.purchaseCount} orders)`,
      icon: ShoppingCart,
      tone: "success" as const,
    },
    {
      label: "Period Sales",
      value: formatGrams(summary.salesWeightGrams.toString()),
      subtitle: `${formatCurrency(summary.salesAmount.toString())} (${summary.salesCount} orders)`,
      icon: TrendingDown,
      tone: "warm" as const,
    },
    {
      label: "Net Weight Trade Flow",
      value: `${isNetInflowWeight ? "+" : ""}${formatGrams(summary.differenceWeightGrams.toString())}`,
      subtitle: isNetInflowWeight ? "Net physical acquisition" : "Net physical reduction",
      icon: Scale,
      tone: (isNetInflowWeight ? "success" : "alert") as "success" | "alert",
    },
    {
      label: "Net Financial Trade Flow",
      value: `${isNetInflowValue ? "+" : ""}${formatCurrency(summary.differenceAmount.toString())}`,
      subtitle: isNetInflowValue ? "Net cash invested in stock" : "Net cash surplus extracted",
      icon: Scale,
      tone: "brown" as const,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-[var(--gs-border)] bg-[var(--cream)] p-4 text-xs text-[var(--text-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-primary)]" />
        <div>
          <p className="font-semibold text-[var(--text-primary)]">Comparative Period Analysis</p>
          <p className="mt-0.5 leading-relaxed">{reportNote}</p>
        </div>
      </div>

      <ReportSummaryCards cards={cards} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex items-center justify-between rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Weighted Avg Purchase Rate
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold text-[var(--text-primary)]">
              {formatCurrency(summary.purchaseAverageRate.toString())}/g
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Based on {formatGrams(summary.purchaseWeightGrams.toString())} purchased
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-700">
            <ArrowDownRight className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Weighted Avg Sales Rate
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold text-[var(--text-primary)]">
              {formatCurrency(summary.salesAverageRate.toString())}/g
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Based on {formatGrams(summary.salesWeightGrams.toString())} sold
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-700">
            <ArrowUpRight className="h-5 w-5" />
          </div>
        </div>
      </div>

      <ReportPanel
        title="Bucket Comparative Flow Breakdown"
        showDates={false}
        exportDisabled={bucketRows.length === 0}
        onExport={handleExport}
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Metal &amp; Purity</th>
              <th className="text-right">Purchase Weight</th>
              <th className="text-right">Purchase Value</th>
              <th className="text-right">Purchase Rate</th>
              <th className="text-right">Sales Weight</th>
              <th className="text-right">Sales Value</th>
              <th className="text-right">Sales Rate</th>
              <th className="text-right">Net Weight Diff</th>
              <th className="text-right">Net Value Diff</th>
            </tr>
          </thead>
          <tbody>
            {bucketRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              bucketRows.map((b, idx) => {
                const netWeightPos = Number(b.differenceWeightGrams) >= 0;
                const netValPos = Number(b.differenceAmount) >= 0;

                return (
                  <tr key={idx}>
                    <td className="font-bold">
                      <span>{b.metalName}</span>{" "}
                      <span className="text-[var(--text-muted)]">({b.purityLabel})</span>
                    </td>
                    <td className="text-right font-mono text-emerald-700">
                      {formatGrams(b.purchaseWeightGrams.toString())}
                    </td>
                    <td className="text-right font-mono text-[var(--gs-primary)]">
                      {formatCurrency(b.purchaseAmount.toString())}
                    </td>
                    <td className="text-right font-mono text-[var(--text-secondary)]">
                      {Number(b.purchaseAverageRate) > 0
                        ? `${formatCurrency(b.purchaseAverageRate.toString())}/g`
                        : "-"}
                    </td>
                    <td className="text-right font-mono text-amber-700">
                      {formatGrams(b.salesWeightGrams.toString())}
                    </td>
                    <td className="text-right font-mono text-[var(--gs-primary)]">
                      {formatCurrency(b.salesAmount.toString())}
                    </td>
                    <td className="text-right font-mono text-[var(--text-secondary)]">
                      {Number(b.salesAverageRate) > 0
                        ? `${formatCurrency(b.salesAverageRate.toString())}/g`
                        : "-"}
                    </td>
                    <td
                      className={`text-right font-mono font-bold ${
                        netWeightPos ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {netWeightPos ? "+" : ""}
                      {formatGrams(b.differenceWeightGrams.toString())}
                    </td>
                    <td
                      className={`text-right font-mono font-bold ${
                        netValPos ? "text-blue-700" : "text-amber-700"
                      }`}
                    >
                      {netValPos ? "+" : ""}
                      {formatCurrency(b.differenceAmount.toString())}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {bucketRows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td className="uppercase text-[var(--brown-light)]">Total Period Trade</td>
                <td className="text-right font-mono">
                  {formatGrams(summary.purchaseWeightGrams.toString())}
                </td>
                <td className="text-right font-mono text-[var(--gs-primary)]">
                  {formatCurrency(summary.purchaseAmount.toString())}
                </td>
                <td className="text-right font-mono text-[var(--text-muted)]">
                  {formatCurrency(summary.purchaseAverageRate.toString())}/g
                </td>
                <td className="text-right font-mono">
                  {formatGrams(summary.salesWeightGrams.toString())}
                </td>
                <td className="text-right font-mono text-[var(--gs-primary)]">
                  {formatCurrency(summary.salesAmount.toString())}
                </td>
                <td className="text-right font-mono text-[var(--text-muted)]">
                  {formatCurrency(summary.salesAverageRate.toString())}/g
                </td>
                <td className="text-right font-mono">
                  {Number(summary.differenceWeightGrams) >= 0 ? "+" : ""}
                  {formatGrams(summary.differenceWeightGrams.toString())}
                </td>
                <td className="text-right font-mono">
                  {Number(summary.differenceAmount) >= 0 ? "+" : ""}
                  {formatCurrency(summary.differenceAmount.toString())}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportPanel>
    </div>
  );
}
