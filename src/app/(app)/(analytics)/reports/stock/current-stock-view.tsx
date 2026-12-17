"use client";

import { formatCurrency, formatGrams } from "@/shared/utils/helpers";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { Package, ShieldCheck, ShoppingCart } from "lucide-react";
import type { CurrentStockReportResult, CurrentStockReportRow } from "@/backend/services/report-service";

interface CurrentStockViewProps {
  report: CurrentStockReportResult;
  filteredByDate?: boolean;
}

export function CurrentStockView({ report, filteredByDate }: CurrentStockViewProps) {
  const { summary, rows } = report;

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-current-stock-report-${dateStr}`,
      title: "Current Stock Report",
      rows,
      columns: [
        { header: "Metal", accessor: (r: CurrentStockReportRow) => `${r.metalName} (${r.metalCode})` },
        { header: "Purity", accessor: (r) => r.purityLabel },
        { header: "Fineness", accessor: (r) => r.fineness.toString() },
        { header: "Opening (g)", accessor: (r) => r.openingWeightGrams.toString() },
        { header: "Purchased (g)", accessor: (r) => r.purchasedWeightGrams.toString() },
        { header: "Sold (g)", accessor: (r) => r.soldWeightGrams.toString() },
        { header: "Exchange In (g)", accessor: (r) => r.exchangeReceiptGrams.toString() },
        { header: "Exchange Out (g)", accessor: (r) => r.exchangeIssueGrams.toString() },
        { header: "Adj In (g)", accessor: (r) => r.adjustmentIncreaseGrams.toString() },
        { header: "Adj Out (g)", accessor: (r) => r.adjustmentDecreaseGrams.toString() },
        { header: "Available (g)", accessor: (r) => r.availableWeightGrams.toString() },
        { header: "Avg Purchase Rate (INR/g)", accessor: (r) => r.averagePurchaseRate.toString() },
        { header: "Total Purchase Value (INR)", accessor: (r) => r.totalPurchaseValue.toString() },
        { header: "Avg Selling Rate (INR/g)", accessor: (r) => r.averageSellingRate.toString() },
        { header: "Total Sales Value (INR)", accessor: (r) => r.totalSalesValue.toString() },
      ],
    });
  };

  const cards = [
    {
      label: "Total Gold Available",
      value: formatGrams(summary.totalGoldGrams.toString()),
      subtitle: "Authoritative physical gold balance",
      icon: Package,
      tone: "gold" as const,
    },
    {
      label: "Total Silver Available",
      value: formatGrams(summary.totalSilverGrams.toString()),
      subtitle: "Authoritative physical silver balance",
      icon: Package,
      tone: "brown" as const,
    },
    {
      label: "Total Inventory Weight",
      value: formatGrams(summary.totalInventoryGrams.toString()),
      subtitle: `${summary.activeBucketsCount} active (Metal × Purity) buckets`,
      icon: ShieldCheck,
      tone: "success" as const,
    },
    {
      label: filteredByDate ? "Purchase Value in Range" : "Cumulative Purchase Valuation",
      value: formatCurrency(summary.totalPurchaseValuation.toString()),
      subtitle: `Sales realized: ${formatCurrency(summary.totalSalesRealized.toString())}`,
      icon: ShoppingCart,
      tone: "warm" as const,
    },
  ];

  return (
    <div className="space-y-4">
      <ReportSummaryCards cards={cards} />

      <div className="flex items-center justify-between rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-3.5 text-xs text-[var(--text-secondary)]">
        <span className="font-mono text-[11px]">
          <strong>Core Invariant:</strong> Available = Opening + Purchases − Sales + Exchange in − Exchange out + Adjustment in − Adjustment out
        </span>
        <span className="rounded border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
          Reconciled with StockMovement
        </span>
      </div>

      <ReportPanel
        title="Current Stock Valuation by Bucket"
        showDates={false}
        exportDisabled={rows.length === 0}
        onExport={handleExport}
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Metal</th>
              <th>Purity (Fineness)</th>
              <th className="text-right">Opening</th>
              <th className="text-right">Purchases</th>
              <th className="text-right">Sales</th>
              <th className="text-right">Exchange In</th>
              <th className="text-right">Exchange Out</th>
              <th className="text-right">Adj In</th>
              <th className="text-right">Adj Out</th>
              <th className="text-right">Available Weight</th>
              <th className="text-right">Avg Buy Rate</th>
              <th className="text-right">Avg Sell Rate</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={`${row.metalId}_${row.purityId}`}>
                  <td className="font-bold">
                    <span className={row.metalCode === "GOLD" ? "text-[var(--gs-primary)]" : undefined}>
                      {row.metalName}
                    </span>
                  </td>
                  <td className="font-semibold">
                    {row.purityLabel}{" "}
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      ({(parseFloat(row.fineness.toString()) * 100).toFixed(2)}%)
                    </span>
                  </td>
                  <td className="text-right font-mono text-[var(--text-muted)]">
                    {formatGrams(row.openingWeightGrams.toString())}
                  </td>
                  <td className="text-right font-mono text-emerald-700">
                    +{formatGrams(row.purchasedWeightGrams.toString())}
                  </td>
                  <td className="text-right font-mono text-amber-700">
                    -{formatGrams(row.soldWeightGrams.toString())}
                  </td>
                  <td className="text-right font-mono">
                    +{formatGrams(row.exchangeReceiptGrams.toString())}
                  </td>
                  <td className="text-right font-mono">
                    -{formatGrams(row.exchangeIssueGrams.toString())}
                  </td>
                  <td className="text-right font-mono text-blue-700">
                    +{formatGrams(row.adjustmentIncreaseGrams.toString())}
                  </td>
                  <td className="text-right font-mono text-red-700">
                    -{formatGrams(row.adjustmentDecreaseGrams.toString())}
                  </td>
                  <td className="text-right font-mono text-sm font-extrabold text-[var(--gs-primary)]">
                    {formatGrams(row.availableWeightGrams.toString())}
                  </td>
                  <td className="text-right font-mono text-[var(--text-secondary)]">
                    {Number(row.averagePurchaseRate) > 0
                      ? `${formatCurrency(row.averagePurchaseRate.toString())}/g`
                      : "-"}
                  </td>
                  <td className="text-right font-mono text-[var(--text-secondary)]">
                    {Number(row.averageSellingRate) > 0
                      ? `${formatCurrency(row.averageSellingRate.toString())}/g`
                      : "-"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={9} className="uppercase text-[var(--brown-light)]">
                  Total Physical Stock Available
                </td>
                <td className="text-right font-mono text-sm text-[var(--gs-primary)]">
                  {formatGrams(summary.totalInventoryGrams.toString())}
                </td>
                <td colSpan={2} className="text-right text-[10px] text-[var(--text-muted)]">
                  {summary.activeBucketsCount} tracked buckets
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportPanel>
    </div>
  );
}
