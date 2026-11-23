"use client";

import { useMemo } from "react";
import { Printer } from "lucide-react";
import { ExportButton } from "@/components/reports/export-button";
import { formatCurrency } from "@/lib/utils/helpers";
import { outstandingMeaning } from "@/lib/outstanding-sign";
import type { DebitCreditReport } from "@/lib/services/debit-credit-report";

function downloadCsv(report: DebitCreditReport) {
  const header = ["Party", "Contact", "Type", "Debit", "Credit", "Balance"];
  const lines = report.rows.map((row) =>
    [row.name, row.phone || "", row.type, row.debit, row.credit, row.balance]
      .map((value) => `"${String(value).replace(/"/g, '""')}"`)
      .join(",")
  );
  lines.push(
    ["Total", "", "", report.totals.debit, report.totals.credit, report.totals.balance]
      .map((value) => `"${value}"`)
      .join(",")
  );
  const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "debit-credit-report.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function DebitCreditView({ report }: { report: DebitCreditReport }) {
  const printedRange = useMemo(() => {
    if (!report.dateFrom && !report.dateTo) return "All posted documents";
    return `${report.dateFrom || "Start"} to ${report.dateTo || "Today"}`;
  }, [report.dateFrom, report.dateTo]);

  return (
    <div className="space-y-4 debit-credit-report">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-xs text-[var(--text-tertiary)]">{printedRange}</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-primary)] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#C59A58]" />
            Print
          </button>
          <ExportButton onExport={() => downloadCsv(report)} />
        </div>
      </div>

      <p className="hidden print:block mb-3 text-xs">{printedRange}</p>

      <div className="rounded-2xl border border-[var(--border-primary)] overflow-hidden bg-[var(--bg-card)]">
        <table className="w-full text-sm">
          <thead className="bg-[var(--bg-secondary)] text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">
            <tr>
              <th className="text-left font-semibold px-4 py-3">Party</th>
              <th className="text-left font-semibold px-4 py-3">Contact</th>
              <th className="text-right font-semibold px-4 py-3">Debit</th>
              <th className="text-right font-semibold px-4 py-3">Credit</th>
              <th className="text-right font-semibold px-4 py-3">Balance</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr key={row.id} className="border-t border-[var(--border-primary)]">
                <td className="px-4 py-2.5">
                  <div className="font-medium text-[var(--text-primary)]">{row.name}</div>
                  <div className="text-[10px] text-[var(--text-tertiary)]">{row.type}</div>
                </td>
                <td className="px-4 py-2.5 font-mono text-xs text-[var(--text-secondary)]">{row.phone || "—"}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs">{formatCurrency(row.debit)}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs">{formatCurrency(row.credit)}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs">
                  <div>{formatCurrency(row.balance)}</div>
                  <div className="text-[10px] text-[var(--text-tertiary)] print:hidden">{outstandingMeaning(row.balance)}</div>
                </td>
              </tr>
            ))}
            {report.rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-[var(--text-tertiary)]">
                  No parties match this report.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t border-[var(--border-primary)] bg-[var(--bg-secondary)]">
              <td className="px-4 py-3 text-xs font-semibold" colSpan={2}>Total</td>
              <td className="px-4 py-3 text-right font-mono text-xs font-semibold">{formatCurrency(report.totals.debit)}</td>
              <td className="px-4 py-3 text-right font-mono text-xs font-semibold">{formatCurrency(report.totals.credit)}</td>
              <td className="px-4 py-3 text-right font-mono text-xs font-semibold">{formatCurrency(report.totals.balance)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
        Debit is the existing customer receivable: posted sales minus receipts. Credit is the existing supplier payable: posted purchases minus payments made. Balance is the Outstanding Master cash figure for the same date window, where a minus is a debit. Metal weight balances are not included. Exchange, refine, bank ledgers, and party opening debit or credit are not included.
      </p>

      <style>{`
        @media print {
          aside, header, nav, .print\\:hidden { display: none !important; }
          .debit-credit-report { color: #111; }
          @page { size: A4 portrait; margin: 12mm; }
        }
      `}</style>
    </div>
  );
}
