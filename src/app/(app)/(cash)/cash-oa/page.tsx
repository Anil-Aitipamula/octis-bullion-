import Link from "next/link";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { CashClosing } from "@/backend/db";
import { getShopMoneyBalances } from "@/backend/services/shop-money-service";
import { formatCurrency } from "@/shared/utils/helpers";
import { shopDayKey } from "@/shared/utils/dates";

export const metadata = { title: "Cash O/A — Bullion" };

export default async function CashOpeningPage() {
  await requireUser();
  const [closings, money] = await Promise.all([
    CashClosing.findAll({ order: [["closingDate", "DESC"]], limit: 15 }),
    getShopMoneyBalances(),
  ]);
  return (
    <div className="space-y-5">
      <PageHeader title="Cash O/A" subtitle="Drawer closings and the current shop cash. This is not party outstanding." />
      <p className="font-mono text-sm">Current shop cash {formatCurrency(money.cash)} · bank {formatCurrency(money.bank)}</p>
      <Link href="/cash-closing" className="text-xs font-semibold">Open drawer closing</Link>
      <div className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
        <table className="w-full text-xs">
          <thead><tr><th className="p-2 text-left">Date</th><th>Opening</th><th>Expected</th><th>Physical</th><th>Difference</th></tr></thead>
          <tbody>
            {closings.map((row) => (
              <tr key={row.id} className="border-t border-[var(--border-primary)]">
                <td className="p-2">{shopDayKey(row.closingDate)}</td>
                <td className="font-mono">{formatCurrency(String(row.openingBalance))}</td>
                <td className="font-mono">{formatCurrency(String(row.expectedBalance))}</td>
                <td className="font-mono">{formatCurrency(String(row.physicalBalance))}</td>
                <td className="font-mono">{formatCurrency(String(row.difference))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
