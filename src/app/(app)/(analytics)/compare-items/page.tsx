import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { SaleItem } from "@/backend/db";
import { Op } from "sequelize";

export const metadata = { title: "Compare Items — Bullion" };

export default async function CompareItemsPage({ searchParams }: { searchParams: Promise<{ left?: string; right?: string }> }) {
  await requireUser();
  const { left = "", right = "" } = await searchParams;
  const [a, b] = await Promise.all([latest(left), latest(right)]);
  return (
    <div className="space-y-5">
      <PageHeader title="Compare items" subtitle="Latest posted-line values stored on two item names. Rates are not recalculated." />
      <form className="flex flex-wrap gap-2">
        <input name="left" defaultValue={left} placeholder="First item" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="right" defaultValue={right} placeholder="Second item" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <button className="rounded-lg border border-[var(--border-primary)] px-3 text-xs font-bold">Compare</button>
      </form>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card title={left || "First"} row={a} />
        <Card title={right || "Second"} row={b} />
      </div>
    </div>
  );
}

async function latest(name: string) {
  if (!name.trim()) return null;
  return SaleItem.findOne({ where: { itemName: { [Op.like]: `%${name.trim()}%` } }, order: [["createdAt", "DESC"]] });
}

function Card({ title, row }: { title: string; row: { itemName: string | null; weightGrams: string | number; ratePerGram: string | number; makingCharge?: string | number | null } | null }) {
  return (
    <section className="rounded-xl border border-[var(--border-primary)] p-3 text-xs">
      <h2 className="font-bold">{title}</h2>
      {row ? <p className="mt-2 font-mono">{row.itemName} · {row.weightGrams} g · rate {row.ratePerGram} · making {row.makingCharge || "—"}</p> : <p className="mt-2">No sale line.</p>}
    </section>
  );
}
