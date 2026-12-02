"use client";

import { formatCurrency, formatGrams } from "@/shared/utils/helpers";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { UserCheck, TrendingDown, CheckCircle2, Award } from "lucide-react";
import type { BuyerWiseSalesResult, BuyerWiseSalesRow } from "@/backend/services/report-service";

interface BuyerWiseViewProps {
  report: BuyerWiseSalesResult;
}

export function BuyerWiseView({ report }: BuyerWiseViewProps) {
  const { summary, rows } = report;

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-buyer-wise-sales-${dateStr}`,
      title: "Buyer-wise Sales",
      rows,
      columns: [
        { header: "Buyer Name", accessor: (r: BuyerWiseSalesRow) => r.buyerName },
        { header: "Contact", accessor: (r) => r.buyerContact ?? "" },
        { header: "Number of Sales", accessor: (r) => r.saleCount },
        { header: "Total Weight Sold (g)", accessor: (r) => r.totalWeightGrams.toString() },
        { header: "Total Sales Amount (INR)", accessor: (r) => r.totalSalesAmount.toString() },
        {
          header: "Weighted Average Selling Rate (INR/g)",
          accessor: (r) => r.weightedAverageSellingRate.toString(),
        },
      ],
    });
  };

  const cards = [
    {
      label: "Active Buyers",
      value: summary.uniqueBuyersCount.toString(),
      subtitle: `${summary.totalSalesCount} posted sales transactions`,
      icon: UserCheck,
      tone: "brown" as const,
    },
    {
      label: "Total Sold Weight",
      value: formatGrams(summary.totalSoldWeightGrams.toString()),
      subtitle: "Combined across all buyers",
      icon: TrendingDown,
      tone: "warm" as const,
    },
    {
      label: "Total Sales Revenue",
      value: formatCurrency(summary.totalSalesAmount.toString()),
      subtitle: "Realized buyer receivables",
      icon: TrendingDown,
      tone: "gold" as const,
    },
    {
      label: "Overall Weighted Rate",
      value: `${formatCurrency(summary.overallWeightedAverageRate.toString())}/g`,
      subtitle: "Total Revenue / Total Weight",
      icon: CheckCircle2,
      tone: "success" as const,
    },
  ];

  return (
    <div className="space-y-4">
      <ReportSummaryCards cards={cards} />

      <ReportPanel
        title="Buyer Sales Aggregation"
        showDates={false}
        exportDisabled={rows.length === 0}
        onExport={handleExport}
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Buyer</th>
              <th>Contact</th>
              <th className="text-center">Sales Count</th>
              <th className="text-right">Total Weight Sold</th>
              <th className="text-right">Total Sales Revenue</th>
              <th className="text-right">Weighted Avg Rate</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr key={idx}>
                  <td className="font-bold">
                    <div className="flex items-center gap-2">
                      {idx === 0 ? <Award className="h-3.5 w-3.5 text-[var(--gs-primary)]" /> : null}
                      <span>{row.buyerName}</span>
                    </div>
                  </td>
                  <td className="text-[var(--text-secondary)]">{row.buyerContact || "-"}</td>
                  <td className="text-center font-mono font-semibold">{row.saleCount}</td>
                  <td className="text-right font-mono font-bold text-amber-700">
                    {formatGrams(row.totalWeightGrams.toString())}
                  </td>
                  <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                    {formatCurrency(row.totalSalesAmount.toString())}
                  </td>
                  <td className="text-right font-mono">
                    {formatCurrency(row.weightedAverageSellingRate.toString())}/g
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={2} className="uppercase text-[var(--brown-light)]">
                  All Buyers Total
                </td>
                <td className="text-center font-mono">{summary.totalSalesCount}</td>
                <td className="text-right font-mono">
                  {formatGrams(summary.totalSoldWeightGrams.toString())}
                </td>
                <td className="text-right font-mono text-[var(--gs-primary)]">
                  {formatCurrency(summary.totalSalesAmount.toString())}
                </td>
                <td className="text-right font-mono">
                  {formatCurrency(summary.overallWeightedAverageRate.toString())}/g
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportPanel>
    </div>
  );
}
