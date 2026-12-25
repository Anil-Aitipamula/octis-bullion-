import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { getMakingHistory } from "@/backend/services/operational-report-service";
import { requireUser } from "@/backend/auth/session";
import { resolveDateRange } from "@/shared/utils/dates";
import { serializeForClient } from "@/shared/utils/serialize";
import { MakingHistoryView } from "./making-history-view";

export default async function MakingHistory({
  searchParams,
}: {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; period?: string }>;
}) {
  await requireUser();
  const { from, to } = resolveDateRange(await searchParams);
  const rows = await getMakingHistory(from, to);

  return (
    <ReportsChrome
      title="Making Charges History"
      subtitle="Stored sale-line making values; no formula is applied"
    >
      <MakingHistoryView rows={serializeForClient(rows)} />
    </ReportsChrome>
  );
}
