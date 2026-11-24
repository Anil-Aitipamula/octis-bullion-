import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth/session";
import { getShopMoneyBalances } from "@/lib/services/shop-money-service";
import { listOutstandingMaster } from "@/lib/services/outstanding-service";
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
      <OutstandingClient initialRows={result.rows} shopMoney={shopMoney} />
    </div>
  );
}
