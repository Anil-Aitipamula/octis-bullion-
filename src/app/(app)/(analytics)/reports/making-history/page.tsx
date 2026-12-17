import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { getMakingHistory } from "@/backend/services/operational-report-service";
import { requireUser } from "@/backend/auth/session";
import { DateFilterBar } from "@/frontend/components/ui/date-filter-bar";
import { resolveDateRange } from "@/shared/utils/dates";
import { formatDate } from "@/shared/utils/helpers";

export default async function MakingHistory({
  searchParams,
}: {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; period?: string }>;
}) {
  await requireUser();
  const { from, to } = resolveDateRange(await searchParams);
  const rows = await getMakingHistory(from, to);

  return (
    <ReportsChrome
      title="Making Charges History"
      subtitle="Stored sale-line making values; no formula is applied"
    >
      <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gs-border)] px-4 py-3">
          <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
            Making Charges History
          </h3>
          <DateFilterBar />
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
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-sm font-medium"
                    style={{ color: "#c9a96e" }}
                  >
                    No posted sale items for the selected dates.
                  </td>
                </tr>
              ) : (
                rows.map(
                  (r: {
                    id: string;
                    itemName?: string | null;
                    weightGrams: string | number;
                    makingCharge?: string | number | null;
                    sale?: {
                      date?: string | Date;
                      invoiceNumber?: string;
                      buyerName?: string;
                    } | null;
                  }) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap font-mono">
                        {formatDate(r.sale?.date)}
                      </td>
                      <td className="font-mono font-bold text-[var(--gs-primary)]">
                        {r.sale?.invoiceNumber ?? "—"}
                      </td>
                      <td className="font-semibold">{r.sale?.buyerName ?? "—"}</td>
                      <td>{r.itemName || "—"}</td>
                      <td className="text-right font-mono">{String(r.weightGrams)}</td>
                      <td className="text-right font-mono">
                        {r.makingCharge == null ? "—" : String(r.makingCharge)}
                      </td>
                    </tr>
                  ),
                )
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ReportsChrome>
  );
}
