import Link from "next/link";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { listOutstandingMaster } from "@/backend/services/outstanding-service";
import { formatCurrency } from "@/shared/utils/helpers";
import { outstandingMeaning } from "@/shared/domain/outstanding-sign";

export const metadata = { title: "Udhari Jama — Bullion" };

export default async function UdhariPage() {
  await requireUser();
  const report = await listOutstandingMaster({});
  const owing = report.rows.filter((row) => Number(row.cash) > 0);
  return (
    <div className="space-y-5">
      <PageHeader title="Udhari Jama" subtitle="Parties who owe the business. Collection is a normal receipt and does not create a second balance." />
      <div className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
        <table className="w-full text-xs">
          <thead><tr><th className="p-2 text-left">Party</th><th>Balance</th><th></th></tr></thead>
          <tbody>
            {owing.map((row) => (
              <tr key={row.id} className="border-t border-[var(--border-primary)]">
                <td className="p-2">{row.name}</td>
                <td className="font-mono">{formatCurrency(row.cash)} · {outstandingMeaning(row.cash)}</td>
                <td><Link className="font-semibold" href={`/payments?receive=1&party=${row.id}`}>Receive</Link></td>
              </tr>
            ))}
            {owing.length === 0 && <tr><td className="p-3" colSpan={3}>No party currently owes a cash balance.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
