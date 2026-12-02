import Link from "next/link";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { getStockBalancesInOneRead } from "@/backend/services/stock-service";
import { formatGrams } from "@/shared/utils/helpers";

export const metadata = { title: "Stock O/A — Bullion" };

export default async function StockOpeningPage() {
  await requireUser();
  const rows = await getStockBalancesInOneRead();
  return (
    <div className="space-y-5">
      <PageHeader title="Stock O/A" subtitle="Opening and current grams by metal and purity. Gold and silver stay in separate rows." />
      <Link href="/stock" className="text-xs font-semibold">Open stock master</Link>
      <div className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
        <table className="w-full text-xs">
          <thead><tr><th className="p-2 text-left">Metal</th><th>Purity</th><th>Opening</th><th>Available</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.metalId}-${row.purityId}`} className="border-t border-[var(--border-primary)]">
                <td className="p-2" style={{ color: row.metalCode === "GOLD" ? "#8A6230" : row.metalCode === "SILVER" ? "#8E99A4" : undefined }}>{row.metalName}</td>
                <td>{row.purityLabel}</td>
                <td className="font-mono">{formatGrams(row.openingWeightGrams.toFixed(4))}</td>
                <td className="font-mono">{formatGrams(row.currentWeightGrams.toFixed(4))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
