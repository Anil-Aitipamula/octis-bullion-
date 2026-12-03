import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { requireUser } from "@/backend/auth/session";
import { CounterpartiesClient } from "./counterparties-client";
import { serializeForClient } from "@/shared/utils/serialize";

export const metadata = {
  title: "Parties — Bullion",
};

export default async function CounterpartiesPage() {
  const user = await requireUser();
  const counterparties = await listCounterparties();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parties"
        subtitle="Add Customer for sales · Add Vendor for purchase — separate records"
      />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading parties...</div>}>
        <CounterpartiesClient
          initialCounterparties={serializeForClient(counterparties) as never}
          userRole={user.role}
        />
      </Suspense>
    </div>
  );
}
