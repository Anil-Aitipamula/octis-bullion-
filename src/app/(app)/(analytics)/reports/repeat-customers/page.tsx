import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { getRepeatCustomers } from "@/backend/services/operational-report-service";
import { requireUser } from "@/backend/auth/session";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { DateFilterBar } from "@/frontend/components/ui/date-filter-bar";
import { resolveDateRange } from "@/shared/utils/dates";
import { formatDate } from "@/shared/utils/helpers";

export default async function RepeatCustomers({
  searchParams,
}: {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; period?: string }>;
}) {
  await requireUser();
  await ensureExchangeSchema();
  const { from, to } = resolveDateRange(await searchParams);
  const rows = await getRepeatCustomers(from, to);

  return (
    <ReportsChrome
      title="Repeat Customers"
      subtitle="Posted purchase, sale and exchange activity only"
    >
      <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gs-border)] px-4 py-3">
          <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
            Repeat Customers
          </h3>
          <DateFilterBar />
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
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-sm font-medium"
                    style={{ color: "#c9a96e" }}
                  >
                    No posted activity for the selected dates.
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={i}>
                    <td className="font-semibold">{r.party}</td>
                    <td className="whitespace-nowrap font-mono">
                      {formatDate(r.first)}
                    </td>
                    <td className="whitespace-nowrap font-mono">
                      {formatDate(r.last)}
                    </td>
                    <td className="text-right font-mono">{r.purchases}</td>
                    <td className="text-right font-mono">{r.sales}</td>
                    <td className="text-right font-mono">{r.exchanges}</td>
                    <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                      {r.total}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ReportsChrome>
  );
}
