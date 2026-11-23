import { PageHeader } from "@/components/page-header";
import { ReportsNav } from "@/components/reports/reports-nav";
import { ReportFilters } from "@/components/reports/report-filters";
import { requireUser } from "@/lib/auth/session";
import { getDebitCreditReport } from "@/lib/services/debit-credit-report";
import { serializeForClient } from "@/lib/utils/serialize";
import { DebitCreditView } from "./debit-credit-view";

export const metadata = { title: "Debit Credit Report — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; search?: string }>;
}

export default async function DebitCreditReportPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;
  const report = await getDebitCreditReport({
    dateFrom: searchParams.dateFrom,
    dateTo: searchParams.dateTo,
    search: searchParams.search,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Debit Credit Report"
        subtitle="Party cash debit, credit, and the same balance shown on Outstanding Master"
      />
      <ReportsNav />
      <ReportFilters
        showStatus={false}
        showMetalPurity={false}
        showSearch={true}
        searchPlaceholder="Search party name or phone..."
      />
      <DebitCreditView report={serializeForClient(report)} />
    </div>
  );
}
