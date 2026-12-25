"use client";

import { useMemo, useState } from "react";
import { DateFilterBar } from "@/frontend/components/ui/date-filter-bar";
import { ReportExportIcons } from "@/frontend/components/reports/report-export-icons";
import { ReportSearchBox } from "@/frontend/components/reports/report-search-box";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { formatDate } from "@/shared/utils/helpers";

type Row = {
  party: string;
  first: Date | string;
  last: Date | string;
  purchases: number;
  sales: number;
  exchanges: number;
  total: number;
};

export function RepeatCustomersView({ rows }: { rows: Row[] }) {
  const [search, setSearch] = useState("");
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => row.party.toLowerCase().includes(q));
  }, [rows, search]);

  const handleExport = (format: ReportExportFormat) => {
    exportReport(format, {
      filename: `bullion-repeat-customers-${new Date().toISOString().slice(0, 10)}`,
      title: "Repeat Customers",
      rows: visible,
      columns: [
        { header: "Party", accessor: (row) => row.party },
        { header: "First", accessor: (row) => formatDate(row.first) },
        { header: "Latest", accessor: (row) => formatDate(row.last) },
        { header: "Purchase", accessor: (row) => row.purchases },
        { header: "Sell", accessor: (row) => row.sales },
        { header: "Exchange", accessor: (row) => row.exchanges },
        { header: "Total", accessor: (row) => row.total },
      ],
    });
  };

  return (
    <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gs-border)] px-4 py-3">
        <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">Repeat Customers</h3>
        <div className="flex flex-wrap items-center gap-2">
          <ReportSearchBox value={search} onChange={setSearch} placeholder="Search party" />
          <DateFilterBar />
          <ReportExportIcons disabled={visible.length === 0} onExport={handleExport} />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Party</th>
              <th>First</th>
              <th>Latest</th>
              <th className="text-right">Purchase</th>
              <th className="text-right">Sell</th>
              <th className="text-right">Exchange</th>
              <th className="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  No posted activity for the selected dates.
                </td>
              </tr>
            ) : (
              visible.map((row) => (
                <tr key={row.party}>
                  <td className="font-semibold">{row.party}</td>
                  <td className="whitespace-nowrap font-mono">{formatDate(row.first)}</td>
                  <td className="whitespace-nowrap font-mono">{formatDate(row.last)}</td>
                  <td className="text-right font-mono">{row.purchases}</td>
                  <td className="text-right font-mono">{row.sales}</td>
                  <td className="text-right font-mono">{row.exchanges}</td>
                  <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">{row.total}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
