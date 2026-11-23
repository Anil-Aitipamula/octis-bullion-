import { PageHeader } from "@/components/page-header";
import { listCounterparties } from "@/lib/services/counterparty-service";
import { requireUser } from "@/lib/auth/session";
import { CounterpartiesClient } from "./counterparties-client";

import { serializeForClient } from "@/lib/utils/serialize";

export const metadata = {
  title: "Party Master — Bullion",
};

export default async function CounterpartiesPage() {
  const user = await requireUser();
  const counterparties = await listCounterparties();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Party Master"
        subtitle="Register parties and keep their contact, address, and banking details"
      />
      <CounterpartiesClient
        initialCounterparties={serializeForClient(counterparties)}
        userRole={user.role}
      />
    </div>
  );
}
