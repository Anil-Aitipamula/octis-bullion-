import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { DateFilterBar } from "@/frontend/components/ui/date-filter-bar";
import { requireUser } from "@/backend/auth/session";
import { Counterparty } from "@/backend/db";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { getDashboardSnapshot } from "@/backend/services/dashboard-service";
import { resolveDateRange } from "@/shared/utils/dates";
import { serializeForClient } from "@/shared/utils/serialize";
import { DashboardView } from "./dashboard-view";

export const metadata = { title: "Dashboard — Bullion" };

interface PageProps {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; period?: string }>;
}

export default async function DashboardPage(props: PageProps) {
  await requireUser();
  await Promise.all([ensurePurchaseSchema(), ensurePaymentSchema(), ensurePartyCreditSchema()]);
  const searchParams = await props.searchParams;
  const resolvedDates =
    searchParams.period || searchParams.dateFrom || searchParams.dateTo
      ? resolveDateRange(searchParams)
      : { from: undefined, to: undefined };
  const [snapshot, parties] = await Promise.all([
    getDashboardSnapshot({
      dateFrom: resolvedDates.from,
      dateTo: resolvedDates.to,
    }),
    Counterparty.findAll({
      where: { isActive: true },
      attributes: ["id", "name", "phone"],
      order: [["name", "ASC"]],
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle="Gold and silver posted trade, vault stock, shop money, and party outstanding"
      />
      <Suspense
        fallback={
          <div className="text-xs text-[var(--text-tertiary)]">Loading date filter…</div>
        }
      >
        <DateFilterBar />
      </Suspense>
      <DashboardView
        snapshot={serializeForClient(snapshot)}
        parties={parties.map((party) => ({
          id: party.id,
          name: party.name,
          phone: party.phone,
        }))}
      />
    </div>
  );
}
