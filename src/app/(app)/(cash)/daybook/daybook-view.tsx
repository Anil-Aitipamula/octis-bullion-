"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Banknote, Landmark, Scale } from "lucide-react";
import { ReportExportIcons } from "@/frontend/components/reports/report-export-icons";
import { ReportSearchBox } from "@/frontend/components/reports/report-search-box";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { formatCurrency, formatDate, formatGrams } from "@/shared/utils/helpers";
import type { DaybookRow } from "@/backend/services/daybook-service";

function moneyOrDash(value: string) {
  return Number(value) > 0 ? formatCurrency(value) : "—";
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
      <div className="border-b border-[var(--gs-border)] px-4 py-3">
        <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">{title}</h3>
        <p className="text-[11px] text-[var(--brown-light)]">{subtitle}</p>
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

export function DaybookView({
  rows,
  openingBalance,
  closingBalance,
  totals,
  dateFrom,
  rangeLabel,
  bankOpening,
  bankIn: bankPeriodIn,
  bankOut: bankPeriodOut,
  bankClosing,
  metalOpening,
  metalIn,
  metalOut,
  metalClosing,
}: {
  rows: DaybookRow[];
  openingBalance: string;
  closingBalance: string;
  totals: { in: string; out: string };
  dateFrom?: string | null;
  rangeLabel: string;
  bankOpening: string;
  bankIn: string;
  bankOut: string;
  bankClosing: string;
  metalOpening: string;
  metalIn: string;
  metalOut: string;
  metalClosing: string;
}) {
  const [search, setSearch] = useState("");
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      [row.kind, row.ref, row.party, row.paymentStatus, row.weightOrMode].join(" ").toLowerCase().includes(q),
    );
  }, [rows, search]);

  const sales = visible.filter((row) => row.kind === "Sale");
  const purchases = visible.filter((row) => row.kind === "Purchase");
  const exchanges = visible.filter((row) => row.kind.startsWith("Exchange"));
  const refines = visible.filter((row) => row.kind === "Refine");
  const cashRows = visible.filter((row) => row.kind === "Receipt" || row.kind === "Payment");

  const salesWeight = sales.reduce((sum, row) => sum + Number(row.weightOrMode || 0), 0);
  const purchaseWeight = purchases.reduce((sum, row) => sum + Number(row.weightOrMode || 0), 0);
  const salesBill = sales.reduce((sum, row) => sum + Number(row.billAmount || 0), 0);
  const purchaseBill = purchases.reduce((sum, row) => sum + Number(row.billAmount || 0), 0);
  const cashIn = visible.reduce((sum, row) => sum + (row.cashAmount && Number(row.amountIn) > 0 ? Number(row.cashAmount) : 0), 0);
  const cashOut = visible.reduce((sum, row) => sum + (row.cashAmount && Number(row.amountOut) > 0 ? Number(row.cashAmount) : 0), 0);
  const bankIn = visible.reduce((sum, row) => sum + (row.bankAmount && Number(row.amountIn) > 0 ? Number(row.bankAmount) : 0), 0);
  const bankOut = visible.reduce((sum, row) => sum + (row.bankAmount && Number(row.amountOut) > 0 ? Number(row.bankAmount) : 0), 0);
  const searching = search.trim().length > 0;
  const visibleIn = visible.reduce((sum, row) => sum + Number(row.amountIn || 0), 0);
  const visibleOut = visible.reduce((sum, row) => sum + Number(row.amountOut || 0), 0);
  const visibleClose = visible.length > 0 ? visible[visible.length - 1].balance : openingBalance;
  const footerIn = searching ? visibleIn : Number(totals.in);
  const footerOut = searching ? visibleOut : Number(totals.out);
  const footerClose = searching ? visibleClose : closingBalance;

  const handleExport = (format: ReportExportFormat) => {
    exportReport(format, {
      filename: `bullion-daybook-${new Date().toISOString().slice(0, 10)}`,
      title: "Daily Reconciliation Book",
      rows: visible,
      columns: [
        { header: "Date", accessor: (row) => formatDate(row.date) },
        { header: "Kind", accessor: (row) => row.kind },
        { header: "Reference", accessor: (row) => row.ref },
        { header: "Party", accessor: (row) => row.party },
        { header: "Payment", accessor: (row) => row.paymentStatus },
        { header: "Bill", accessor: (row) => row.billAmount },
        { header: "Cash", accessor: (row) => row.cashAmount },
        { header: "Bank", accessor: (row) => row.bankAmount },
        { header: "Due", accessor: (row) => row.dueAmount },
        { header: "In (+)", accessor: (row) => row.amountIn },
        { header: "Out (-)", accessor: (row) => row.amountOut },
        { header: "Running Balance", accessor: (row) => row.balance },
        { header: "Weight or mode", accessor: (row) => row.weightOrMode },
      ],
    });
  };

  const billTable = (sectionRows: DaybookRow[], empty: string) => (
    <table className="table-gold w-full text-left text-xs">
      <thead>
        <tr>
          <th>Date</th>
          <th>Reference</th>
          <th>Party</th>
          <th className="text-right">Weight</th>
          <th className="text-right">Bill</th>
          <th className="text-right">Cash</th>
          <th className="text-right">Bank</th>
          <th className="text-right">Due</th>
          <th>Payment</th>
        </tr>
      </thead>
      <tbody>
        {sectionRows.length === 0 ? (
          <tr>
            <td colSpan={9} className="py-8 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
              {empty}
            </td>
          </tr>
        ) : (
          sectionRows.map((row) => (
            <tr key={row.id}>
              <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
              <td>
                <Link href={row.href} className="font-mono font-bold text-[var(--gs-primary)] hover:underline">
                  {row.ref}
                </Link>
              </td>
              <td>{row.party}</td>
              <td className="text-right font-mono">{formatGrams(row.weightOrMode)}</td>
              <td className="text-right font-mono">{moneyOrDash(row.billAmount)}</td>
              <td className="text-right font-mono">{moneyOrDash(row.cashAmount)}</td>
              <td className="text-right font-mono">{moneyOrDash(row.bankAmount)}</td>
              <td className="text-right font-mono">{moneyOrDash(row.dueAmount)}</td>
              <td>{row.paymentStatus}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gs-border)] px-4 py-3">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">Daily Reconciliation Book</h3>
            <p className="text-[11px] text-[var(--brown-light)]">{rangeLabel}</p>
          </div>
          <div className="flex items-center gap-2">
            <ReportSearchBox value={search} onChange={setSearch} placeholder="Search day book" />
            <ReportExportIcons disabled={visible.length === 0} onExport={handleExport} />
          </div>
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-[var(--gs-border)] sm:grid-cols-4">
          {[
            ["Sales", `${formatCurrency(salesBill)} · ${formatGrams(salesWeight)}`],
            ["Purchases", `${formatCurrency(purchaseBill)} · ${formatGrams(purchaseWeight)}`],
            ["Cash in / out", `${formatCurrency(cashIn)} / ${formatCurrency(cashOut)}`],
            ["Bank in / out", `${formatCurrency(bankIn)} / ${formatCurrency(bankOut)}`],
          ].map(([label, value]) => (
            <div key={label} className="px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--brown-light)]">{label}</p>
              <p className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)]">{value}</p>
            </div>
          ))}
        </div>
      </div>

      <section className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="border-b border-[var(--gs-border)] px-4 py-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Cash, bank and metal reconciliation</h3>
          <p className="text-[10px] text-[var(--brown-light)]">Opening, flows and expected closing</p>
        </div>
        <div className="grid grid-cols-1 divide-y divide-[var(--gs-border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[
            { icon: Banknote, title: "Cash and bank book", opening: openingBalance, inn: totals.in, out: totals.out, close: closingBalance, money: true },
            { icon: Landmark, title: "Bank movement", opening: bankOpening, inn: searching ? String(bankIn) : bankPeriodIn, out: searching ? String(bankOut) : bankPeriodOut, close: searching ? String(Number(bankOpening) + bankIn - bankOut) : bankClosing, money: true },
            { icon: Scale, title: "Metal weight", opening: metalOpening, inn: metalIn, out: metalOut, close: metalClosing, money: false },
          ].map((col) => (
            <div key={col.title} className="px-4 py-3">
              <div className="mb-2 flex items-center gap-2">
                <col.icon className="h-4 w-4 text-[var(--gs-primary)]" />
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--brown-light)]">{col.title}</h4>
              </div>
              <div className="space-y-1 text-xs">
                <div className="flex justify-between"><span>Opening</span><span className="font-mono">{col.money ? formatCurrency(col.opening) : formatGrams(col.opening)}</span></div>
                <div className="flex justify-between text-emerald-700"><span>In (+)</span><span className="font-mono">{col.money ? formatCurrency(col.inn) : formatGrams(col.inn)}</span></div>
                <div className="flex justify-between text-amber-700"><span>Out (−)</span><span className="font-mono">{col.money ? formatCurrency(col.out) : formatGrams(col.out)}</span></div>
                <div className="flex justify-between font-bold text-[var(--gs-primary)]"><span>Expected closing</span><span className="font-mono">{col.money ? formatCurrency(col.close) : formatGrams(col.close)}</span></div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <Section title="Sales bills" subtitle="Posted sales with weight, cash, bank, and due">
        {billTable(sales, "No posted sales in this search and date range.")}
      </Section>
      <Section title="Vendor purchases" subtitle="Posted purchases with weight, cash paid, bank paid, and due">
        {billTable(purchases, "No posted purchases in this search and date range.")}
      </Section>
      <Section title="Exchange and refine" subtitle="Posted exchange and refine vouchers with weight">
        {billTable([...exchanges, ...refines], "No posted exchange or refine entries in this search and date range.")}
      </Section>
      <Section title="Receipts, payments and expenses" subtitle="Standalone cash and bank vouchers">
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Date</th>
              <th>Kind</th>
              <th>Reference</th>
              <th>Party</th>
              <th>Mode</th>
              <th className="text-right">In (+)</th>
              <th className="text-right">Out (−)</th>
            </tr>
          </thead>
          <tbody>
            {cashRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  No standalone receipts or payments in this search and date range.
                </td>
              </tr>
            ) : (
              cashRows.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                  <td>{row.kind}</td>
                  <td>
                    <Link href={row.href} className="font-mono font-bold text-[var(--gs-primary)] hover:underline">
                      {row.ref}
                    </Link>
                  </td>
                  <td>{row.party}</td>
                  <td>{row.weightOrMode}</td>
                  <td className="text-right font-mono">{Number(row.amountIn) > 0 ? formatCurrency(row.amountIn) : "—"}</td>
                  <td className="text-right font-mono">{Number(row.amountOut) > 0 ? formatCurrency(row.amountOut) : "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Section>

      <Section title="Day book" subtitle="Every posted entry with running cash and bank balance">
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Date</th>
              <th>Kind</th>
              <th>Reference</th>
              <th>Party</th>
              <th>Payment</th>
              <th className="text-right">In (+)</th>
              <th className="text-right">Out (−)</th>
              <th className="text-right">Running Balance</th>
              <th className="text-right">Weight or mode</th>
            </tr>
          </thead>
          <tbody>
            {dateFrom ? (
              <tr>
                <td className="whitespace-nowrap font-mono">{formatDate(dateFrom)}</td>
                <td>OPENING</td>
                <td className="font-mono">—</td>
                <td>Balance brought forward</td>
                <td>—</td>
                <td className="text-right font-mono">—</td>
                <td className="text-right font-mono">—</td>
                <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">{formatCurrency(openingBalance)}</td>
                <td className="text-right font-mono">—</td>
              </tr>
            ) : null}
            {visible.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-sm font-medium" style={{ color: "#c9a96e" }}>
                  No day book entries for this search and date range.
                </td>
              </tr>
            ) : (
              visible.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                  <td className="font-semibold">{row.kind}</td>
                  <td>
                    <Link href={row.href} className="font-mono font-bold text-[var(--gs-primary)] hover:underline">
                      {row.ref}
                    </Link>
                  </td>
                  <td>{row.party}</td>
                  <td>{row.paymentStatus}</td>
                  <td className="text-right font-mono text-emerald-700">
                    {Number(row.amountIn) > 0 ? `+${formatCurrency(row.amountIn)}` : "—"}
                  </td>
                  <td className="text-right font-mono text-amber-700">
                    {Number(row.amountOut) > 0 ? `-${formatCurrency(row.amountOut)}` : "—"}
                  </td>
                  <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">{formatCurrency(row.balance)}</td>
                  <td className="text-right font-mono">
                    {row.kind === "Receipt" || row.kind === "Payment" ? row.weightOrMode : formatGrams(row.weightOrMode)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {visible.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={5} className="uppercase text-[var(--brown-light)]">Period total</td>
                <td className="text-right font-mono">{formatCurrency(footerIn)}</td>
                <td className="text-right font-mono">{formatCurrency(footerOut)}</td>
                <td className="text-right font-mono text-[var(--gs-primary)]">{formatCurrency(footerClose)}</td>
                <td />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </Section>
    </div>
  );
}
