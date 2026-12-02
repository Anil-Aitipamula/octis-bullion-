import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { requireUser } from "@/backend/auth/session";
import { getMetalLedgerReport } from "@/backend/services/ledger-report-service";
import { serializeForClient } from "@/shared/utils/serialize";
import { MetalLedgerView } from "./metal-ledger-view";

export const metadata = { title: "Metal Ledger — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; metalId?: string }>;
}

export default async function MetalLedgerPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;
  const report = await getMetalLedgerReport({
    dateFrom: searchParams.dateFrom,
    dateTo: searchParams.dateTo,
    metalId: searchParams.metalId,
  });

  return (
    <ReportsChrome
      title="Metal Ledger"
      subtitle="Stock movement weight ledger with running balance by metal"
    >
      <MetalLedgerView report={serializeForClient(report)} />
    </ReportsChrome>
  );
}
