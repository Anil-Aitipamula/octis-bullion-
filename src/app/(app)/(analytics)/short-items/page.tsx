import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { getStockBalancesInOneRead } from "@/backend/services/stock-service";
import { formatGrams } from "@/shared/utils/helpers";

export const metadata = { title: "Short Items — Bullion" };

export default async function ShortItemsPage() {
  await requireUser();
  const rows = (await getStockBalancesInOneRead()).filter((row) => row.currentWeightGrams.lessThanOrEqualTo(0));
  return (
    <div className="space-y-5">
      <PageHeader title="Short items" subtitle="Metal and purity buckets at zero or below. There is no separate size catalogue." />
      <div className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
        <table className="w-full text-xs">
          <thead><tr><th className="p-2 text-left">Metal</th><th>Purity</th><th>Available</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.metalId}-${row.purityId}`} className="border-t border-[var(--border-primary)]">
                <td className="p-2" style={{ color: row.metalCode === "GOLD" ? "#8A6230" : "#8E99A4" }}>{row.metalName}</td>
                <td>{row.purityLabel}</td>
                <td className="font-mono">{formatGrams(row.currentWeightGrams.toFixed(4))}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="p-3" colSpan={3}>No purity bucket is at zero.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
