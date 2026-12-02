"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight } from "lucide-react";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { formatDate, formatGrams } from "@/shared/utils/helpers";
import type { ExchangeReportResult } from "@/backend/services/exchange-report-service";

function num(value: string) {
  if (!value) return "—";
  return value;
}

function gramsOrDash(value: string) {
  if (!value) return "—";
  return formatGrams(value);
}

export function ExchangeReportView({ report }: { report: ExchangeReportResult }) {
  const router = useRouter();
  const metalLabel = report.metalName || "All metals";
  const title = `Exchange Report · ${metalLabel}`;

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    const exportRows = [
      {
        sr: "",
        date: report.dateFrom || "",
        partyName: "OPENING BALANCE",
        voucherNumber: "",
        grossWeight: report.opening.grossWeight,
        purity: "",
        fineByPurity: report.opening.fineByPurity,
        actualPurity: "",
        actualFine: report.opening.actualFine,
      },
      ...report.rows.map((row) => ({
        sr: String(row.sr ?? ""),
        date: row.date,
        partyName: row.partyName,
        voucherNumber: row.voucherNumber,
        grossWeight: row.grossWeight,
        purity: row.purity,
        fineByPurity: row.fineByPurity,
        actualPurity: row.actualPurity,
        actualFine: row.actualFine,
      })),
      {
        sr: "",
        date: "",
        partyName: "TOTAL",
        voucherNumber: "",
        grossWeight: report.totals.grossWeight,
        purity: "",
        fineByPurity: report.totals.fineByPurity,
        actualPurity: "",
        actualFine: report.totals.actualFine,
      },
    ];
    exportReport(format, {
      filename: `bullion-exchange-report-${dateStr}`,
      title,
      rows: exportRows,
      columns: [
        { header: "Sr.", accessor: (r) => r.sr },
        { header: "Date", accessor: (r) => r.date },
        { header: "Party Name", accessor: (r) => r.partyName },
        { header: "Voucher", accessor: (r) => r.voucherNumber },
        { header: "Gross wt. (g)", accessor: (r) => r.grossWeight },
        { header: "Purity %", accessor: (r) => r.purity },
        { header: "Fine wt. (g)", accessor: (r) => r.fineByPurity },
        { header: "Actual purity %", accessor: (r) => r.actualPurity },
        { header: "Actual fine wt. (g)", accessor: (r) => r.actualFine },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <ReportSummaryCards
        cards={[
          {
            label: "Lines",
            value: String(report.totals.lineCount),
            subtitle: "Posted exchange items in range",
            icon: ArrowLeftRight,
            tone: "brown",
          },
          {
            label: "Gross wt.",
            value: formatGrams(report.totals.grossWeight),
            subtitle: metalLabel,
            icon: ArrowLeftRight,
            tone: "gold",
          },
          {
            label: "Fine wt.",
            value: formatGrams(report.totals.fineByPurity),
            subtitle: "Gross × Purity % ÷ 100",
            icon: ArrowLeftRight,
            tone: "warm",
          },
          {
            label: "Actual fine",
            value: formatGrams(report.totals.actualFine),
            subtitle: "Stored / actual purity fine",
            icon: ArrowLeftRight,
            tone: "success",
          },
        ]}
      />

      <ReportPanel
        title={title}
        showDates
        onGenerate={() => router.refresh()}
        onExport={handleExport}
        exportDisabled={report.rows.length === 0}
      >
        <div className="border-b border-[var(--gs-border)] bg-[#fdf8f0]/40 px-4 py-3 text-center print:block">
          <p className="text-sm font-bold uppercase tracking-wider text-[var(--brown)]">
            Exchange Report
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {report.dateFrom || report.dateTo ? (
              <>
                From: {report.dateFrom ? formatDate(report.dateFrom) : "—"}
                {"  ·  "}
                To: {report.dateTo ? formatDate(report.dateTo) : "—"}
              </>
            ) : (
              "All dates"
            )}
            {"  ·  "}
            <span className="font-bold text-[var(--gs-primary)]">{metalLabel}</span>
          </p>
        </div>

        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th className="w-10">Sr.</th>
              <th>Date</th>
              <th>Party Name</th>
              <th className="text-right">Gross wt.</th>
              <th className="text-right">Purity %</th>
              <th className="text-right">Fine wt.</th>
              <th className="text-right">Actual purity %</th>
              <th className="text-right">Actual fine wt.</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-[var(--cream)]/50 font-semibold">
              <td />
              <td className="font-mono text-[10px] text-[var(--text-muted)]">
                {report.dateFrom ? formatDate(report.dateFrom) : "—"}
              </td>
              <td>OPENING BALANCE</td>
              <td className="text-right font-mono">{gramsOrDash(report.opening.grossWeight)}</td>
              <td className="text-right font-mono">—</td>
              <td className="text-right font-mono">{gramsOrDash(report.opening.fineByPurity)}</td>
              <td className="text-right font-mono">—</td>
              <td className="text-right font-mono">{gramsOrDash(report.opening.actualFine)}</td>
            </tr>

            {report.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="py-10 text-center text-sm font-medium"
                  style={{ color: "#c9a96e" }}
                >
                  Adjust date range and metal filter, then click Generate Report.
                </td>
              </tr>
            ) : (
              report.rows.map((row) => (
                <tr key={row.id}>
                  <td className="font-mono text-[var(--text-muted)]">{row.sr}</td>
                  <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                  <td>
                    <Link
                      href={row.href}
                      className="font-semibold text-[var(--text-primary)] hover:text-[var(--gs-primary)]"
                    >
                      {row.partyName}
                    </Link>
                    <span className="block font-mono text-[10px] text-[var(--text-muted)]">
                      {row.voucherNumber}
                      {row.itemName ? ` · ${row.itemName}` : ""}
                      {row.mode ? ` · ${row.mode}` : ""}
                    </span>
                  </td>
                  <td className="text-right font-mono">{gramsOrDash(row.grossWeight)}</td>
                  <td className="text-right font-mono">{num(row.purity)}</td>
                  <td className="text-right font-mono">{gramsOrDash(row.fineByPurity)}</td>
                  <td className="text-right font-mono">{num(row.actualPurity)}</td>
                  <td className="text-right font-mono font-semibold">
                    {gramsOrDash(row.actualFine)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-[var(--gs-border)] bg-[#fdf8f0] font-bold">
              <td colSpan={3}>Total</td>
              <td className="text-right font-mono">{formatGrams(report.totals.grossWeight)}</td>
              <td />
              <td className="text-right font-mono">{formatGrams(report.totals.fineByPurity)}</td>
              <td />
              <td className="text-right font-mono">{formatGrams(report.totals.actualFine)}</td>
            </tr>
          </tfoot>
        </table>
      </ReportPanel>
    </div>
  );
}
