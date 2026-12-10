import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { listCounterparties } from "@/backend/services/counterparty-service";
import { requireUser } from "@/backend/auth/session";
import { CounterpartiesClient } from "../counterparties/counterparties-client";
import { serializeForClient } from "@/shared/utils/serialize";
import { isBusinessPartyTradeRole } from "@/shared/party/party-types";

export const metadata = {
  title: "Parties — Bullion",
};

export default async function PartiesPage() {
  const user = await requireUser();
  const counterparties = await listCounterparties();
  const parties = counterparties.filter((c) =>
    isBusinessPartyTradeRole(c.type, c.types),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parties"
        subtitle="Vendors, owners and partners — ledger, pay, capital parties"
      />
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading parties...</div>}>
        <CounterpartiesClient
          initialCounterparties={serializeForClient(parties) as never}
          userRole={user.role}
          directoryMode="parties"
          detailBasePath="/parties"
        />
      </Suspense>
    </div>
  );
}
