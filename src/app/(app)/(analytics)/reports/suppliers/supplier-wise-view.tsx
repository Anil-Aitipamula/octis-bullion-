"use client";

import { formatCurrency, formatGrams } from "@/shared/utils/helpers";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { Users, ShoppingCart, CheckCircle2, Award } from "lucide-react";
import type { SupplierWisePurchaseResult, SupplierWisePurchaseRow } from "@/backend/services/report-service";

interface SupplierWiseViewProps {
  report: SupplierWisePurchaseResult;
}

export function SupplierWiseView({ report }: SupplierWiseViewProps) {
  const { summary, rows } = report;

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-supplier-wise-purchases-${dateStr}`,
      title: "Supplier-wise Purchases",
      rows,
      columns: [
        { header: "Supplier Name", accessor: (r: SupplierWisePurchaseRow) => r.supplierName },
        { header: "Contact", accessor: (r) => r.supplierContact ?? "" },
        { header: "Number of Purchases", accessor: (r) => r.purchaseCount },
        { header: "Total Weight (g)", accessor: (r) => r.totalWeightGrams.toString() },
        { header: "Metal Value (INR)", accessor: (r) => r.metalValue.toString() },
        { header: "Making (INR)", accessor: (r) => r.makingCharge.toString() },
        { header: "Wastage (INR)", accessor: (r) => r.wastage.toString() },
        { header: "Discount (INR)", accessor: (r) => r.discountAmount.toString() },
        { header: "GST (INR)", accessor: (r) => r.gstAmount.toString() },
        { header: "Total Purchase Amount (INR)", accessor: (r) => r.totalPurchaseAmount.toString() },
        { header: "Weighted Average Rate (INR/g)", accessor: (r) => r.weightedAverageRate.toString() },
      ],
    });
  };

  const cards = [
    {
      label: "Active Suppliers",
      value: summary.uniqueSuppliersCount.toString(),
      subtitle: `${summary.totalPurchasesCount} posted purchases`,
      icon: Users,
      tone: "brown" as const,
    },
    {
      label: "Total Acquired Weight",
      value: formatGrams(summary.totalPurchaseWeightGrams.toString()),
      subtitle: "All suppliers combined",
      icon: ShoppingCart,
      tone: "success" as const,
    },
    {
      label: "Total Purchase Value",
      value: formatCurrency(summary.totalPurchaseAmount.toString()),
      subtitle: "Metal + making + wastage − discount + GST",
      icon: ShoppingCart,
      tone: "gold" as const,
    },
    {
      label: "Overall Weighted Rate",
      value: `${formatCurrency(summary.overallWeightedAverageRate.toString())}/g`,
      subtitle: "Metal value / total weight",
      icon: CheckCircle2,
      tone: "warm" as const,
    },
  ];

  return (
    <div className="space-y-4">
      <ReportSummaryCards cards={cards} />

      <ReportPanel
        title="Supplier Purchase Aggregation"
        showDates={false}
        exportDisabled={rows.length === 0}
        onExport={handleExport}
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Supplier</th>
              <th>Contact</th>
              <th className="text-center">Purchases</th>
              <th className="text-right">Total Weight</th>
              <th className="text-right">Metal Value</th>
              <th className="text-right">Making</th>
              <th className="text-right">Wastage</th>
              <th className="text-right">Discount</th>
              <th className="text-right">GST</th>
              <th className="text-right">Total Purchase Value</th>
              <th className="text-right">Weighted Avg Rate</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr key={idx}>
                  <td className="font-bold">
                    <div className="flex items-center gap-2">
                      {idx === 0 ? <Award className="h-3.5 w-3.5 text-[var(--gs-primary)]" /> : null}
                      <span>{row.supplierName}</span>
                    </div>
                  </td>
                  <td className="text-[var(--text-secondary)]">{row.supplierContact || "-"}</td>
                  <td className="text-center font-mono font-semibold">{row.purchaseCount}</td>
                  <td className="text-right font-mono font-bold text-emerald-700">
                    {formatGrams(row.totalWeightGrams.toString())}
                  </td>
                  <td className="text-right font-mono">
                    {formatCurrency(row.metalValue.toString())}
                  </td>
                  <td className="text-right font-mono">
                    {formatCurrency(row.makingCharge.toString())}
                  </td>
                  <td className="text-right font-mono">
                    {formatCurrency(row.wastage.toString())}
                  </td>
                  <td className="text-right font-mono">
                    {formatCurrency(row.discountAmount.toString())}
                  </td>
                  <td className="text-right font-mono">
                    {formatCurrency(row.gstAmount.toString())}
                  </td>
                  <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                    {formatCurrency(row.totalPurchaseAmount.toString())}
                  </td>
                  <td className="text-right font-mono">
                    {formatCurrency(row.weightedAverageRate.toString())}/g
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={2} className="uppercase text-[var(--brown-light)]">
                  All Suppliers Total
                </td>
                <td className="text-center font-mono">{summary.totalPurchasesCount}</td>
                <td className="text-right font-mono">
                  {formatGrams(summary.totalPurchaseWeightGrams.toString())}
                </td>
                <td className="text-right font-mono">
                  {formatCurrency(summary.totalMetalValue.toString())}
                </td>
                <td className="text-right font-mono">
                  {formatCurrency(summary.totalMakingCharge.toString())}
                </td>
                <td className="text-right font-mono">
                  {formatCurrency(summary.totalWastage.toString())}
                </td>
                <td className="text-right font-mono">
                  {formatCurrency(summary.totalDiscountAmount.toString())}
                </td>
                <td className="text-right font-mono">
                  {formatCurrency(summary.totalGstAmount.toString())}
                </td>
                <td className="text-right font-mono text-[var(--gs-primary)]">
                  {formatCurrency(summary.totalPurchaseAmount.toString())}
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
