import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportFilters } from "@/frontend/components/reports/report-filters";
import { TransactionHistoryView } from "./transaction-history-view";
import { requireUser } from "@/backend/auth/session";
import { getTransactionHistoryReport } from "@/backend/services/report-service";
import { Metal, Purity } from "@/backend/db";
import { serializeForClient } from "@/shared/utils/serialize";

export const metadata = { title: "Transaction History Report — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{
    dateFrom?: string;
    dateTo?: string;
    metalId?: string;
    purityId?: string;
    search?: string;
  }>;
}

export default async function TransactionHistoryReportPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;

  const [metals, purities, report] = await Promise.all([
    Metal.findAll({ where: { isActive: true }, attributes: ["id", "name", "code"], raw: true }),
    Purity.findAll({ where: { isActive: true }, attributes: ["id", "label", "metalId"], raw: true }),
    getTransactionHistoryReport({
      dateFrom: searchParams.dateFrom,
      dateTo: searchParams.dateTo,
      metalId: searchParams.metalId,
      purityId: searchParams.purityId,
      search: searchParams.search,
    }),
  ]);

  return (
    <ReportsChrome
      title="Transaction History Report"
      subtitle="Immutable append-only StockMovement ledger entries with full audit traces"
    >

      <ReportFilters
        metals={metals}
        purities={purities}
        showStatus={false}
        showMetalPurity={true}
        showSearch={true}
        searchPlaceholder="Search reference, invoice, actor..."
      />

      <TransactionHistoryView report={serializeForClient(report)} />
    </ReportsChrome>
  );
}
