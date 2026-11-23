import { PageHeader } from "@/components/page-header";
import { ReportFilters } from "@/components/reports/report-filters";
import { requireUser } from "@/lib/auth/session";
import { getDashboardSnapshot } from "@/lib/services/dashboard-service";
import { serializeForClient } from "@/lib/utils/serialize";
import { DashboardView } from "./dashboard-view";

export const metadata = { title: "Dashboard — Bullion" };

interface PageProps {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string }>;
}

export default async function DashboardPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;
  const snapshot = await getDashboardSnapshot({
    dateFrom: searchParams.dateFrom,
    dateTo: searchParams.dateTo,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle="Posted trade, current vault stock, and the same outstanding balance as Outstanding Master"
      />
      <ReportFilters showMetalPurity={false} showStatus={false} showSearch={false} />
      <DashboardView snapshot={serializeForClient(snapshot)} />
    </div>
  );
}
