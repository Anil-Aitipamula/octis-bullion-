import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportFilters } from "@/frontend/components/reports/report-filters";
import { requireUser } from "@/backend/auth/session";
import { getDebitCreditReport } from "@/backend/services/debit-credit-report";
import { serializeForClient } from "@/shared/utils/serialize";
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
    <ReportsChrome
      title="Debit Credit Report"
      subtitle="Party cash debit, credit, and the same balance shown on Outstanding Master"
    >
      <ReportFilters
        showStatus={false}
        showMetalPurity={false}
        showSearch={true}
        searchPlaceholder="Search party name or phone..."
      />
      <DebitCreditView report={serializeForClient(report)} />
    </ReportsChrome>
  );
}
