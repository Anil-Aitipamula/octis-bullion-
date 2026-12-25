import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { getRepeatCustomers } from "@/backend/services/operational-report-service";
import { requireUser } from "@/backend/auth/session";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { resolveDateRange } from "@/shared/utils/dates";
import { serializeForClient } from "@/shared/utils/serialize";
import { RepeatCustomersView } from "./repeat-customers-view";

export default async function RepeatCustomers({
  searchParams,
}: {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; period?: string }>;
}) {
  await requireUser();
  await ensureExchangeSchema();
  const { from, to } = resolveDateRange(await searchParams);
  const rows = await getRepeatCustomers(from, to);

  return (
    <ReportsChrome
      title="Repeat Customers"
      subtitle="Posted purchase, sale and exchange activity only"
    >
      <RepeatCustomersView rows={serializeForClient(rows)} />
    </ReportsChrome>
  );
}
