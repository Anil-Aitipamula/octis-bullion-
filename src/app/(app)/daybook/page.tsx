import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth/session";
import { ExchangeEntry, Payment, Purchase, Sale } from "@/lib/db";
import { formatCurrency, formatGrams } from "@/lib/utils/helpers";

export const metadata = { title: "Daybook — Bullion" };

export default async function DaybookPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireUser();
  const { date } = await searchParams;
  const day = date || new Date().toISOString().slice(0, 10);
  const start = new Date(`${day}T00:00:00`);
  const end = new Date(`${day}T23:59:59.999`);
  const { Op } = await import("sequelize");
  const range = { [Op.gte]: start, [Op.lte]: end };
  const [purchases, sales, payments, exchanges] = await Promise.all([
    Purchase.findAll({ where: { status: "POSTED", date: range }, order: [["date", "ASC"]] }),
    Sale.findAll({ where: { status: "POSTED", date: range }, order: [["date", "ASC"]] }),
    Payment.findAll({ where: { status: "POSTED", date: range }, order: [["date", "ASC"]] }),
    ExchangeEntry.findAll({ where: { status: "POSTED", date: range }, order: [["date", "ASC"]] }),
  ]);
  const rows = [
    ...purchases.map((row) => ({ href: "/purchases", kind: "Purchase", ref: row.invoiceNumber, party: row.supplierName, amount: formatCurrency(String(row.totalAmount)), weight: formatGrams(String(row.weightGrams)) })),
    ...sales.map((row) => ({ href: "/sales", kind: "Sale", ref: row.invoiceNumber, party: row.buyerName, amount: formatCurrency(String(row.totalAmount)), weight: formatGrams(String(row.weightGrams)) })),
    ...payments.map((row) => ({ href: "/payments", kind: row.type === "PAYMENT_RECEIVED" ? "Receipt" : "Payment", ref: row.paymentNumber, party: row.partyName, amount: formatCurrency(String(row.amount)), weight: row.paymentMode })),
    ...exchanges.map((row) => ({ href: "/exchanges", kind: `Exchange ${row.mode}`, ref: row.voucherNumber, party: row.partyName, amount: "—", weight: formatGrams(String(row.fineWeight || row.grossWeight)) })),
  ];
  return (
    <div className="space-y-5">
      <PageHeader title="Daybook" subtitle={`Posted purchases, sales, receipts, payments, and exchanges on ${day}.`} />
      <form className="flex gap-2">
        <input type="date" name="date" defaultValue={day} className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <button className="rounded-lg border border-[var(--border-primary)] px-3 text-xs font-bold">Show</button>
      </form>
      <div className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
        <table className="w-full text-xs">
          <thead><tr><th className="p-2 text-left">Kind</th><th>Reference</th><th>Party</th><th>Amount</th><th>Weight or mode</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.kind}-${row.ref}`} className="border-t border-[var(--border-primary)]">
                <td className="p-2">{row.kind}</td>
                <td><Link href={row.href} className="font-mono font-semibold">{row.ref}</Link></td>
                <td>{row.party}</td>
                <td className="font-mono">{row.amount}</td>
                <td className="font-mono">{row.weight}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="p-3" colSpan={5}>No posted documents on this date.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
