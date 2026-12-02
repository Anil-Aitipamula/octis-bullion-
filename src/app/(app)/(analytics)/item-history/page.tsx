import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { ExchangeItem, SaleItem } from "@/backend/db";
import { Op } from "sequelize";

export const metadata = { title: "Item History — Bullion" };

export default async function ItemHistoryPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireUser();
  const { q } = await searchParams;
  const query = (q || "").trim();
  const where = query ? { itemName: { [Op.like]: `%${query}%` } } : {};
  const [sales, exchanges] = await Promise.all([
    SaleItem.findAll({ where, limit: 40, order: [["createdAt", "DESC"]] }),
    ExchangeItem.findAll({ where, limit: 40, order: [["createdAt", "DESC"]] }),
  ]);
  return (
    <div className="space-y-5">
      <PageHeader title="Item history" subtitle="Sale and exchange lines by item name. Stock movements stay on Stock Master." />
      <form className="flex gap-2">
        <input name="q" defaultValue={query} placeholder="Item name" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <button className="rounded-lg border border-[var(--border-primary)] px-3 text-xs font-bold">Search</button>
      </form>
      <div className="grid gap-4 lg:grid-cols-2">
        <List title="Sales" rows={sales.map((row) => `${row.itemName || row.itemCode || "Item"} · ${row.weightGrams} g · rate ${row.ratePerGram}`)} />
        <List title="Exchanges" rows={exchanges.map((row) => `${row.itemName || row.itemCode || "Item"} · gross ${row.grossWeight} g · fine ${row.fineWeight || "—"}`)} />
      </div>
    </div>
  );
}

function List({ title, rows }: { title: string; rows: string[] }) {
  return (
    <section className="rounded-xl border border-[var(--border-primary)] p-3">
      <h2 className="text-sm font-bold">{title}</h2>
      <ul className="mt-2 space-y-1 text-xs">{rows.map((row, index) => <li key={index}>{row}</li>)}{rows.length === 0 && <li>None</li>}</ul>
    </section>
  );
}
