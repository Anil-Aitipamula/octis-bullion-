import Link from "next/link";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { listItemNames } from "@/backend/services/item-name-service";
import { Metal, Purity } from "@/backend/db";
import { CounterForm } from "./counter-form";

export const metadata = { title: "Billing Counter — Bullion" };

export default async function CounterPage() {
  await requireUser();
  const [counterparties, metals, itemNames] = await Promise.all([
    listCounterparties({ isActive: true }),
    Metal.findAll({ where: { isActive: true }, include: [{ model: Purity, as: "purities", where: { isActive: true }, required: false }] }),
    listItemNames(true),
  ]);

  const mapParty = (c: (typeof counterparties)[number]) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    serialNumber: c.serialNumber,
    alias: c.alias,
    city: c.city,
  });

  const customers = counterparties
    .filter((c) => c.type === "CUSTOMER" || c.type === "BOTH")
    .map(mapParty);

  const parties = counterparties
    .filter((c) => {
      const role = String(c.vendorType || c.vendor_type || "VENDOR").toUpperCase();
      if (role === "OWNER" || role === "PARTNER") return false;
      return c.type === "SUPPLIER" || c.type === "BOTH";
    })
    .map(mapParty);

  return (
    <div className="space-y-5">
      <PageHeader title="Billing counter" subtitle="Creates a sale draft. Stock and outstanding move only when that draft is posted. Money is still recorded from Payments." />
      <CounterForm
        customers={customers}
        parties={parties}
        initialItemNames={itemNames}
        metals={metals.map((metal) => ({
          id: metal.id,
          name: metal.name,
          code: metal.code,
          purities: (metal.purities || []).map((purity) => ({
            id: purity.id,
            label: purity.label,
            fineness: purity.fineness?.toString?.() ?? purity.fineness,
          })),
        }))}
      />
      <Link href="/sales" className="text-xs font-semibold">Open the full sales register</Link>
    </div>
  );
}
