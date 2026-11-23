"use client";

import Decimal from "decimal.js";
import { formatCurrency, formatDate, formatGrams } from "@/lib/utils/helpers";
import { ReportSummaryCards } from "@/components/reports/report-summary-cards";
import { FileWarning } from "lucide-react";

export interface PendingInvoiceRow {
  id: string;
  kind: "Purchase" | "Sale";
  invoiceNumber: string;
  date: string;
  supplierName: string;
  supplierContact?: string | null;
  metalName: string;
  purityLabel: string;
  weightGrams: string;
  ratePerGram: string;
  totalAmount: string;
  status: string;
}

export function PendingInvoicesView({ rows }: { rows: PendingInvoiceRow[] }) {
  const total = rows.reduce((sum, row) => sum.plus(row.totalAmount || 0), new Decimal(0));

  return (
    <div className="space-y-6">
      <ReportSummaryCards
        cards={[
          {
            label: "Pending invoices",
            value: String(rows.length),
            subtitle: "Bank purchases and sales still marked pending",
            icon: <FileWarning className="w-4 h-4" />,
            accent: "#D97706",
          },
          {
            label: "Pending amount",
            value: formatCurrency(total.toFixed(2)),
            subtitle: "Sum of the purchase and sale rows in this report",
            icon: <FileWarning className="w-4 h-4" />,
            accent: "#C59A58",
          },
        ]}
      />

      <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-primary)] overflow-hidden">
        <div className="p-4 border-b border-[var(--border-primary)]">
          <h3 className="font-bold text-sm text-[var(--text-primary)]">Pending invoice report</h3>
          <p className="text-xs text-[var(--text-muted)]">
            Bank purchases and sales explicitly marked pending. Purchase and Sell stay on the same report. Clearing the flag removes the row.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[var(--bg-card-hover)] text-[var(--text-muted)] uppercase tracking-wider font-semibold border-b border-[var(--border-primary)]">
              <tr>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">Party</th>
                <th className="py-3 px-4">Metal & purity</th>
                <th className="py-3 px-4 text-right">Weight</th>
                <th className="py-3 px-4 text-right">Rate / g</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]/40">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-[var(--text-muted)]">
                    No bank purchases or sales are marked as pending invoices.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={`${row.kind}-${row.id}`}>
                    <td className="py-3 px-4">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        row.kind === "Sale"
                          ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                          : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      }`}>
                        {row.kind}
                      </span>
                    </td>
                    <td className="py-3 px-4">{formatDate(row.date)}</td>
                    <td className="py-3 px-4 font-mono font-bold text-[#C59A58]">{row.invoiceNumber}</td>
                    <td className="py-3 px-4">
                      <span className="font-semibold">{row.supplierName}</span>
                      {row.supplierContact ? (
                        <span className="block text-[10px] text-[var(--text-muted)]">{row.supplierContact}</span>
                      ) : null}
                    </td>
                    <td className="py-3 px-4">
                      {row.metalName} <span className="text-[var(--text-muted)]">({row.purityLabel})</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono">{formatGrams(row.weightGrams)}</td>
                    <td className="py-3 px-4 text-right font-mono">{formatCurrency(row.ratePerGram)}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold">{formatCurrency(row.totalAmount)}</td>
                    <td className="py-3 px-4">
                      <span className="rounded-md bg-[#4D2D20]/10 px-2 py-0.5 text-[10px] font-semibold text-[#7A5035] dark:text-[#E4BE85]">
                        Bank
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                        Pending invoice
                      </span>
                      <span className="ml-2 text-[10px] text-[var(--text-muted)]">{row.status}</span>
                    </td>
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
