import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { getMakingHistory } from "@/backend/services/operational-report-service";
import { requireUser } from "@/backend/auth/session";

export default async function MakingHistory() {
  await requireUser();
  const rows = await getMakingHistory();

  return (
    <ReportsChrome
      title="Making Charges History"
      subtitle="Stored sale-line making values; no formula is applied"
    >
      <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="border-b border-[var(--gs-border)] px-4 py-3">
          <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
            Making Charges History
          </h3>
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
                    Adjust date range and filters, then click Generate Report.
                  </td>
                </tr>
              ) : (
                rows.map(
                  (r: {
                    id: string;
                    itemName?: string | null;
                    itemCode?: string | null;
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
                        {r.sale?.date ? new Date(r.sale.date).toLocaleDateString() : "—"}
                      </td>
                      <td className="font-mono font-bold text-[var(--gs-primary)]">
                        {r.sale?.invoiceNumber ?? "—"}
                      </td>
                      <td className="font-semibold">{r.sale?.buyerName ?? "—"}</td>
                      <td>{r.itemName || r.itemCode || "—"}</td>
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
