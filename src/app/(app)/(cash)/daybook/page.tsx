import { Suspense } from "react";
import Link from "next/link";
import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { DateFilterBar } from "@/frontend/components/ui/date-filter-bar";
import { DaybookMetalFilter } from "./daybook-metal-filter";
import { requireUser } from "@/backend/auth/session";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { ensureSaleSchema } from "@/backend/db/ensure-sale";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { getDaybookReport } from "@/backend/services/daybook-service";
import { resolveDateRange } from "@/shared/utils/dates";
import { formatCurrency, formatDate, formatGrams } from "@/shared/utils/helpers";

export const metadata = { title: "Daybook — Bullion Reports" };

export default async function DaybookPage({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string;
    dateFrom?: string;
    dateTo?: string;
    period?: string;
    metalId?: string;
  }>;
}) {
  await requireUser();
  await Promise.all([
    ensurePurchaseSchema(),
    ensureSaleSchema(),
    ensureExchangeSchema(),
    ensurePartyCreditSchema(),
  ]);
  const query = await searchParams;
  const { from: dateFrom, to: dateTo } = resolveDateRange({
    ...query,
    dateFrom: query.dateFrom || (!query.period && !query.dateTo ? query.date : undefined),
    dateTo: query.dateTo || (!query.period && !query.dateFrom ? query.date : undefined),
  }, "today");
  const metalId = query.metalId?.trim() || null;
  const report = await getDaybookReport({ dateFrom, dateTo, metalId });
  const rangeLabel = dateFrom || dateTo
    ? dateFrom === dateTo ? dateFrom : [dateFrom, dateTo].filter(Boolean).join(" to ")
    : "all dates";
  const metalName = report.metals.find((metal) => metal.id === report.metalId)?.name;

  return (
    <ReportsChrome
      title="Daybook"
      subtitle={
        metalName
          ? `Posted ${metalName} purchases, sales, and exchanges for ${rangeLabel}.`
          : `Posted purchases, sales, receipts, payments, and exchanges for ${rangeLabel}.`
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Suspense
          fallback={
            <div className="text-xs text-[var(--brown-light)]">Loading date filter...</div>
          }
        >
          <DateFilterBar defaultPeriod="today" />
        </Suspense>
        <Suspense fallback={null}>
          <DaybookMetalFilter metals={report.metals} metalId={report.metalId} />
        </Suspense>
      </div>

      <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="border-b border-[var(--gs-border)] px-4 py-3">
          <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
            Day Report
          </h3>
          <p className="text-[11px] text-[var(--brown-light)]">{rangeLabel}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full text-left text-xs">
            <thead>
              <tr>
                <th>Date</th>
                <th>Kind</th>
                <th>Reference</th>
                <th>Party</th>
                <th className="text-right">In (+)</th>
                <th className="text-right">Out (-)</th>
                <th className="text-right">Running Balance</th>
                <th className="text-right">Weight or mode</th>
              </tr>
            </thead>
            <tbody>
              {dateFrom ? (
                <tr>
                  <td className="whitespace-nowrap font-mono">{formatDate(dateFrom)}</td>
                  <td>
                    <span className="rounded-full border border-[var(--gs-border)] bg-[#fdf8f0] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                      OPENING
                    </span>
                  </td>
                  <td className="font-mono">—</td>
                  <td>Balance brought forward</td>
                  <td className="text-right font-mono">—</td>
                  <td className="text-right font-mono">—</td>
                  <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                    {formatCurrency(report.openingBalance)}
                  </td>
                  <td className="text-right font-mono">—</td>
                </tr>
              ) : null}
              {report.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-10 text-center text-sm font-medium"
                    style={{ color: "#c9a96e" }}
                  >
                    Adjust date range and filters, then click Generate Report.
                  </td>
                </tr>
              ) : (
                report.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                    <td className="font-semibold">{row.kind}</td>
                    <td>
                      <Link
                        href={row.href}
                        className="font-mono font-bold text-[var(--gs-primary)] hover:underline"
                      >
                        {row.ref}
                      </Link>
                    </td>
                    <td>{row.party}</td>
                    <td className="text-right font-mono text-emerald-700">
                      {Number(row.amountIn) > 0 ? `+${formatCurrency(row.amountIn)}` : "—"}
                    </td>
                    <td className="text-right font-mono text-amber-700">
                      {Number(row.amountOut) > 0 ? `-${formatCurrency(row.amountOut)}` : "—"}
                    </td>
                    <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                      {formatCurrency(row.balance)}
                    </td>
                    <td className="text-right font-mono">
                      {row.kind === "Receipt" || row.kind === "Payment"
                        ? row.weightOrMode
                        : formatGrams(row.weightOrMode)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {report.rows.length > 0 ? (
              <tfoot>
                <tr className="table-gold-sticky-foot">
                  <td colSpan={4} className="uppercase text-[var(--brown-light)]">
                    Period total
                  </td>
                  <td className="text-right font-mono">{formatCurrency(report.totals.in)}</td>
                  <td className="text-right font-mono">{formatCurrency(report.totals.out)}</td>
                  <td className="text-right font-mono text-[var(--gs-primary)]">
                    {formatCurrency(report.closingBalance)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </div>
    </ReportsChrome>
  );
}
