import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { requireUser } from "@/backend/auth/session";
import { CounterpartiesClient } from "../counterparties/counterparties-client";
import { serializeForClient } from "@/shared/utils/serialize";
import { isCustomerTradeRole } from "@/shared/party/party-types";

export const metadata = {
  title: "Customers — Bullion",
};

export default async function CustomersPage() {
  const user = await requireUser();
  const counterparties = await listCounterparties();
  const customers = counterparties.filter((c) =>
    isCustomerTradeRole(c.type, c.types),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        subtitle="Retail customers — ledger, collect due, opening balance"
      />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading customers...</div>}>
        <CounterpartiesClient
          initialCounterparties={serializeForClient(customers) as never}
          userRole={user.role}
          directoryMode="customers"
          detailBasePath="/customers"
        />
      </Suspense>
    </div>
  );
}
