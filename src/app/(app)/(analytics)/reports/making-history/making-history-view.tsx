"use client";

import { useMemo, useState } from "react";
import { DateFilterBar } from "@/frontend/components/ui/date-filter-bar";
import { ReportExportIcons } from "@/frontend/components/reports/report-export-icons";
import { ReportSearchBox } from "@/frontend/components/reports/report-search-box";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { formatCurrency, formatDate, formatGrams } from "@/shared/utils/helpers";

type Row = {
  id: string;
  itemName?: string | null;
  weightGrams: string | number;
  makingCharge?: string | number | null;
  sale?: {
    date?: string | Date;
    invoiceNumber?: string;
    buyerName?: string;
  } | null;
};

export function MakingHistoryView({ rows }: { rows: Row[] }) {
  const [search, setSearch] = useState("");
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      [row.sale?.invoiceNumber, row.sale?.buyerName, row.itemName].join(" ").toLowerCase().includes(q),
    );
  }, [rows, search]);

  const handleExport = (format: ReportExportFormat) => {
    exportReport(format, {
      filename: `bullion-making-history-${new Date().toISOString().slice(0, 10)}`,
      title: "Making Charges History",
      rows: visible,
      columns: [
        { header: "Date", accessor: (row) => formatDate(row.sale?.date) },
        { header: "Voucher", accessor: (row) => row.sale?.invoiceNumber || "" },
        { header: "Party", accessor: (row) => row.sale?.buyerName || "" },
        { header: "Item", accessor: (row) => row.itemName || "" },
        { header: "Weight", accessor: (row) => formatGrams(row.weightGrams) },
        { header: "Making", accessor: (row) => (row.makingCharge == null ? "" : formatCurrency(row.makingCharge)) },
      ],
    });
  };

  return (
    <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gs-border)] px-4 py-3">
        <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">Making Charges History</h3>
        <div className="flex flex-wrap items-center gap-2">
          <ReportSearchBox value={search} onChange={setSearch} placeholder="Search making history" />
          <DateFilterBar />
          <ReportExportIcons disabled={visible.length === 0} onExport={handleExport} />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Date</th>
              <th>Voucher</th>
              <th>Party</th>
              <th>Item</th>
              <th className="text-right">Weight</th>
              <th className="text-right">Making</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  No posted sale items for the selected dates.
                </td>
              </tr>
            ) : (
              visible.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap font-mono">{formatDate(row.sale?.date)}</td>
                  <td className="font-mono font-bold text-[var(--gs-primary)]">{row.sale?.invoiceNumber ?? "—"}</td>
                  <td className="font-semibold">{row.sale?.buyerName ?? "—"}</td>
                  <td>{row.itemName || "—"}</td>
                  <td className="text-right font-mono">{formatGrams(row.weightGrams)}</td>
                  <td className="text-right font-mono">{row.makingCharge == null ? "—" : formatCurrency(row.makingCharge)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
