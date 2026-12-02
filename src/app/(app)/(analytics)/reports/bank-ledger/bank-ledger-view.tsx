"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useRouter } from "next/navigation";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { BankLedgerChips, LedgerBankCell } from "@/frontend/components/reports/bank-ledger-chips";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { formatCurrency, formatDate } from "@/shared/utils/helpers";
import { BANK_LEDGER_UNASSIGNED } from "@/shared/domain/ledger-constants";
import type { MoneyLedgerRow } from "@/backend/services/ledger-report-service";

type Report = {
  dateFrom: string | null;
  dateTo: string | null;
  bankAccountId: string | null;
  openingBalance: string;
  closingBalance: string;
  totals: { in: string; out: string };
  rows: MoneyLedgerRow[];
  banks: Array<{
    id: string;
    label: string;
    bankName: string;
    accountName: string;
    accountReference: string;
    active: boolean;
    closingBalance: string;
  }>;
  unassignedBalance: string;
  hasUnassigned: boolean;
};

export function BankLedgerView({ report }: { report: Report }) {
  const router = useRouter();
  const showBank = report.banks.length > 0 && !report.bankAccountId;
  const bankLabel = report.bankAccountId
    ? report.banks.find((b) => b.id === report.bankAccountId)?.label ||
      (report.bankAccountId === BANK_LEDGER_UNASSIGNED ? "Not assigned" : "")
    : "";

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-bank-ledger-${dateStr}`,
      title: bankLabel ? `Bank Ledger - ${bankLabel}` : "Bank Transaction Ledger",
      rows: report.rows,
      columns: [
        { header: "Date", accessor: (r) => r.date },
        { header: "Status", accessor: (r) => r.status },
        ...(showBank
          ? [{ header: "Bank", accessor: (r: Report["rows"][number]) => r.bankName || "Not assigned" }]
          : []),
        { header: "Fund", accessor: (r) => r.fundClassification },
        { header: "Description", accessor: (r) => r.description },
        { header: "Bank In (+)", accessor: (r) => r.bankIn },
        { header: "Bank Out (-)", accessor: (r) => r.bankOut },
        { header: "Running Balance", accessor: (r) => r.balance },
      ],
    });
  };

  return (
    <ReportPanel
      title={bankLabel ? `Bank Ledger — ${bankLabel}` : "Bank Transaction Ledger"}
      showDates
      onGenerate={() => router.refresh()}
      onExport={handleExport}
      exportDisabled={report.rows.length === 0}
      extra={
        <Suspense fallback={null}>
          <BankLedgerChips
            value={report.bankAccountId || ""}
            banks={report.banks}
            hasUnassigned={report.hasUnassigned}
            unassignedBalance={report.unassignedBalance}
          />
        </Suspense>
      }
    >
      <table className="table-gold w-full text-left text-xs">
        <thead>
          <tr>
            <th>Date</th>
            <th>Status</th>
            {showBank ? <th>Bank</th> : null}
            <th>Fund</th>
            <th>Description</th>
            <th className="text-right">Bank In (+)</th>
            <th className="text-right">Bank Out (-)</th>
            <th className="text-right">Running Balance</th>
          </tr>
        </thead>
        <tbody>
          {report.rows.length === 0 ? (
            <tr>
              <td
                colSpan={showBank ? 8 : 7}
                className="py-10 text-center text-sm font-medium"
                style={{ color: "#c9a96e" }}
              >
                Adjust date range and filters, then click Generate Report.
              </td>
            </tr>
          ) : (
            report.rows.map((row) => (
              <tr key={row.id} className={row.isCancelled ? "opacity-60 line-through" : undefined}>
                <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                <td>
                  {row.isOpeningBalance ? (
                    <span className="rounded-full border border-[var(--gs-border)] bg-[#fdf8f0] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                      OPENING
                    </span>
                  ) : row.status === "REVERSAL" ? (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      REVERSAL
                    </span>
                  ) : row.isCancelled ? (
                    <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                      CANCELLED
                    </span>
                  ) : (
                    <span className="text-[var(--text-muted)]">—</span>
                  )}
                </td>
                {showBank ? (
                  <td>
                    <LedgerBankCell bankName={row.bankName} isOpening={row.isOpeningBalance} />
                  </td>
                ) : null}
                <td>{row.fundClassification}</td>
                <td className="max-w-[28rem]">
                  {row.href && !row.isOpeningBalance ? (
                    <Link
                      href={row.href}
                      className="font-medium text-[var(--text-primary)] hover:text-[var(--gs-primary)] hover:underline"
                    >
                      {row.description}
                    </Link>
                  ) : (
                    <span className="font-medium">{row.description}</span>
                  )}
                </td>
                <td className="text-right font-mono">
                  {Number(row.bankIn) > 0 ? formatCurrency(row.bankIn) : "—"}
                </td>
                <td className="text-right font-mono">
                  {Number(row.bankOut) > 0 ? formatCurrency(row.bankOut) : "—"}
                </td>
                <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                  {formatCurrency(row.balance)}
                </td>
              </tr>
            ))
          )}
        </tbody>
        {report.rows.length > 0 ? (
          <tfoot>
            <tr className="table-gold-sticky-foot">
              <td colSpan={showBank ? 5 : 4} className="uppercase text-[var(--brown-light)]">
                Period total
              </td>
              <td className="text-right font-mono">{formatCurrency(report.totals.in)}</td>
              <td className="text-right font-mono">{formatCurrency(report.totals.out)}</td>
              <td className="text-right font-mono text-[var(--gs-primary)]">
                {formatCurrency(report.closingBalance)}
              </td>
            </tr>
          </tfoot>
        ) : null}
      </table>
    </ReportPanel>
  );
}
