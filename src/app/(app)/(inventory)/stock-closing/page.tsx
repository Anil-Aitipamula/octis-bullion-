import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { Metal, Purity } from "@/backend/db";
import { listStockClosings } from "@/backend/services/stock-closing-service";
import { StockClosingClient } from "./stock-closing-client";

export const metadata = { title: "Stock Closing — Bullion" };

export default async function StockClosingPage() {
  const user = await requireUser();
  const [rows, metals] = await Promise.all([
    listStockClosings(),
    Metal.findAll({ where: { isActive: true }, include: [{ model: Purity, as: "purities", where: { isActive: true }, required: false }] }),
  ]);
  return (
    <div className="space-y-5">
      <PageHeader title="Stock Closing" subtitle="Physical count against the current vault. Posting the difference uses the existing stock adjustment and is admin only." />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading stock closing...</div>}>
        <StockClosingClient
          admin={user.role === "ADMIN"}
          metals={metals.map((metal) => ({
            id: metal.id,
            name: metal.name,
            code: metal.code,
            purities: (metal.purities || []).map((purity) => ({ id: purity.id, label: purity.label })),
          }))}
          rows={rows.map((row) => ({
            id: row.id,
            closingDate: new Date(row.closingDate).toISOString(),
            metalId: row.metalId,
            purityId: row.purityId,
            expectedWeight: String(row.expectedWeight),
            physicalWeight: String(row.physicalWeight),
            differenceWeight: String(row.differenceWeight),
            notes: row.notes,
            adjustmentId: row.adjustmentId,
          }))}
        />
      </Suspense>
    </div>
  );
}
