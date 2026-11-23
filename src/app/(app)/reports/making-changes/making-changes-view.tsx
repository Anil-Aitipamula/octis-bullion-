"use client";

import { GitCompare } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils/helpers";
import { ReportSummaryCards } from "@/components/reports/report-summary-cards";
import type { MakingChangeRow } from "@/lib/utils/making-compare";

function money(value: string | null) {
  return value == null ? "Not entered" : formatCurrency(value);
}

export function MakingChangesView({ rows }: { rows: MakingChangeRow[] }) {
  const parties = new Set(rows.map((row) => row.counterpartyId)).size;

  return (
    <div className="space-y-6">
      <ReportSummaryCards
        cards={[
          {
            label: "Changed sales",
            value: String(rows.length),
            subtitle: "Compared with the previous sale of the same item",
            icon: <GitCompare className="w-4 h-4" />,
            accent: "#7A5035",
          },
          {
            label: "Parties",
            value: String(parties),
            subtitle: "Customers with at least one making change",
            icon: <GitCompare className="w-4 h-4" />,
            accent: "#C59A58",
          },
        ]}
      />

      <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-primary)] overflow-hidden">
        <div className="p-4 border-b border-[var(--border-primary)]">
          <h3 className="font-bold text-sm text-[var(--text-primary)]">Making style change report</h3>
          <p className="text-xs text-[var(--text-muted)]">
            Making charge is the value stored on the sale. It is not added to the invoice amount.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[var(--bg-card-hover)] text-[var(--text-muted)] uppercase tracking-wider font-semibold border-b border-[var(--border-primary)]">
              <tr>
                <th className="py-3 px-4">Party</th>
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Previous sale</th>
                <th className="py-3 px-4 text-right">Previous making</th>
                <th className="py-3 px-4">Current sale</th>
                <th className="py-3 px-4 text-right">Current making</th>
                <th className="py-3 px-4 text-right">Shop rate</th>
                <th className="py-3 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]/40">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[var(--text-muted)]">
                    No party has a stored making charge that differs from their previous sale of the same item.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={`${row.invoiceNumber}-${row.previousInvoice}`}>
                    <td className="py-3 px-4 font-semibold">{row.partyName}</td>
                    <td className="py-3 px-4">{row.item}</td>
                    <td className="py-3 px-4">
                      <span className="font-mono">{row.previousInvoice}</span>
                      <span className="block text-[10px] text-[var(--text-muted)]">{formatDate(row.previousDate)}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono">{money(row.previousMaking)}</td>
                    <td className="py-3 px-4">
                      <span className="font-mono text-[#C59A58]">{row.invoiceNumber}</span>
                      <span className="block text-[10px] text-[var(--text-muted)]">{formatDate(row.date)}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">{money(row.currentMaking)}</td>
                    <td className="py-3 px-4 text-right font-mono">{formatCurrency(row.ratePerGram)}</td>
                    <td className="py-3 px-4 text-right font-mono">{formatCurrency(row.totalAmount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
