import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth/session";
import { Counterparty, Metal, Purity } from "@/lib/db";
import { CounterForm } from "./counter-form";

export const metadata = { title: "Billing Counter — Bullion" };

export default async function CounterPage() {
  await requireUser();
  const [parties, metals] = await Promise.all([
    Counterparty.findAll({ where: { isActive: true }, attributes: ["id", "name", "phone"], order: [["name", "ASC"]] }),
    Metal.findAll({ where: { isActive: true }, include: [{ model: Purity, as: "purities", where: { isActive: true }, required: false }] }),
  ]);
  return (
    <div className="space-y-5">
      <PageHeader title="Billing counter" subtitle="Creates a sale draft. Stock and outstanding move only when that draft is posted. Money is still recorded from Payments." />
      <CounterForm
        parties={parties.map((party) => ({ id: party.id, name: party.name, phone: party.phone }))}
        metals={metals.map((metal) => ({ id: metal.id, name: metal.name, purities: (metal.purities || []).map((purity) => ({ id: purity.id, label: purity.label })) }))}
      />
      <Link href="/sales" className="text-xs font-semibold">Open the full sales register</Link>
    </div>
  );
}
