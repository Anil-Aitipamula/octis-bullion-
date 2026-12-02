import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportFilters } from "@/frontend/components/reports/report-filters";
import { requireUser } from "@/backend/auth/session";
import { getExchangeReport } from "@/backend/services/exchange-report-service";
import { serializeForClient } from "@/shared/utils/serialize";
import { ExchangeReportView } from "./exchange-report-view";

export const metadata = { title: "Exchange Report — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{
    dateFrom?: string;
    dateTo?: string;
    metalId?: string;
    search?: string;
  }>;
}

export default async function ExchangeReportPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;

  const report = serializeForClient(
    await getExchangeReport({
      dateFrom: searchParams.dateFrom,
      dateTo: searchParams.dateTo,
      metalId: searchParams.metalId,
      search: searchParams.search,
    }),
  );

  return (
    <ReportsChrome
      title="Exchange Report"
      subtitle="Posted exchange items — Gross, Purity %, Fine, Actual purity %, Actual fine (legacy Tounch / AT layout)."
    >
      <ReportFilters
        metals={report.metals}
        showStatus={false}
        showMetalPurity={true}
        purities={[]}
        showSearch={true}
        searchPlaceholder="Search party or voucher..."
      />
      <ExchangeReportView report={report} />
    </ReportsChrome>
  );
}
