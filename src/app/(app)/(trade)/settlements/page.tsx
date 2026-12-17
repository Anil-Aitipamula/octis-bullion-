import { Suspense } from "react";
import { requireUser } from "@/backend/auth/session";
import { Counterparty, Metal, Purity } from "@/backend/db";
import { listPartySettlements } from "@/backend/services/settlement-service";
import { listBankAccounts } from "@/backend/services/bank-account-service";
import { serializeForClient } from "@/shared/utils/serialize";
import { resolveDateRange } from "@/shared/utils/dates";
import { SettlementsClient } from "./settlements-client";

export const metadata = {
  title: "Metal + Cash Dual Settlement | Bullion Trading",
  description: "Simultaneous bullion metal and money settlement desk",
};

export default async function SettlementsPage({
  searchParams,
}: {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; period?: string }>;
}) {
  const user = await requireUser();
  const { from, to } = resolveDateRange(await searchParams);

  const [counterparties, metals, settlementsRes, bankAccounts] = await Promise.all([
    Counterparty.findAll({
      where: { isActive: true },
      order: [["name", "ASC"]],
      attributes: ["id", "name", "type", "phone", "serialNumber", "alias"],
    }),
    Metal.findAll({
      where: { isActive: true },
      include: [
        {
          model: Purity,
          as: "purities",
          where: { isActive: true },
          attributes: ["id", "label", "fineness"],
          required: false,
        },
      ],
      order: [["name", "ASC"]],
    }),
    listPartySettlements({ dateFrom: from, dateTo: to, limit: 50 }),
    listBankAccounts(false),
  ]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-foreground tracking-tight">
            Metal + Cash Dual Settlement
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Simultaneously settle open bullion metal positions and cash ledgers for clients and suppliers.
          </p>
        </div>
      </div>

      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading settlements...</div>}>
        <SettlementsClient
          initialSettlements={serializeForClient(settlementsRes.settlements) as any}
          initialTotalCount={settlementsRes.totalCount}
          counterparties={serializeForClient(counterparties) as any}
          metals={serializeForClient(metals) as any}
          bankAccounts={bankAccounts.map((account) => ({
            id: account.id,
            accountName: account.accountName,
            bankName: account.bankName,
            accountReference: account.accountReference,
          }))}
          userRole={user.role}
        />
      </Suspense>
    </div>
  );
}
