import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth/session";
import { Payment } from "@/lib/db";
import { ensureChequeSchema } from "@/lib/services/payment-service";
import { formatCurrency } from "@/lib/utils/helpers";
import { ChequeActions } from "./cheque-actions";

export const metadata = { title: "Pending Cheques — Bullion" };

export default async function ChequesPage() {
  const user = await requireUser();
  await ensureChequeSchema();
  const rows = await Payment.findAll({ where: { paymentMode: "CHEQUE" }, order: [["date", "DESC"]], limit: 100 });
  return (
    <div className="space-y-5">
      <PageHeader title="Cheques" subtitle="Received, pending clearance, cleared, or bounced. Clearing does not create another payment. Bouncing reverses the original payment once." />
      <div className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
        <table className="w-full text-xs">
          <thead><tr><th className="p-2 text-left">Number</th><th>Date</th><th>Party</th><th>Amount</th><th>Reference</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-[var(--border-primary)]">
                <td className="p-2 font-mono">{row.paymentNumber}</td>
                <td>{new Date(row.date).toISOString().slice(0, 10)}</td>
                <td>{row.partyName}</td>
                <td className="font-mono">{formatCurrency(String(row.amount))}</td>
                <td>{row.referenceNumber || "—"}</td>
                <td>{row.chequeStatus || (row.status === "CANCELLED" ? "BOUNCED" : "RECEIVED")}</td>
                <td>{user.role === "ADMIN" && row.status === "POSTED" ? <ChequeActions paymentId={row.id} state={row.chequeStatus || "RECEIVED"} /> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
