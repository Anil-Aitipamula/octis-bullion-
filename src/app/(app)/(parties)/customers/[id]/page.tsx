import { notFound } from "next/navigation";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { getCounterparty } from "@/backend/services/counterparty-service";
import { getPartyOutstanding } from "@/backend/services/payment-service";
import { PartyLedgerDetail } from "@/frontend/components/parties/party-ledger-detail";
import { serializeForClient } from "@/shared/utils/serialize";
import { isCustomerTradeRole } from "@/shared/party/party-types";

export const metadata = { title: "Customer ledger — Bullion" };

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  let party;
  try {
    party = await getCounterparty(id);
  } catch {
    notFound();
  }
  if (!isCustomerTradeRole(party.type, party.types)) notFound();

  const outstanding = await getPartyOutstanding(id);

  return (
    <div className="space-y-6">
      <PageHeader title={party.name} subtitle="Customer ledger and collections" />
      <PartyLedgerDetail
        party={{
          id: party.id,
          name: party.name,
          phone: party.phone,
          type: party.type,
          vendorType: party.vendorType,
          openingDebit: String(party.openingDebit || ""),
          openingCredit: String(party.openingCredit || ""),
          openingBalanceDate: party.openingBalanceDate
            ? String(party.openingBalanceDate)
            : null,
        }}
        outstanding={serializeForClient(outstanding) as never}
        mode="customer"
        isAdmin={user.role === "ADMIN"}
      />
    </div>
  );
}
