import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { getRepeatCustomers } from "@/backend/services/operational-report-service";
import { requireUser } from "@/backend/auth/session";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";

export default async function RepeatCustomers() {
  await requireUser();
  await ensureExchangeSchema();
  const rows = await getRepeatCustomers();

  return (
    <ReportsChrome
      title="Repeat Customers"
      subtitle="Posted purchase, sale and exchange activity only"
    >
      <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="border-b border-[var(--gs-border)] px-4 py-3">
          <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
            Repeat Customers
          </h3>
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
                    Adjust date range and filters, then click Generate Report.
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={i}>
                    <td className="font-semibold">{r.party}</td>
                    <td className="whitespace-nowrap font-mono">
                      {r.first.toLocaleDateString()}
                    </td>
                    <td className="whitespace-nowrap font-mono">
                      {r.last.toLocaleDateString()}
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
