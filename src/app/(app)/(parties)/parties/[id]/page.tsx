import { notFound } from "next/navigation";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { getCounterparty } from "@/backend/services/counterparty-service";
import { getPartyOutstanding } from "@/backend/services/payment-service";
import { PartyLedgerDetail } from "@/frontend/components/parties/party-ledger-detail";
import { serializeForClient } from "@/shared/utils/serialize";
import { isBusinessPartyTradeRole } from "@/shared/party/party-types";

export const metadata = { title: "Party ledger — Bullion" };

export default async function PartyDetailPage({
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
  if (!isBusinessPartyTradeRole(party.type, party.types)) notFound();

  const outstanding = await getPartyOutstanding(id);

  return (
    <div className="space-y-6">
      <PageHeader title={party.name} subtitle="Party ledger and payments" />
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
        mode="party"
        isAdmin={user.role === "ADMIN"}
      />
    </div>
  );
}
