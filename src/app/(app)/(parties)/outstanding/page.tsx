import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { getShopMoneyBalances } from "@/backend/services/shop-money-service";
import { listOutstandingMaster } from "@/backend/services/outstanding-service";
import { OutstandingClient } from "./outstanding-client";

export const metadata = {
  title: "Outstanding Master — Bullion",
};

export default async function OutstandingPage() {
  await requireUser();
  const [result, shopMoney] = await Promise.all([
    listOutstandingMaster(),
    getShopMoneyBalances(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Outstanding Master"
        subtitle="One Debit or Credit balance per party. Shop cash and bank are shown separately."
      />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading outstanding...</div>}>
        <OutstandingClient initialRows={result.rows} shopMoney={shopMoney} />
      </Suspense>
    </div>
  );
}
